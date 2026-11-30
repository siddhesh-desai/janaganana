// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TraditionalForm } from "../components/traditional-form";
import { createSession } from "../lib/engine/session";
import { localized, surveySchema } from "../lib/survey/schema";

afterEach(cleanup);

it("shows calculated age read-only and allows manual age when DOB is unknown", async () => {
  const { populationSurvey } = await import("../lib/survey/census");
  const { addRecord, applyTurn, newId } = await import("../lib/engine/session");
  let session = addRecord(
    createSession(populationSurvey, "en-IN", "form"),
    "members",
  );
  session.createdAt = "2026-11-30T00:00:00Z";
  const target = {
    groupId: "members",
    recordId: session.data.groups.members[0].id,
    fieldId: "pe4",
  };
  const props = {
    onCommit: vi.fn(() => null),
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    onReview: vi.fn(),
  };
  session = applyTurn(session, {
    id: newId(),
    revision: session.revision,
    transcript: "2000-11-30",
    source: "manual",
    patches: [
      {
        target,
        value: "2000-11-30",
        state: "captured",
        correction: true,
        quote: "2000-11-30",
      },
    ],
  }).session;
  const view = render(<TraditionalForm session={session} {...props} />);
  const age = () =>
    screen.getByRole("spinbutton", {
      name: "Age (in completed years)",
    }) as HTMLInputElement;
  expect(age().value).toBe("26");
  expect(age().readOnly).toBe(true);
  expect(
    screen.getByText(/Calculated from date of birth as of 2026-11-30/),
  ).toBeTruthy();
  session = applyTurn(session, {
    id: newId(),
    revision: session.revision,
    transcript: "Unknown",
    source: "manual",
    patches: [
      {
        target,
        value: null,
        state: "unknown",
        correction: true,
        quote: "Unknown",
      },
    ],
  }).session;
  view.rerender(<TraditionalForm session={session} {...props} />);
  expect(age().readOnly).toBe(false);
  expect(age().value).toBe("");
});

it("keeps externally inserted text in the ordinary validation/save path", () => {
  const definition = surveySchema.parse({
    id: "dictation-check",
    version: 1,
    title: localized("Household details"),
    description: localized("A focused text insertion check."),
    fields: [
      {
        id: "name",
        label: localized("Full name"),
        question: localized("Your full name?"),
        type: "text",
        required: true,
      },
    ],
    groups: [],
  });
  const onCommit = vi.fn(() => null);
  render(
    <TraditionalForm
      session={createSession(definition, "en-IN", "form")}
      onCommit={onCommit}
      onAdd={vi.fn()}
      onRemove={vi.fn()}
      onReview={vi.fn()}
    />,
  );
  const input = screen.getByRole("textbox", { name: /Full name/ });
  fireEvent.focus(input);
  // Dictation tools insert ordinary text; this does not simulate Wispr audio.
  fireEvent.input(input, { target: { value: "Sunita Patil" } });
  expect((input as HTMLInputElement).value).toBe("Sunita Patil");
  expect(onCommit).not.toHaveBeenCalled();
  fireEvent.blur(input);
  expect(onCommit).toHaveBeenCalledExactlyOnceWith(
    { fieldId: "name" },
    "Sunita Patil",
    "captured",
  );
  expect(input.getAttribute("aria-describedby")).toContain("dictation");
  expect(
    screen.getByRole("link", { name: "Get Flow" }).getAttribute("href"),
  ).toBe("https://wisprflow.ai/downloads");
});

it("shows marriage details only after an applicable marital status is selected", async () => {
  const { populationSurvey } = await import("../lib/survey/census");
  const { addRecord, applyTurn, newId } = await import("../lib/engine/session");
  let session = addRecord(
    createSession(populationSurvey, "en-IN", "form"),
    "members",
  );
  const recordId = session.data.groups.members[0].id;
  const props = {
    onCommit: vi.fn(() => null),
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    onReview: vi.fn(),
  };
  const view = render(<TraditionalForm session={session} {...props} />);
  const marriageAge = () =>
    screen.queryByRole("spinbutton", { name: /Age at Marriage/ });
  expect(marriageAge()).toBeNull();
  for (const status of [
    "never_married",
    "married",
    "widowed",
    "divorced",
    "separated",
    "never_married",
  ]) {
    session = applyTurn(session, {
      id: newId(),
      revision: session.revision,
      transcript: status,
      source: "manual",
      patches: [
        {
          target: { groupId: "members", recordId, fieldId: "pe5" },
          value: status,
          state: "captured",
          correction: true,
          quote: status,
        },
      ],
    }).session;
    view.rerender(<TraditionalForm session={session} {...props} />);
    expect(!!marriageAge()).toBe(status !== "never_married");
    expect(!!screen.queryByRole("textbox", { name: /Spouse Name/ })).toBe(
      status !== "never_married",
    );
  }
});

it("waits for work status before showing occupation and skips it for non-workers", async () => {
  const { populationSurvey } = await import("../lib/survey/census");
  const { addRecord, applyTurn, newId } = await import("../lib/engine/session");
  let session = addRecord(
    createSession(populationSurvey, "en-IN", "form"),
    "members",
  );
  const target = {
    groupId: "members",
    recordId: session.data.groups.members[0].id,
    fieldId: "pe18",
  };
  const props = {
    onCommit: vi.fn(() => null),
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    onReview: vi.fn(),
  };
  const view = render(<TraditionalForm session={session} {...props} />);
  const occupation = () =>
    screen.queryByRole("textbox", { name: /20. Occupation/ });
  expect(occupation()).toBeNull();
  for (const value of ["no", "yes", "no"]) {
    session = applyTurn(session, {
      id: newId(),
      revision: session.revision,
      transcript: value,
      source: "manual",
      patches: [
        { target, value, state: "captured", correction: true, quote: value },
      ],
    }).session;
    view.rerender(<TraditionalForm session={session} {...props} />);
    expect(!!occupation()).toBe(value === "yes");
    expect(
      screen.getByRole("combobox", { name: /24. Seeking or available/ }),
    ).toBeTruthy();
  }
});
