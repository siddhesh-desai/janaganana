// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserSpeaker, selectVoice } from "../lib/browser-tts";

const voice = (lang: string, name = lang) =>
  ({ lang, name }) as SpeechSynthesisVoice;
class Utterance {
  constructor(public text: string) {}
  lang = "";
  rate = 1;
  voice: SpeechSynthesisVoice | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
}
function setup(voices: SpeechSynthesisVoice[] = []) {
  const events = new EventTarget();
  const synth = {
    getVoices: vi.fn(() => voices),
    speak: vi.fn(),
    cancel: vi.fn(),
    resume: vi.fn(),
    paused: false,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  };
  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  return {
    synth,
    speaker: browserSpeaker()!,
    setVoices(next: SpeechSynthesisVoice[]) {
      voices = next;
      events.dispatchEvent(new Event("voiceschanged"));
    },
  };
}
describe("language-specific question playback", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it("matches case-insensitive underscore locales, preferring the requested region", () => {
    const exact = voice("HI_in");
    expect(selectVoice([voice("en-IN"), voice("hi"), exact], "hi-IN")).toBe(
      exact,
    );
    expect(selectVoice([voice("en-IN")], "mr-IN")).toBeUndefined();
  });
  it.each(["hi-IN", "mr-IN"])(
    "waits for a delayed %s voice even when English is already available",
    (locale) => {
      const s = setup([voice("en-IN")]),
        ended = vi.fn(),
        failed = vi.fn();
      s.speaker.speak("नमस्कार", locale, ended, failed);
      expect(s.synth.speak).not.toHaveBeenCalled();
      const selected = voice(locale);
      s.setVoices([voice("en-IN"), selected]);
      const utterance = s.synth.speak.mock.calls[0][0] as Utterance;
      expect(utterance.voice).toBe(selected);
      utterance.onend?.();
      vi.advanceTimersByTime(3000);
      expect(ended).toHaveBeenCalledOnce();
      expect(failed).not.toHaveBeenCalled();
      s.setVoices([selected]);
      expect(s.synth.speak).toHaveBeenCalledOnce();
    },
  );
  it("reports missing Marathi instead of silently using an English default", () => {
    const s = setup([voice("en-IN"), voice("hi-IN")]),
      failed = vi.fn();
    s.speaker.speak("नमस्कार", "mr-IN", vi.fn(), failed);
    vi.advanceTimersByTime(2500);
    expect(failed).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("No Marathi question voice"),
    );
    expect(s.synth.speak).not.toHaveBeenCalled();
    s.setVoices([voice("mr-IN")]);
    expect(s.synth.speak).not.toHaveBeenCalled();
  });
  it("cancels pending voice discovery before the next language or pause", () => {
    const s = setup(),
      failed = vi.fn();
    s.speaker.speak("नमस्कार", "mr-IN", vi.fn(), failed);
    s.speaker.cancel();
    s.setVoices([voice("mr-IN")]);
    vi.advanceTimersByTime(3000);
    expect(failed).not.toHaveBeenCalled();
    expect(s.synth.speak).not.toHaveBeenCalled();
  });
  it("ignores stale ended/error events and settles the current utterance only once", () => {
    const s = setup([voice("hi-IN")]),
      ended = vi.fn(),
      failed = vi.fn();
    s.speaker.speak("नमस्ते", "hi-IN", ended, failed);
    const old = s.synth.speak.mock.calls[0][0] as Utterance;
    const lateEnd = old.onend!,
      lateError = old.onerror!;
    s.speaker.speak("कितने लोग?", "hi-IN", ended, failed);
    lateEnd();
    lateError({ error: "canceled" });
    expect(ended).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
    const current = s.synth.speak.mock.calls[1][0] as Utterance;
    const end = current.onend!;
    end();
    end();
    expect(ended).toHaveBeenCalledOnce();
  });
  it("surfaces autoplay failure instead of reporting successful playback", () => {
    const s = setup([voice("hi-IN")]),
      ended = vi.fn(),
      failed = vi.fn();
    s.synth.paused = true;
    s.speaker.speak("नमस्ते", "hi-IN", ended, failed);
    expect(s.synth.resume).toHaveBeenCalledOnce();
    (s.synth.speak.mock.calls[0][0] as Utterance).onerror?.({
      error: "not-allowed",
    });
    expect(failed).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("blocked"),
    );
    expect(ended).not.toHaveBeenCalled();
  });
  it("ends a stalled voice preview with a recoverable error", () => {
    const s = setup([voice("hi-IN")]),
      failed = vi.fn(),
      ended = vi.fn();
    s.speaker.speak("नमस्ते", "hi-IN", ended, failed);
    vi.advanceTimersByTime(29000);
    expect(failed).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("did not finish"),
    );
    expect(ended).not.toHaveBeenCalled();
  });
});
