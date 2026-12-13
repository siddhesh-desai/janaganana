// @vitest-environment jsdom
import React, { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SetupWizard } from "../components/setup-wizard";
import { censusSurveys } from "../lib/survey/census";
import type { Locale } from "../lib/survey/schema";
import type { InterviewMode } from "../lib/interview-mode";

afterEach(cleanup);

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
    "Which language feels like home?",
  );
  expect(screen.queryByRole("radio", { name: /Form entry/ })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: /हिंदी/ }));
  fireEvent.click(screen.getByRole("button", { name: "आगे बढ़ें" }));
  expect(screen.queryByRole("radio", { name: /Listen and answer/ })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: /जनसंख्या गणना/ }));
  fireEvent.click(screen.getByRole("button", { name: "वापस" }));
  expect(
    (screen.getByRole("radio", { name: /हिंदी/ }) as HTMLInputElement).checked,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "आगे बढ़ें" }));
  expect(
    (screen.getByRole("radio", { name: /जनसंख्या गणना/ }) as HTMLInputElement)
      .checked,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "आगे बढ़ें" }));
  expect(
    screen
      .getAllByRole("radio")
      .map((radio) => (radio as HTMLInputElement).value),
  ).toEqual(["conversation", "self", "assisted", "form"]);
  expect(
    (
      screen.getByRole("button", {
        name: "साक्षात्कार शुरू करें",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: /फॉर्म भरें/ }));
  fireEvent.click(screen.getByRole("button", { name: "फ़ॉर्म शुरू करें" }));
  expect(started).toHaveBeenCalledExactlyOnceWith({
    locale: "hi-IN",
    survey: censusSurveys[1].id,
    mode: "form",
  });
});
