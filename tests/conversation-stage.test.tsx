// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { ConversationStage } from "../components/conversation-stage";
import { ConversationPoints } from "../components/conversation-points";
import { ConversationTranscript } from "../components/conversation-transcript";
import { ModePreview } from "../components/landing-interactions";
import { createSession } from "../lib/engine/session";
import { houselistingSurvey, populationSurvey } from "../lib/survey/census";
import type { Conversation } from "../lib/conversation/state";
const mic = vi.hoisted(() => ({
  event: undefined as undefined | ((e: Record<string, unknown>) => void),
  stop: vi.fn(),
}));
vi.mock("../lib/conversation/realtime", () => ({
  startRealtime: vi.fn(async (_id, event) => {
    mic.event = event;
    return mic.stop;
  }),
}));
vi.mock("../lib/conversation/local-buffer", () => ({
  audioBuffer: { all: async () => [] },
}));
let c: Conversation;
let mutations: string[];
beforeEach(() => {
  window.history.replaceState(null, "", "/interview/conversation?locale=en-IN");
  localStorage.clear();
  mic.stop.mockReset();
  mutations = [];
  const session = createSession(houselistingSurvey, "en-IN", "conversation");
  c = {
    id: session.id,
    owner: "",
    transcriptLocale: "en-IN",
    session,
    state: "ready",
    revision: 0,
    clips: [],
    audit: [],
    createdAt: Date.now(),
  };
  localStorage.setItem("conversation-id", c.id);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url, init?: RequestInit) => {
      if (init?.method === "POST") {
        const body = JSON.parse(init.body as string);
        mutations.push(body.action);
        if (body.action === "finish") {
          c.state = "finalizing";
          c.analysis = {
            status: "done",
            clipIds: c.clips.map((s) => s.id),
            warnings: [],
            assumptions: [],
          };
        }
        c.revision++;
      }
      return Response.json(structuredClone(c));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("opens guidance during recording, retains new speech alongside saved text, completes and restores the transcript", async () => {
  const view = render(<ConversationStage />);
  await screen.findByRole("button", { name: "Start conversation microphone" });
  fireEvent.click(
    screen.getByRole("button", { name: "Start conversation microphone" }),
  );
  await screen.findByText("Listening to your conversation");
  fireEvent.click(screen.getByText("Points to cover in conversation"));
  fireEvent.click(screen.getByText("Points to cover in conversation"));
  expect(
    document.querySelector(".conversation-points")?.hasAttribute("open"),
  ).toBe(true);
  expect(mic.stop).not.toHaveBeenCalled();
  c.clips.push({
    id: "one",
    hash: "stream",
    status: "done",
    transcript: "हम चार लोग हैं।",
    proposals: [],
    translation: {
      locale: "en-IN",
      status: "done",
      text: "There are four of us.",
    },
  });
  await act(async () => {
    mic.event?.({ event: "draft.updated" });
  });
  expect(await screen.findByText("There are four of us.")).toBeTruthy();
  const next = {
    id: "two",
    hash: "stream",
    status: "done" as const,
    transcript: "हम किराए पर रहते हैं।",
    proposals: [],
    translation: { locale: "en-IN" as const, status: "pending" as const },
  };
  await act(async () => {
    mic.event?.({
      event: "transcript.final",
      segment: next,
      text: next.transcript,
      language_code: "hi-IN",
    });
  });
  const panel = screen.getByRole("region", { name: "Conversation transcript" });
  expect(within(panel).getByText("There are four of us.")).toBeTruthy();
  expect(within(panel).getByText("Translating…")).toBeTruthy();
  c.clips.push({
    ...next,
    translation: {
      locale: "en-IN",
      status: "done",
      text: "We live in a rented house.",
    },
  });
  await act(async () => {
    mic.event?.({ event: "draft.updated" });
  });
  expect(await screen.findByText("We live in a rented house.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Pause" }));
  await act(async () => {
    mic.event?.({ event: "session.end" });
  });
  expect(mic.stop).toHaveBeenCalledTimes(1);
  fireEvent.click(
    screen.getByRole("button", { name: "Complete conversation" }),
  );
  await screen.findByText("Let’s fill in the gaps");
  expect(mutations).toContain("finish");
  expect(screen.getByRole("button", { name: /Record more/ })).toBeTruthy();
  view.unmount();
  render(<ConversationStage />);
  await screen.findByText("Let’s fill in the gaps");
  expect(screen.getByText("There are four of us.")).toBeTruthy();
  expect(screen.getByText("We live in a rented house.")).toBeTruthy();
});

it("uses pinned questions and answer options for each survey, including repeatable member points", () => {
  const view = render(
    <ConversationPoints definition={houselistingSurvey} locale="en-IN" />,
  );
  expect(
    screen.getAllByText(houselistingSurvey.fields[0].question["en-IN"]).length,
  ).toBeGreaterThan(0);
  const selectedField = houselistingSurvey.fields.find(
    (f) => f.options.length,
  )!;
  expect(
    screen.getByText(selectedField.options[0].label["en-IN"]),
  ).toBeTruthy();
  view.rerender(
    <ConversationPoints definition={populationSurvey} locale="hi-IN" />,
  );
  expect(screen.getByText("परिवार के हर सदस्य के लिए ये बातें बताएँ।")).toBeTruthy();
  expect(
    screen.getAllByText(populationSurvey.groups[0].fields[0].question["hi-IN"])
      .length,
  ).toBeGreaterThan(0);
});

it("shows translation failure and retry while keeping the original text available", () => {
  const retry = vi.fn();
  render(
    <ConversationTranscript
      locale="hi-IN"
      clips={[
        {
          id: "a",
          hash: "stream",
          status: "done",
          transcript: "Name is Meera. Age is 38.",
          proposals: [],
          translation: { locale: "hi-IN", status: "failed" },
        },
      ]}
      onRetry={retry}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "अनुवाद तैयार करें / फिर कोशिश करें" }),
  );
  expect(retry).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText("मूल ट्रांसक्रिप्ट देखें"));
  expect(screen.getByText("Name is Meera. Age is 38.")).toBeTruthy();
});

it("shows all four landing preview modes in order and retains the form preview", async () => {
  render(<ModePreview />);
  const buttons = within(
    screen.getByRole("group", { name: "Explore interview modes" }),
  ).getAllByRole("button");
  expect(buttons.map((b) => b.textContent)).toEqual([
    "Conversation Interview",
    "Self voice",
    "Assisted voice",
    "Form entry",
  ]);
  fireEvent.click(buttons[3]);
  await waitFor(() =>
    expect(document.querySelector('[class*="fakeInput"]')).toBeTruthy(),
  );
});
