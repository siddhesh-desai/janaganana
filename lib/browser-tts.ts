import type { QuestionSpeaker } from "./voice-interview";

const normalize = (locale: string) => locale.replaceAll("_", "-").toLowerCase();
export function selectVoice(voices: SpeechSynthesisVoice[], locale: string) {
  const tag = normalize(locale),
    language = tag.split("-")[0];
  return (
    voices.find((v) => normalize(v.lang) === tag) ??
    voices.find((v) => normalize(v.lang).split("-")[0] === language)
  );
}
export function speechAvailable() {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window
  );
}
export function missingVoiceMessage(locale: string) {
  const language = locale.startsWith("mr")
    ? "Marathi"
    : locale.startsWith("hi")
      ? "Hindi"
      : "English";
  return `No ${language} question voice is available in this browser. Download a ${language} system speech voice, then refresh voices at setup. You can also use Assisted voice or Form entry.`;
}

/** Wait for late browser voices; never hand Devanagari text to an English default. */
export function browserSpeaker(): QuestionSpeaker | undefined {
  if (!speechAvailable()) return;
  const synth = window.speechSynthesis;
  let generation = 0;
  let cleanup = () => {};
  // Some engines lose utterance callbacks unless it remains strongly referenced.
  let active: SpeechSynthesisUtterance | undefined;
  const cancel = () => {
    generation++;
    cleanup();
    cleanup = () => {};
    if (active) {
      active.onend = null;
      active.onerror = null;
    }
    active = undefined;
    synth.cancel();
  };
  synth.getVoices(); // Begin discovery before the first question.
  return {
    cancel,
    speak(text, locale, ended, failed) {
      cancel();
      const turn = generation;
      let finished = false;
      const finish = (message?: string) => {
        if (turn !== generation || finished) return;
        finished = true;
        cleanup();
        if (active) {
          active.onend = null;
          active.onerror = null;
        }
        active = undefined;
        if (message) {
          synth.cancel();
          failed(message);
        } else ended();
      };
      const play = (voice: SpeechSynthesisVoice) => {
        cleanup();
        const playbackTimeout = setTimeout(
          () =>
            finish(
              "Question audio did not finish. Check the audio output and test again, or use Assisted voice.",
            ),
          29000,
        );
        cleanup = () => clearTimeout(playbackTimeout);
        const utterance = new SpeechSynthesisUtterance(text);
        active = utterance;
        utterance.lang = voice.lang.replaceAll("_", "-");
        utterance.voice = voice;
        utterance.rate = 0.95;
        utterance.onend = () => finish();
        utterance.onerror = (event) =>
          finish(
            event.error === "not-allowed"
              ? "Question audio was blocked. Test the voice at setup with a tap, then start again."
              : `Question audio could not play in ${locale}. Check the system voice and test it at setup, or use Assisted voice.`,
          );
        try {
          if (synth.paused) synth.resume();
          synth.speak(utterance);
        } catch {
          finish(
            "Question audio could not start. Test the selected voice at setup, or use Assisted voice.",
          );
        }
      };
      const voice = selectVoice(synth.getVoices(), locale);
      if (voice) {
        play(voice);
        return;
      }
      const changed = () => {
        if (turn !== generation) return;
        const ready = selectVoice(synth.getVoices(), locale);
        if (ready) play(ready);
      };
      const timer = setTimeout(() => finish(missingVoiceMessage(locale)), 2500);
      cleanup = () => {
        clearTimeout(timer);
        synth.removeEventListener("voiceschanged", changed);
      };
      synth.addEventListener("voiceschanged", changed);
      changed();
    },
  };
}
