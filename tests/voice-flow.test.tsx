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
import { populationSurvey } from "../lib/survey/census";
import { saveDraft, loadDraft } from "../lib/storage";
import { SurveyApp } from "../components/survey-app";

const browserMocks = vi.hoisted(() => ({
  mics: [] as Recognition[],
  spoken: [] as string[],
}));
vi.mock("../lib/voice", async () => ({
  ...(await vi.importActual<typeof import("../lib/voice")>("../lib/voice")),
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
  it.each([
    ["self", "Unknown", "unknown"],
    ["self", "Declined", "refused"],
    ["assisted", "Unknown", "unknown"],
    ["assisted", "Declined", "refused"],
  ] as const)(
    "saves %s voice status %s and advances without stale audio",
    async (mode, label, state) => {
      const draft = loadDraft()!;
      draft.mode = mode;
      draft.definition.groups[0].fields[0].allowUnknown = true;
      draft.definition.groups[0].fields[0].required = false;
      saveDraft(draft);
      render(<SurveyApp definition={draft.definition} />);
      fireEvent.click(screen.getByRole("button", { name: /Resume interview/ }));
      await act(async () => vi.advanceTimersByTime(1000));
      if (mode === "assisted") {
        fireEvent.click(screen.getByRole("button", { name: "Start answer" }));
      }
      await act(async () => vi.advanceTimersByTime(1000));
      const staleMic = browserMocks.mics.at(-1)!;
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(loadDraft()!.data.groups.members[0].answers.name.state).toBe(
        state,
      );
      expect(loadDraft()!.data.groups.members[0].answers.name.value).toBeNull();
      expect(
        screen.getByRole("heading", {
          level: 1,
          name: /related to the household head/,
        }).textContent,
      ).toContain("related to the household head");
      expect(staleMic.onresult).toBeNull();
      expect(staleMic.onend).toBeNull();
      expect(screen.queryByRole("button", { name: "Unknown" })).toBeNull();
      expect(screen.queryByText(/^Selected:/)).toBeNull();
    },
  );
  it.each([
    ["self", "en-IN", "August fifteenth nineteen ninety five"],
    ["assisted", "hi-IN", "पंद्रह अगस्त उन्नीस सौ पंचानवे"],
  ] as const)(
    "normalizes the spoken birth date in %s before preview and save",
    async (mode, locale, transcript) => {
      let draft = addRecord(
        createSession(populationSurvey, locale, mode),
        "members",
      );
      const recordId = draft.data.groups.members[0].id;
      for (const [target, value] of [
        [{ fieldId: "memberCount" }, 1],
        [{ groupId: "members", recordId, fieldId: "pe1" }, "Ramesh Patil"],
        [{ groupId: "members", recordId, fieldId: "pe2" }, "head"],
        [{ groupId: "members", recordId, fieldId: "pe3" }, "male"],
      ] as const) {
        const quote = String(value);
        draft = applyTurn(draft, {
          id: newId(),
          revision: draft.revision,
          source: "manual",
          transcript: quote,
          patches: [
            { target, value, state: "captured", correction: false, quote },
          ],
        }).session;
      }
      saveDraft(draft);
      render(<SurveyApp definition={populationSurvey} />);
      fireEvent.click(
        screen.getByRole("button", {
          name: locale === "hi-IN" ? /साक्षात्कार जारी रखें/ : /Resume interview/,
        }),
      );
      await act(async () => vi.advanceTimersByTime(1000));
      if (mode === "assisted") {
        fireEvent.click(
          within(screen.getByRole("dialog")).getByRole("button", {
            name: "Start answer",
          }),
        );
        await act(async () => vi.advanceTimersByTime(1000));
      }
      const mic = browserMocks.mics.at(-1)!;
      await act(async () => {
        mic.onresult?.({
          resultIndex: 0,
          results: { length: 1, 0: { isFinal: true, 0: { transcript } } },
        });
        mic.onend?.();
      });
      expect(
        within(screen.getByRole("dialog")).getByText("1995-08-15"),
      ).toBeTruthy();
      await act(async () => vi.advanceTimersByTime(4000));
      const saved = loadDraft()!.data.groups.members[0].answers.pe4;
      expect(saved.value).toBe("1995-08-15");
      expect(saved.evidence?.quote).toBe(transcript);
      const age = loadDraft()!.data.groups.members[0].answers.pe4Age;
      expect(age.state).toBe("captured");
      expect(age.derivedFrom?.fieldId).toBe("pe4");
      expect(age.evidence).toBeUndefined();
    },
  );
  it("requests microphone permission on entry once in Strict Mode and releases the stream", async () => {
    const stop = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop }],
    });
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    await act(async () => {
      render(
        <React.StrictMode>
          <SurveyApp definition={householdSurvey} />
        </React.StrictMode>,
      );
    });
    expect(getUserMedia).toHaveBeenCalledExactlyOnceWith({ audio: true });
    expect(stop).toHaveBeenCalledOnce();
    expect(browserMocks.mics).toHaveLength(0);
    expect(browserMocks.spoken).toHaveLength(0);
  });
  it("explains denied microphone permission without blocking setup", async () => {
    const getUserMedia = vi
      .fn()
      .mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    await act(async () => {
      render(<SurveyApp definition={householdSurvey} />);
    });
    expect(screen.getByText(/Microphone access was denied/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      (
        screen.getByRole("radio", {
          name: /Conversation Interview/,
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(screen.getByRole("radio", { name: /Form entry/ })).toBeTruthy();
  });
  it("releases microphone tracks when permission resolves after leaving the page", async () => {
    const stop = vi.fn();
    let grant!: (stream: { getTracks: () => { stop: () => void }[] }) => void;
    const getUserMedia = vi.fn(
      () =>
        new Promise((resolve) => {
          grant = resolve;
        }),
    );
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    const view = render(<SurveyApp definition={householdSurvey} />);
    view.unmount();
    await act(async () => {
      grant({ getTracks: () => [{ stop }] });
    });
    expect(stop).toHaveBeenCalledOnce();
  });
  it("offers both Census phases and starts the selected official questionnaire", () => {
    localStorage.clear();
    render(<SurveyApp />);
    const surveys = screen.getByRole("group", {
      name: "Select a Janaganana survey",
    });
    expect(within(surveys).getAllByRole("radio")).toHaveLength(2);
    fireEvent.click(screen.getByText("View 33 notified survey items"));
    expect(
      screen.getByText("Main Cereal consumed in the household."),
    ).toBeTruthy();
    fireEvent.click(
      within(surveys).getByRole("radio", { name: /Population Enumeration/ }),
    );
    expect(screen.getByText("View 38 notified survey items")).toBeTruthy();
    expect(screen.getByText("Availability of Driving License")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    if (!screen.queryByRole("radio", { name: /Form entry/ })) {
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    }
    fireEvent.click(screen.getByRole("radio", { name: /Form entry/ }));
    if (screen.queryByRole("button", { name: "Continue" }))
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Start form" }));
    const count = screen.getByRole("spinbutton", { name: "Household size" });
    fireEvent.change(count, { target: { value: "2" } });
    fireEvent.blur(count);
    expect(
      screen.getAllByRole("textbox", { name: "1. Name of the person" }),
    ).toHaveLength(2);
    const genders = screen.getAllByRole("combobox", { name: "3. Gender" });
    fireEvent.change(genders[0], { target: { value: "female" } });
    expect(loadDraft()!.data.groups.members[0].answers.pe3.value).toBe(
      "female",
    );
    expect(
      screen.getAllByLabelText(/4\. Date of birth/, { selector: "input" }),
    ).toHaveLength(2);
    expect(
      screen.queryAllByRole("spinbutton", { name: "Age (in completed years)" }),
    ).toHaveLength(0);
    expect(loadDraft()!.definition.id).toBe("janagananaPopulation");
    expect(loadDraft()!.definition.source!.notification).toBe("S.O. 4505(E)");
    cleanup();
    render(<SurveyApp />);
    expect(
      screen.getAllByRole("textbox", { name: "1. Name of the person" }),
    ).toHaveLength(2);
    expect(browserMocks.mics).toHaveLength(0);
  });
  it("starts all 33 housing items without creating member records", () => {
    localStorage.clear();
    render(<SurveyApp />);
    if (screen.queryByRole("button", { name: "Continue" })) {
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    }
    fireEvent.click(screen.getByRole("radio", { name: /Form entry/ }));
    if (screen.queryByRole("button", { name: "Continue" }))
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Start form" }));
    expect(
      screen.getByRole("textbox", { name: /1. Building number/ }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("textbox", { name: /33. Mobile Number/ }),
    ).toBeNull();
    fireEvent.change(
      screen.getByRole("combobox", { name: /6. Ascertain use/ }),
      { target: { value: "residence" } },
    );
    const householdNumber = screen.getByRole("textbox", {
      name: /8. Household number/,
    });
    fireEvent.change(householdNumber, { target: { value: "1" } });
    fireEvent.blur(householdNumber);
    expect(
      screen.getByRole("textbox", { name: /33. Mobile Number/ }),
    ).toBeTruthy();
    expect(loadDraft()!.definition.fields).toHaveLength(33);
    expect(loadDraft()!.definition.groups).toHaveLength(0);
  });
  it("automatically skips inapplicable housing fields and reopens them after scope changes", () => {
    localStorage.clear();
    render(<SurveyApp />);
    if (screen.queryByRole("button", { name: "Continue" })) {
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    }
    fireEvent.click(screen.getByRole("radio", { name: /Form entry/ }));
    if (screen.queryByRole("button", { name: "Continue" }))
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Start form" }));
    fireEvent.change(
      screen.getByRole("combobox", { name: /6. Ascertain use/ }),
      { target: { value: "residence" } },
    );
    const householdNumber = screen.getByRole("textbox", {
      name: /8. Household number/,
    });
    fireEvent.change(householdNumber, { target: { value: "1" } });
    fireEvent.blur(householdNumber);
    const rooms = screen.getByRole("spinbutton", {
      name: /14. Number of dwelling rooms/,
    });
    const field = within(rooms.closest(".traditional-field") as HTMLElement);
    expect(field.queryByRole("button", { name: "Not applicable" })).toBeNull();
    fireEvent.change(rooms, { target: { value: "1.5" } });
    fireEvent.blur(rooms);
    expect(field.getByRole("alert").textContent).toContain("whole number");
    fireEvent.change(rooms, { target: { value: "0" } });
    fireEvent.blur(rooms);
    expect(loadDraft()!.data.answers.hlo14.value).toBe(0);
    fireEvent.change(
      screen.getByRole("combobox", { name: /6. Ascertain use/ }),
      { target: { value: "shop" } },
    );
    expect(
      screen.queryByRole("spinbutton", {
        name: /14. Number of dwelling rooms/,
      }),
    ).toBeNull();
    expect(loadDraft()!.data.answers.hlo14.value).toBe("Not applicable");
    fireEvent.change(
      screen.getByRole("combobox", { name: /6. Ascertain use/ }),
      { target: { value: "residence" } },
    );
    const reopenedHousehold = screen.getByRole("textbox", {
      name: /8. Household number/,
    });
    fireEvent.change(reopenedHousehold, { target: { value: "1" } });
    fireEvent.blur(reopenedHousehold);
    const reopenedRooms = screen.getByRole("spinbutton", {
      name: /14. Number of dwelling rooms/,
    }) as HTMLInputElement;
    expect(reopenedRooms.value).toBe("");
    expect(loadDraft()!.data.answers.hlo14.state).toBe("missing");
    cleanup();
    render(<SurveyApp />);
    const restoredRooms = screen.getByRole("spinbutton", {
      name: /14. Number of dwelling rooms/,
    });
    const restoredField = within(
      restoredRooms.closest(".traditional-field") as HTMLElement,
    );
    expect((restoredRooms as HTMLInputElement).value).toBe("");
    expect(loadDraft()!.data.answers.hlo14.state).toBe("missing");
    fireEvent.change(restoredRooms, { target: { value: "2" } });
    fireEvent.blur(restoredRooms);
    expect(restoredField.queryByRole("alert")).toBeNull();
    expect(loadDraft()!.data.answers.hlo14.value).toBe(2);
  });
  it("edits speech spelling without a second delay, then accepts choice and typed answers immediately", async () => {
    render(<SurveyApp definition={householdSurvey} />);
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
    expect(stage.queryByText(/^Selected:/)).toBeNull();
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
    render(<SurveyApp definition={householdSurvey} />);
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
  it.each([
    ["one", 1],
    ["two", 2],
  ])(
    "reviews and saves a short interim-only %s as a household count",
    async (text, value) => {
      saveDraft(createSession(householdSurvey, "en-IN", "self"));
      render(<SurveyApp definition={householdSurvey} />);
      fireEvent.click(screen.getByRole("button", { name: /Resume interview/ }));
      await act(async () => vi.advanceTimersByTime(1000));
      const mic = browserMocks.mics.at(-1)!;
      await act(async () => {
        mic.onresult?.({
          resultIndex: 0,
          results: {
            length: 1,
            0: { isFinal: false, 0: { transcript: text } },
          },
        });
        mic.onend?.();
      });
      expect(
        screen.getByRole("progressbar", { name: "Auto-confirm answer" }),
      ).toBeTruthy();
      expect(loadDraft()!.data.answers.memberCount.state).toBe("missing");
      await act(async () => vi.advanceTimersByTime(5000));
      expect(loadDraft()!.data.answers.memberCount.value).toBe(value);
      expect(loadDraft()!.data.answers.memberCount.state).toBe("captured");
    },
  );
  it("keeps assisted questions silent and waits for a mic tap on each question", async () => {
    saveDraft({ ...loadDraft()!, mode: "assisted" });
    render(<SurveyApp definition={householdSurvey} />);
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
    expect(stage.queryByText(/^Selected:/)).toBeNull();
    expect(
      stage.getByRole("heading", {
        name: "How old is this member, in completed years?",
      }),
    ).toBeTruthy();
    expect(browserMocks.mics).toHaveLength(1);
  });
  it("requires compulsory answers before reviewing and submits without audio", async () => {
    saveDraft({ ...loadDraft()!, mode: "form" });
    render(<SurveyApp definition={householdSurvey} />);
    fireEvent.click(screen.getByRole("button", { name: /Resume interview/ }));
    const form = within(screen.getByRole("region", { name: "Survey form" }));
    expect(
      (
        form.getByRole("button", {
          name: "Review",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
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
    expect(
      (
        form.getByRole("button", {
          name: "Review",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.blur(occupation);
    expect(
      (
        form.getByRole("button", {
          name: "Review",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    fireEvent.change(age, { target: { value: "999" } });
    fireEvent.blur(age);
    expect(
      (
        form.getByRole("button", {
          name: "Review",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.change(age, { target: { value: "42" } });
    fireEvent.blur(age);
    fireEvent.click(form.getByRole("button", { name: "Review" }));
    expect(loadDraft()!.data.groups.members[0].answers.occupation.value).toBe(
      "Teacher",
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /I have reviewed/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm record" }));
    expect(window.location.pathname).toBe("/complete");
    expect(loadDraft()!.completed).toBe(true);
    expect(loadDraft()!.mode).toBe("form");
    expect(browserMocks.mics).toHaveLength(0);
    expect(browserMocks.spoken).toHaveLength(0);
  });
  it("starts form entry at its own URL and preserves the draft through review navigation and reload", () => {
    render(<SurveyApp definition={householdSurvey} />);
    if (screen.queryByRole("button", { name: "Continue" })) {
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    }
    fireEvent.click(screen.getByRole("radio", { name: /Form entry/ }));
    if (screen.queryByRole("button", { name: "Continue" }))
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Start form" }));
    expect(window.location.pathname).toBe("/interview/form");
    const size = screen.getByRole("spinbutton", { name: "Household size" });
    fireEvent.change(size, { target: { value: "2" } });
    fireEvent.blur(size);
    expect(
      (
        screen.getByRole("button", {
          name: "Review",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    for (const [label, values] of [
      [/Full name/, ["Ramesh", "Sita"]],
      [/Age/, ["42", "40"]],
      [/Occupation/, ["Teacher", "Farmer"]],
    ] as const) {
      screen.getAllByLabelText(label).forEach((input, index) => {
        fireEvent.change(input, { target: { value: values[index] } });
        fireEvent.blur(input);
      });
    }
    for (const [label, values] of [
      [/Relationship/, ["head", "spouse"]],
      [/Education/, ["graduate", "graduate"]],
    ] as const) {
      screen.getAllByLabelText(label).forEach((input, index) => {
        fireEvent.change(input, { target: { value: values[index] } });
      });
    }
    expect(
      (
        screen.getByRole("button", {
          name: "Review",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(window.location.pathname).toBe("/review");
    fireEvent.click(screen.getByRole("button", { name: "Back to interview" }));
    expect(window.location.pathname).toBe("/interview/form");
    cleanup();
    render(<SurveyApp definition={householdSurvey} />);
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
    render(<SurveyApp definition={householdSurvey} />);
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
    render(<SurveyApp definition={householdSurvey} />);
    expect(window.location.pathname).toBe("/setup");
    expect(screen.getByText(/There is no saved draft/)).toBeTruthy();
  });
  it("keeps the saved mode when someone opens a different interview URL", () => {
    saveDraft({ ...loadDraft()!, mode: "form" });
    window.history.replaceState(null, "", "/interview/self");
    render(<SurveyApp definition={householdSurvey} />);
    expect(window.location.pathname).toBe("/interview/form");
    expect(screen.getByRole("region", { name: "Survey form" })).toBeTruthy();
    expect(browserMocks.spoken).toHaveLength(0);
  });
  it("cannot bypass explicit submission by opening the completion URL", () => {
    window.history.replaceState(null, "", "/complete");
    render(<SurveyApp definition={householdSurvey} />);
    expect(window.location.pathname).toBe("/review");
    expect(loadDraft()!.completed).toBe(false);
    expect(
      screen
        .getByRole("button", { name: "Confirm record" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });
  it("discards a pending voice preview on browser navigation and ignores its old countdown", async () => {
    render(<SurveyApp definition={householdSurvey} />);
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
    render(<SurveyApp definition={householdSurvey} />);
    expect(screen.queryByRole("radio", { name: /Marathi/ })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(document.documentElement.lang).toBe("hi-IN");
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
