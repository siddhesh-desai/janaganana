import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceInterview, type QuestionSpeaker } from "../lib/voice-interview";
import type { Recognition, RecognitionEvent } from "../lib/voice";

class FakeRecognition implements Recognition {
  lang = "";
  interimResults = false;
  continuous = false;
  onresult: Recognition["onresult"] = null;
  onerror: Recognition["onerror"] = null;
  onend: Recognition["onend"] = null;
  onstart: Recognition["onstart"] = null;
  start = vi.fn(() => this.onstart?.());
  stop = vi.fn();
  abort = vi.fn();
  result(text: string, final = true) {
    this.onresult?.({
      resultIndex: 0,
      results: { length: 1, 0: { isFinal: final, 0: { transcript: text } } },
    });
  }
}
function setup(retry?: (reason: "silence") => void) {
  const mic = new FakeRecognition();
  let ended = () => {},
    failed = () => {};
  const speaker: QuestionSpeaker = {
    speak: vi.fn((_text, _locale, onend, onerror) => {
      ended = onend;
      failed = onerror;
    }),
    cancel: vi.fn(),
  };
  const callbacks = {
    state: vi.fn(),
    transcript: vi.fn(),
    answer: vi.fn(),
    error: vi.fn(),
    retry,
  };
  const create = vi.fn(() => mic);
  return {
    mic,
    speaker,
    callbacks,
    create,
    playbackEnd: () => ended(),
    playbackError: () => failed(),
    controller: new VoiceInterview(speaker, create, callbacks),
  };
}
describe("hands-free interview cycle", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it("starts listening directly when question voice is off", () => {
    const s = setup();
    s.controller.ask("Age?", "en-IN", true, false);
    expect(s.speaker.speak).not.toHaveBeenCalled();
    expect(s.mic.start).toHaveBeenCalledOnce();
    expect(s.callbacks.state).toHaveBeenLastCalledWith("listening");
    s.mic.result("42");
    s.mic.onend?.();
    expect(s.callbacks.answer).toHaveBeenCalledExactlyOnceWith("42");
  });
  it("works without a TTS implementation when question voice is off", () => {
    const mic = new FakeRecognition();
    const error = vi.fn();
    const controller = new VoiceInterview(undefined, () => mic, {
      state: vi.fn(),
      transcript: vi.fn(),
      answer: vi.fn(),
      error,
    });
    controller.ask("Age?", "en-IN", true, false);
    expect(mic.start).toHaveBeenCalledOnce();
    expect(error).not.toHaveBeenCalled();
    controller.stop();
  });
  it("cancels old playback before switching to direct answers", () => {
    const s = setup();
    s.controller.ask("Age?", "en-IN");
    s.controller.ask("Age?", "en-IN", true, false);
    s.playbackEnd();
    vi.advanceTimersByTime(350);
    expect(s.create).toHaveBeenCalledOnce();
    expect(s.mic.start).toHaveBeenCalledOnce();
  });
  it("requests recoverable retry after silence without a fatal error", () => {
    const retry = vi.fn(),
      s = setup(retry);
    s.controller.ask("Age?", "en-IN");
    s.playbackEnd();
    vi.advanceTimersByTime(12350);
    expect(retry).toHaveBeenCalledExactlyOnceWith("silence");
    expect(s.callbacks.error).not.toHaveBeenCalled();
    expect(s.mic.abort).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(60000);
    expect(retry).toHaveBeenCalledOnce();
  });
  it("recovers from browser no-speech and ignores its late end event", () => {
    const retry = vi.fn(),
      s = setup(retry);
    s.controller.ask("Age?", "en-IN");
    s.playbackEnd();
    vi.advanceTimersByTime(350);
    const end = s.mic.onend!;
    s.mic.onerror?.({ error: "no-speech" });
    end();
    expect(retry).toHaveBeenCalledOnce();
    expect(s.callbacks.error).not.toHaveBeenCalled();
    expect(s.callbacks.answer).not.toHaveBeenCalled();
  });
  it("reads in the chosen language before starting the microphone", () => {
    const s = setup();
    s.controller.ask("तुमचे नाव काय?", "mr-IN");
    expect(s.speaker.speak).toHaveBeenCalledWith(
      "तुमचे नाव काय?",
      "mr-IN",
      expect.any(Function),
      expect.any(Function),
    );
    expect(s.create).not.toHaveBeenCalled();
    s.playbackEnd();
    vi.advanceTimersByTime(349);
    expect(s.create).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(s.mic.start).toHaveBeenCalledOnce();
    expect(s.mic.lang).toBe("mr-IN");
  });
  it("ends after transcription inactivity and submits only the final answer", () => {
    const s = setup();
    s.controller.ask("How old?", "en-IN");
    s.playbackEnd();
    vi.advanceTimersByTime(350);
    s.mic.result("forty", false);
    vi.advanceTimersByTime(1500);
    expect(s.mic.stop).not.toHaveBeenCalled();
    s.mic.result("forty two");
    vi.advanceTimersByTime(2000);
    expect(s.mic.stop).toHaveBeenCalledOnce();
    expect(s.callbacks.answer).not.toHaveBeenCalled();
    s.mic.onend?.();
    expect(s.callbacks.answer).toHaveBeenCalledExactlyOnceWith("forty two");
    s.mic.onend?.();
    expect(s.callbacks.answer).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(60000);
    expect(s.callbacks.error).not.toHaveBeenCalled();
  });
  it("uses the browser’s endpoint when it ends before the silence timer", () => {
    const s = setup();
    s.controller.ask("Age?", "en-IN");
    s.playbackEnd();
    vi.advanceTimersByTime(350);
    s.mic.result("42");
    s.mic.onend?.();
    vi.advanceTimersByTime(5000);
    expect(s.callbacks.answer).toHaveBeenCalledExactlyOnceWith("42");
    expect(s.mic.stop).not.toHaveBeenCalled();
  });
  it("does not submit interim-only or empty recognition", () => {
    const s = setup();
    s.controller.ask("Age?", "en-IN");
    s.playbackEnd();
    vi.advanceTimersByTime(350);
    s.mic.result("forty", false);
    s.mic.onend?.();
    expect(s.callbacks.answer).not.toHaveBeenCalled();
    expect(s.callbacks.error).toHaveBeenCalled();
  });
  it.each(["one", "two", "1", "2", "एक", "दो", "दोन"])(
    "recovers a short %s answer when the browser ends with only an interim result",
    (text) => {
      const s = setup();
      s.controller.ask("How many?", "en-IN", true, false);
      s.mic.result(text, false);
      expect(s.callbacks.answer).not.toHaveBeenCalled();
      vi.advanceTimersByTime(2000);
      expect(s.mic.stop).toHaveBeenCalledOnce();
      s.mic.onend?.();
      expect(s.callbacks.answer).toHaveBeenCalledExactlyOnceWith(text);
      expect(s.callbacks.transcript).toHaveBeenLastCalledWith(text, "");
      vi.advanceTimersByTime(60000);
      expect(s.callbacks.error).not.toHaveBeenCalled();
    },
  );
  it("uses the latest hypothesis and prefers the browser's final result", () => {
    const s = setup();
    s.controller.ask("How many?", "en-IN", true, false);
    s.mic.result("one", false);
    s.mic.result("two", false);
    s.mic.result("three");
    s.mic.onend?.();
    expect(s.callbacks.answer).toHaveBeenCalledExactlyOnceWith("three");
  });
  it.each(["", "one hundred", "one or two", "Sunita"])(
    "does not reuse an earlier digit after it changes to %s",
    (text) => {
      const s = setup();
      s.controller.ask("How many?", "en-IN", true, false);
      s.mic.result("one", false);
      s.mic.result(text, false);
      s.mic.onend?.();
      expect(s.callbacks.answer).not.toHaveBeenCalled();
    },
  );
  it("does not recover a short provisional answer after a recognition error", () => {
    const s = setup();
    s.controller.ask("How many?", "en-IN", true, false);
    s.mic.result("two", false);
    const end = s.mic.onend!;
    s.mic.onerror?.({ error: "network" });
    end();
    expect(s.callbacks.answer).not.toHaveBeenCalled();
    expect(s.callbacks.error).toHaveBeenCalledOnce();
  });
  it("pauses on no speech instead of restarting indefinitely", () => {
    const s = setup();
    s.controller.ask("Age?", "en-IN");
    s.playbackEnd();
    vi.advanceTimersByTime(12350);
    expect(s.callbacks.error).toHaveBeenCalledWith(
      expect.stringContaining("No answer"),
    );
    expect(s.mic.abort).toHaveBeenCalledOnce();
    expect(s.create).toHaveBeenCalledOnce();
  });
  it("cancels playback and never opens the mic after pause", () => {
    const s = setup();
    s.controller.ask("Age?", "en-IN");
    s.controller.stop();
    s.playbackEnd();
    vi.advanceTimersByTime(60000);
    expect(s.create).not.toHaveBeenCalled();
    expect(s.callbacks.answer).not.toHaveBeenCalled();
    expect(s.callbacks.error).not.toHaveBeenCalled();
  });
  it("ignores late recognition callbacks from a cancelled turn", () => {
    const s = setup();
    s.controller.ask("Age?", "en-IN");
    s.playbackEnd();
    vi.advanceTimersByTime(350);
    const lateResult = s.mic.onresult!,
      lateEnd = s.mic.onend!;
    s.controller.stop();
    lateResult({
      resultIndex: 0,
      results: { length: 1, 0: { isFinal: true, 0: { transcript: "42" } } },
    });
    lateEnd();
    expect(s.callbacks.answer).not.toHaveBeenCalled();
    expect(s.callbacks.transcript).not.toHaveBeenCalled();
  });
  it("pauses after permission denial, including a subsequent end event", () => {
    const s = setup();
    s.controller.ask("Age?", "en-IN");
    s.playbackEnd();
    vi.advanceTimersByTime(350);
    const end = s.mic.onend!;
    s.mic.onerror?.({ error: "not-allowed" });
    end();
    expect(s.callbacks.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("denied"),
    );
    expect(s.callbacks.answer).not.toHaveBeenCalled();
  });
  it("supports reading a question without microphone activation", () => {
    const s = setup();
    s.controller.ask("Age?", "en-IN", false);
    s.playbackEnd();
    vi.advanceTimersByTime(60000);
    expect(s.create).not.toHaveBeenCalled();
    expect(s.callbacks.error).not.toHaveBeenCalled();
    expect(s.callbacks.state).toHaveBeenLastCalledWith("idle");
  });
  it("does not open the microphone when playback fails or times out", () => {
    const s = setup();
    s.controller.ask("Age?", "en-IN");
    s.playbackError();
    s.playbackEnd();
    vi.advanceTimersByTime(60000);
    expect(s.create).not.toHaveBeenCalled();
    expect(s.callbacks.error).toHaveBeenCalledOnce();
    s.controller.ask("Age?", "en-IN");
    vi.advanceTimersByTime(30000);
    expect(s.callbacks.error).toHaveBeenCalledTimes(2);
  });
  it("does not accumulate final transcript results twice", () => {
    const s = setup();
    s.controller.ask("Name?", "en-IN");
    s.playbackEnd();
    vi.advanceTimersByTime(350);
    s.mic.result("Ramesh");
    s.mic.onresult?.({
      resultIndex: 1,
      results: {
        length: 2,
        0: { isFinal: true, 0: { transcript: "Ramesh" } },
        1: { isFinal: true, 0: { transcript: "Patil" } },
      },
    } as RecognitionEvent);
    s.mic.onend?.();
    expect(s.callbacks.answer).toHaveBeenCalledExactlyOnceWith("Ramesh Patil");
  });
});
