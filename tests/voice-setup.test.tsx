// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { VoiceSetup } from "../components/voice-setup";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("checks delayed voice availability silently and resets on a language switch", () => {
  const events = new EventTarget();
  let voices: SpeechSynthesisVoice[] = [];
  const speak = vi.fn();
  vi.stubGlobal("speechSynthesis", {
    getVoices: () => voices,
    speak,
    cancel() {},
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  });
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      constructor(public text: string) {}
    },
  );
  const ready = vi.fn();
  const view = render(<VoiceSetup locale="hi-IN" onReady={ready} />);
  expect(ready).toHaveBeenLastCalledWith(false);
  act(() => {
    voices = [{ name: "Lekha", lang: "hi_IN" }] as SpeechSynthesisVoice[];
    events.dispatchEvent(new Event("voiceschanged"));
  });
  expect(ready).toHaveBeenLastCalledWith(true);
  expect(view.container.innerHTML).toBe("");
  view.rerender(<VoiceSetup locale="mr-IN" onReady={ready} />);
  expect(ready).toHaveBeenLastCalledWith(false);
  act(() => {
    vi.advanceTimersByTime(2500);
  });
  expect(ready).toHaveBeenLastCalledWith(false);
  expect(view.container.innerHTML).toBe("");
  act(() => {
    voices.push({
      name: "Marathi test voice",
      lang: "mr-IN",
    } as SpeechSynthesisVoice);
    events.dispatchEvent(new Event("voiceschanged"));
  });
  expect(ready).toHaveBeenLastCalledWith(true);
});
