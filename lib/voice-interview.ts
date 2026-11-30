import { shortNumberTranscript, type Recognition } from "./voice";

export type VoiceState =
  "idle" | "speaking" | "starting" | "listening" | "hearing" | "processing";
export interface QuestionSpeaker {
  speak(
    text: string,
    locale: string,
    ended: () => void,
    failed: (message?: string) => void,
  ): void;
  cancel(): void;
}
type Callbacks = {
  state: (state: VoiceState) => void;
  transcript: (final: string, interim: string) => void;
  answer: (text: string) => void;
  error: (message: string) => void;
  retry?: (reason: "silence") => void;
  ready?: () => void;
  speech?: () => void;
};

/** One question/answer cycle. All callbacks and timers are invalidated on stop. */
export class VoiceInterview {
  private generation = 0;
  private recognition?: Recognition;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  constructor(
    private speaker: QuestionSpeaker | undefined,
    private createRecognition: () => Recognition,
    private callbacks: Callbacks,
  ) {}
  private later(callback: () => void, ms: number) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      callback();
    }, ms);
    this.timers.add(timer);
    return timer;
  }
  private clear(timer?: ReturnType<typeof setTimeout>) {
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(timer);
    }
  }
  stop() {
    this.generation++;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    const recognition = this.recognition;
    this.recognition = undefined;
    if (recognition) {
      recognition.onend = null;
      recognition.onerror = null;
      recognition.onresult = null;
      recognition.onstart = null;
      recognition.onspeechstart = null;
      recognition.onspeechend = null;
      recognition.abort();
    }
    this.speaker?.cancel();
    this.callbacks.state("idle");
  }
  finishAnswer() {
    try {
      this.recognition?.stop();
    } catch {
      this.stop();
      this.callbacks.error("Please try that answer again.");
    }
  }
  ask(question: string, locale: string, listen = true, readQuestion = true) {
    this.stop();
    const generation = this.generation;
    const current = () => generation === this.generation;
    const fail = (message: string) => {
      if (!current()) return;
      this.stop();
      this.callbacks.error(message);
    };
    if (!readQuestion) {
      if (listen) this.listen(locale, generation, fail);
      return;
    }
    if (!this.speaker) {
      fail(
        "Question voice is unavailable. Turn Question voice off to answer directly, or type your answer.",
      );
      return;
    }
    this.callbacks.state("speaking");
    const speechTimeout = this.later(
      () =>
        fail(
          "Question playback did not finish. Try Read question again, or use the manual microphone.",
        ),
      30000,
    );
    try {
      this.speaker.speak(
        question,
        locale,
        () => {
          if (!current()) return;
          this.clear(speechTimeout);
          if (!listen) {
            this.callbacks.state("idle");
            return;
          }
          // Keep playback and microphone strictly separate, including the speaker's tail.
          this.later(() => {
            if (current()) this.listen(locale, generation, fail);
          }, 350);
        },
        (message) =>
          fail(
            message ??
              "This device couldn’t read the question in the selected language. Test the voice at setup, or use Assisted voice.",
          ),
      );
    } catch {
      fail(
        "Question playback is unavailable. Use the manual microphone or answer box.",
      );
    }
  }
  private listen(
    locale: string,
    generation: number,
    fail: (message: string) => void,
  ) {
    const current = () => generation === this.generation;
    const retry = () => {
      if (!current()) return;
      this.stop();
      if (this.callbacks.retry) this.callbacks.retry("silence");
      else
        this.callbacks.error(
          "No answer was heard. Hands-free mode is paused; start it again when you’re ready.",
        );
    };

    let recognition: Recognition;
    try {
      recognition = this.createRecognition();
    } catch {
      fail("Speech recognition is unavailable. Use the answer box.");
      return;
    }
    this.recognition = recognition;
    recognition.lang = locale;
    recognition.interimResults = true;
    recognition.continuous = false;
    let finalText = "",
      interimText = "",
      ended = false,
      stopping = false;
    let speechDetected = false;
    const heard = () => {
      if (!current() || ended) return;
      this.callbacks.state("hearing");
      if (!speechDetected) {
        speechDetected = true;
        this.callbacks.speech?.();
      }
    };
    recognition.onstart = () => {
      if (current() && !ended) {
        this.callbacks.state("listening");
        this.callbacks.ready?.();
      }
    };
    recognition.onspeechstart = heard;
    recognition.onspeechend = () => {
      if (current() && !ended) this.callbacks.state("listening");
    };
    let silence: ReturnType<typeof setTimeout> | undefined;
    let stopTimeout: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      if (!current() || ended || stopping) return;
      stopping = true;
      try {
        recognition.stop();
      } catch {
        fail(
          "The microphone could not finish. Your record is safe; please retry.",
        );
      }
      stopTimeout = this.later(
        () =>
          fail(
            "The microphone did not finish. Please retry or use the answer box.",
          ),
        4000,
      );
    };
    const noSpeech = this.later(() => retry(), 12000);
    const maximum = this.later(stop, 45000);
    recognition.onresult = (event) => {
      if (!current() || ended) return;
      finalText = "";
      let interim = "";
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal)
          finalText += `${finalText ? " " : ""}${result[0].transcript}`;
        else interim += result[0].transcript;
      }
      interimText = interim;
      if (!finalText.trim() && !interim.trim()) return;
      heard();
      this.clear(noSpeech);
      this.clear(silence);
      this.callbacks.transcript(finalText, interim);
      // Browser endpointing may end sooner. Otherwise finish after transcription inactivity.
      silence = this.later(stop, 2000);
    };
    recognition.onerror = (event) => {
      if (!current() || ended) return;
      ended = true;
      if (event.error === "no-speech") {
        retry();
        return;
      }
      fail(
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Microphone access was denied. Allow it in browser settings, then restart hands-free mode."
          : `Speech recognition: ${event.error}. Hands-free mode is paused; your record is safe.`,
      );
    };
    recognition.onend = () => {
      if (!current() || ended) return;
      ended = true;
      this.clear(noSpeech);
      this.clear(maximum);
      this.clear(silence);
      this.clear(stopTimeout);
      this.recognition = undefined;
      const answer = finalText.trim() || shortNumberTranscript(interimText);
      if (!answer) {
        retry();
        return;
      }
      this.callbacks.state("processing");
      this.callbacks.transcript(answer, "");
      this.callbacks.answer(answer);
    };
    try {
      this.callbacks.state("starting");
      recognition.start();
    } catch {
      fail(
        "The browser couldn’t start the microphone automatically. Try the manual microphone or answer box.",
      );
    }
  }
}

export { browserSpeaker } from "./browser-tts";
