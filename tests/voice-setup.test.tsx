// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { VoiceSetup } from "../components/voice-setup";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("refreshes delayed Hindi availability, tests playback, and resets on a Marathi switch", () => {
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
  expect(screen.getByText(/voice ready · Lekha/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Test question voice" }));
  const utterance = speak.mock.calls[0][0];
  expect(utterance.lang).toBe("hi-IN");
  expect(utterance.text).toContain("नमस्ते");
  view.rerender(<VoiceSetup locale="mr-IN" onReady={ready} />);
  expect(ready).toHaveBeenLastCalledWith(false);
  act(() => {
    vi.advanceTimersByTime(2500);
  });
  expect(screen.getByText(/question voice is unavailable/)).toBeTruthy();
  expect(
    screen
      .getByRole("button", { name: "Test question voice" })
      .hasAttribute("disabled"),
  ).toBe(true);
  expect(screen.getByText("Enable an English or Hindi voice")).toBeTruthy();
  act(() => {
    voices.push({
      name: "Marathi test voice",
      lang: "mr-IN",
    } as SpeechSynthesisVoice);
  });
  fireEvent.click(screen.getByRole("button", { name: "Refresh voices" }));
  expect(ready).toHaveBeenLastCalledWith(true);
});
