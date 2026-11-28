// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import type { Recognition } from "../lib/voice";
import {
  addRecord,
  applyTurn,
  createSession,
  newId,
} from "../lib/engine/session";
import { householdSurvey } from "../lib/survey/household";
import { saveDraft, loadDraft } from "../lib/storage";
import { SurveyApp } from "../components/survey-app";

const browserMocks = vi.hoisted(() => ({
  mics: [] as Recognition[],
  spoken: [] as string[],
}));
vi.mock("../lib/voice", () => ({
  speechConstructor: () =>
    class implements Recognition {
      lang = "";
      interimResults = false;
      continuous = false;
      onresult: Recognition["onresult"] = null;
      onerror: Recognition["onerror"] = null;
      onend: Recognition["onend"] = null;
      constructor() {
        browserMocks.mics.push(this);
      }
      onstart: Recognition["onstart"] = null;
      start() {
        this.onstart?.();
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    },
}));
vi.mock("../lib/voice-interview", async () => {
  const actual = await vi.importActual<typeof import("../lib/voice-interview")>(
    "../lib/voice-interview",
  );
  return {
    ...actual,
    browserSpeaker: () => ({
      cancel() {},
      speak(_text: string, _locale: string, ended: () => void) {
        browserMocks.spoken.push(_text);
        ended();
      },
    }),
  };
});

describe("voice interview acceptance flow with simulated browser audio", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, "", "/setup");
    browserMocks.mics.length = 0;
    browserMocks.spoken.length = 0;
    localStorage.clear();
    vi.stubGlobal("SpeechSynthesisUtterance", class {});
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => [{ name: "English test voice", lang: "en-IN" }],
      addEventListener() {},
      removeEventListener() {},
      cancel() {},
    });
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: true,
    });
    let session = createSession(householdSurvey, "en-IN");
    session = applyTurn(session, {
      id: newId(),
      revision: 0,
      transcript: "1",
      source: "manual",
      patches: [
        {
          target: { fieldId: "memberCount" },
          value: 1,
          state: "captured",
          correction: false,
          quote: "1",
        },
      ],
    }).session;
    saveDraft(addRecord(session, "members"));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
  });
  it("edits speech spelling without a second delay, then accepts choice and typed answers immediately", async () => {
    render(<SurveyApp />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Resume interview · 1 answers saved",
      }),
    );
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    const mic = browserMocks.mics.at(-1)!;
    expect(mic).toBeDefined();
    await act(async () => {
      mic.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, 0: { transcript: "Rames Patil" } },
        },
      });
      mic.onend?.();
    });
    const stage = within(screen.getByRole("dialog"));
    expect(
      stage.getByRole("progressbar", { name: "Auto-confirm answer" }),
    ).toBeTruthy();
    expect(loadDraft()?.data.groups.members[0].answers.name.state).toBe(
      "missing",
    );
    fireEvent.click(stage.getByRole("button", { name: "Edit Full name" }));
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(loadDraft()?.data.groups.members[0].answers.name.state).toBe(
      "missing",
    );
    fireEvent.change(stage.getByRole("textbox", { name: "Edit Full name" }), {
      target: { value: "Ramesh Patil" },
    });
    fireEvent.click(stage.getByRole("button", { name: "Save & next" }));
    expect(
      stage.getByRole("heading", {
        name: "How is this person related to the household head?",
      }),
    ).toBeTruthy();
    expect(
      stage.queryByRole("progressbar", { name: "Auto-confirm answer" }),
    ).toBeNull();
    expect(loadDraft()?.data.groups.members[0].answers.name.value).toBe(
      "Ramesh Patil",
    );
    fireEvent.click(stage.getByRole("button", { name: "Head" }));
    expect(
      stage.getByRole("heading", {
        name: "How old is this member, in completed years?",
      }),
    ).toBeTruthy();
    expect(
      stage.queryByRole("progressbar", { name: "Auto-confirm answer" }),
    ).toBeNull();
    fireEvent.click(stage.getByRole("button", { name: "Type an answer" }));
    fireEvent.change(stage.getByRole("textbox", { name: "Type an answer" }), {
      target: { value: "42" },
    });
    await act(async () => {
      fireEvent.click(stage.getByRole("button", { name: "Use answer" }));
    });
    expect(
      stage.getByRole("heading", {
        name: "What is their highest level of education?",
      }),
    ).toBeTruthy();
    expect(
      stage.queryByRole("progressbar", { name: "Auto-confirm answer" }),
    ).toBeNull();
    const saved = loadDraft()!.data.groups.members[0].answers;
    expect(saved.name.value).toBe("Ramesh Patil");
    expect(saved.relation.value).toBe("head");
    expect(saved.age.value).toBe(42);
    expect(saved.education.state).toBe("missing");
  });
  it("retries speech with a short invitation instead of repeating the question", async () => {
    render(<SurveyApp />);
    fireEvent.click(screen.getByRole("button", { name: /Resume interview/ }));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    const mic = browserMocks.mics.at(-1)!;
    await act(async () => {
      mic.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, 0: { transcript: "Rames Patil" } },
        },
      });
      mic.onend?.();
    });
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Try again",
      }),
    );
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(browserMocks.spoken.at(-1)).toBe("Go ahead, try your answer again.");
    expect(
      browserMocks.spoken.filter((text) => text.includes("full name")),
    ).toHaveLength(1);
    expect(browserMocks.mics).toHaveLength(2);
    expect(loadDraft()!.data.groups.members[0].answers.name.state).toBe(
      "missing",
    );
  });
  it("keeps assisted questions silent and waits for a mic tap on each question", async () => {
    saveDraft({ ...loadDraft()!, mode: "assisted" });
    render(<SurveyApp />);
    fireEvent.click(screen.getByRole("button", { name: /Resume interview/ }));
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(browserMocks.mics).toHaveLength(0);
    const stage = within(screen.getByRole("dialog"));
    fireEvent.click(stage.getByRole("button", { name: "Start answer" }));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(stage.getByText("Microphone on")).toBeTruthy();
    const mic = browserMocks.mics.at(-1)!;
    await act(async () => {
      mic.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, 0: { transcript: "Ramesh Patil" } },
        },
      });
    });
    expect(stage.getByText("Hearing speech")).toBeTruthy();
    await act(async () => {
      fireEvent.click(stage.getByRole("button", { name: "Finish answer" }));
    });
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    expect(stage.getByRole("button", { name: "Start answer" })).toBeTruthy();
    expect(browserMocks.mics).toHaveLength(1);
    expect(browserMocks.spoken).toHaveLength(0);
    fireEvent.click(stage.getByRole("button", { name: "Head" }));
    expect(
      stage.getByRole("heading", {
        name: "How old is this member, in completed years?",
      }),
    ).toBeTruthy();
    expect(browserMocks.mics).toHaveLength(1);
  });
  it("validates a manual form, saves the final focused field, reviews and submits without audio", async () => {
    saveDraft({ ...loadDraft()!, mode: "form" });
    render(<SurveyApp />);
    fireEvent.click(screen.getByRole("button", { name: /Resume interview/ }));
    const form = within(screen.getByRole("region", { name: "Survey form" }));
    const name = form.getByRole("textbox", { name: /Full name/ });
    fireEvent.change(name, { target: { value: "Ramesh Patil" } });
    fireEvent.blur(name);
    fireEvent.change(form.getByRole("combobox", { name: /Relationship/ }), {
      target: { value: "head" },
    });
    const age = form.getByRole("spinbutton", { name: /Age/ });
    fireEvent.change(age, { target: { value: "999" } });
    fireEvent.blur(age);
    expect(form.getByRole("alert")).toBeTruthy();
    expect(loadDraft()!.data.groups.members[0].answers.age.state).toBe(
      "missing",
    );
    fireEvent.change(age, { target: { value: "42" } });
    fireEvent.blur(age);
    fireEvent.change(form.getByRole("combobox", { name: /Education/ }), {
      target: { value: "graduate" },
    });
    const occupation = form.getByRole("textbox", { name: /Occupation/ });
    occupation.focus();
    fireEvent.change(occupation, { target: { value: "Teacher" } });
    fireEvent.click(form.getByRole("button", { name: "Review & submit" }));
    expect(loadDraft()!.data.groups.members[0].answers.occupation.value).toBe(
      "Teacher",
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /I reviewed/ }));
    fireEvent.click(screen.getByRole("button", { name: "Submit record" }));
    expect(window.location.pathname).toBe("/complete");
    expect(loadDraft()!.completed).toBe(true);
    expect(loadDraft()!.mode).toBe("form");
    expect(browserMocks.mics).toHaveLength(0);
    expect(browserMocks.spoken).toHaveLength(0);
  });
  it("starts form entry at its own URL and preserves the draft through review navigation and reload", () => {
    render(<SurveyApp />);
    fireEvent.click(screen.getByRole("radio", { name: /Form entry/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start form" }));
    expect(window.location.pathname).toBe("/interview/form");
    const size = screen.getByRole("spinbutton", { name: "Household size" });
    fireEvent.change(size, { target: { value: "2" } });
    fireEvent.blur(size);
    fireEvent.click(screen.getByRole("button", { name: "Review & submit" }));
    expect(window.location.pathname).toBe("/review");
    fireEvent.click(screen.getByRole("button", { name: "Back to interview" }));
    expect(window.location.pathname).toBe("/interview/form");
    cleanup();
    render(<SurveyApp />);
    expect(
      (
        screen.getByRole("spinbutton", {
          name: "Household size",
        }) as HTMLInputElement
      ).value,
    ).toBe("2");
    expect(loadDraft()!.data.groups.members).toHaveLength(2);
    expect(browserMocks.mics).toHaveLength(0);
  });
  it("restores a direct voice URL paused, and browser history never restarts capture", async () => {
    window.history.replaceState(null, "", "/interview/self");
    render(<SurveyApp />);
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(browserMocks.mics).toHaveLength(0);
    expect(browserMocks.spoken).toHaveLength(0);
    act(() => {
      window.history.replaceState(null, "", "/setup");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => {
      window.history.replaceState(null, "", "/interview/self");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(browserMocks.mics).toHaveLength(0);
  });
  it("sends direct review links without a draft to setup", () => {
    localStorage.clear();
    window.history.replaceState(null, "", "/review");
    render(<SurveyApp />);
    expect(window.location.pathname).toBe("/setup");
    expect(screen.getByText(/There is no saved draft/)).toBeTruthy();
  });
  it("keeps the saved mode when someone opens a different interview URL", () => {
    saveDraft({ ...loadDraft()!, mode: "form" });
    window.history.replaceState(null, "", "/interview/self");
    render(<SurveyApp />);
    expect(window.location.pathname).toBe("/interview/form");
    expect(screen.getByRole("region", { name: "Survey form" })).toBeTruthy();
    expect(browserMocks.spoken).toHaveLength(0);
  });
  it("cannot bypass explicit submission by opening the completion URL", () => {
    window.history.replaceState(null, "", "/complete");
    render(<SurveyApp />);
    expect(window.location.pathname).toBe("/review");
    expect(loadDraft()!.completed).toBe(false);
    expect(
      screen
        .getByRole("button", { name: "Submit record" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });
  it("discards a pending voice preview on browser navigation and ignores its old countdown", async () => {
    render(<SurveyApp />);
    fireEvent.click(screen.getByRole("button", { name: /Resume interview/ }));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    const mic = browserMocks.mics.at(-1)!;
    await act(async () => {
      mic.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, 0: { transcript: "Ramesh Patil" } },
        },
      });
      mic.onend?.();
    });
    expect(
      screen.getByRole("progressbar", { name: "Auto-confirm answer" }),
    ).toBeTruthy();
    act(() => {
      window.history.replaceState(null, "", "/setup");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    expect(loadDraft()!.data.groups.members[0].answers.name.state).toBe(
      "missing",
    );
    fireEvent.click(screen.getByRole("button", { name: /Resume interview/ }));
    expect(
      screen.queryByRole("progressbar", { name: "Auto-confirm answer" }),
    ).toBeNull();
  });
  it("reopens a legacy Marathi draft in Hindi without changing answers or history", () => {
    const legacy = {
      ...loadDraft()!,
      locale: "mr-IN" as const,
      mode: "form" as const,
    };
    saveDraft(legacy);
    render(<SurveyApp />);
    expect(screen.queryByRole("radio", { name: /Marathi/ })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe(
      "hi-IN",
    );
    fireEvent.click(screen.getByRole("button", { name: /साक्षात्कार जारी रखें/ }));
    expect(
      (
        screen.getByRole("spinbutton", {
          name: "परिवार के सदस्य",
        }) as HTMLInputElement
      ).value,
    ).toBe("1");
    const restored = loadDraft()!;
    expect(restored.locale).toBe("hi-IN");
    expect(restored.data).toEqual(legacy.data);
    expect(restored.history).toEqual(legacy.history);
  });
});
