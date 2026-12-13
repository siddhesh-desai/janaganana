// @vitest-environment jsdom
import React, { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { SetupWizard } from "../components/setup-wizard";
import { censusSurveys } from "../lib/survey/census";
import type { Locale } from "../lib/survey/schema";
import type { InterviewMode } from "../lib/interview-mode";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("starts Conversation Interview after Survey and Entry mode without a language page", async () => {
  const started = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ enabled: true })),
  );
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn() } });
  vi.stubGlobal("AudioWorkletNode", class {});
  vi.stubGlobal("indexedDB", {});
  render(
    <SetupWizard
      locale="en-IN"
      onLocale={vi.fn()}
      definitions={censusSurveys}
      definition={censusSurveys[0]}
      onSurvey={vi.fn()}
      mode="conversation"
      onMode={vi.fn()}
      supported={false}
      ttsSupported={false}
      onVoiceReady={vi.fn()}
      onStart={started}
      onResume={vi.fn()}
      notice=""
      storageError=""
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await waitFor(() =>
    expect(
      (
        screen.getByRole("button", {
          name: "Start interview",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole("button", { name: "Start interview" }));
  expect(started).toHaveBeenCalledOnce();
  expect(
    screen.queryByRole("group", { name: "Interview language" }),
  ).toBeNull();
});

it("shows one question at a time, retains choices on Back, and starts with the selected configuration", () => {
  const started = vi.fn();
  const voiceReady = vi.fn();
  function Harness() {
    const [locale, setLocale] = useState<Locale>("en-IN");
    const [survey, setSurvey] = useState(censusSurveys[0].id);
    const [mode, setMode] = useState<InterviewMode>("self");
    return (
      <SetupWizard
        locale={locale}
        onLocale={setLocale}
        definitions={censusSurveys}
        definition={censusSurveys.find((d) => d.id === survey)!}
        onSurvey={setSurvey}
        mode={mode}
        onMode={setMode}
        supported={false}
        ttsSupported={false}
        onVoiceReady={voiceReady}
        onStart={() => started({ locale, survey, mode })}
        onResume={vi.fn()}
        notice=""
        storageError=""
      />
    );
  }
  render(<Harness />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
    "What would you like to count?",
  );
  fireEvent.click(
    screen.getByRole("radio", { name: /Population Enumeration/ }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(
    screen.getAllByRole("radio").map((r) => (r as HTMLInputElement).value),
  ).toEqual(["conversation", "self", "assisted", "form"]);
  fireEvent.click(screen.getByRole("radio", { name: /Form entry/ }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
    "Which language feels like home?",
  );
  fireEvent.click(screen.getByRole("radio", { name: /हिंदी/ }));
  fireEvent.click(screen.getByRole("button", { name: "वापस" }));
  expect(
    (screen.getByRole("radio", { name: /फॉर्म भरें/ }) as HTMLInputElement)
      .checked,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "आगे बढ़ें" }));
  expect(
    (screen.getByRole("radio", { name: /हिंदी/ }) as HTMLInputElement).checked,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "फ़ॉर्म शुरू करें" }));
  expect(started).toHaveBeenCalledExactlyOnceWith({
    locale: "hi-IN",
    survey: censusSurveys[1].id,
    mode: "form",
  });
});
