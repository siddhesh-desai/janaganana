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
import { startRealtime } from "../lib/conversation/realtime";
import { createSession } from "../lib/engine/session";
import { houselistingSurvey, populationSurvey } from "../lib/survey/census";
import type { Conversation } from "../lib/conversation/state";
const mic = vi.hoisted(() => ({
  event: undefined as undefined | ((e: Record<string, unknown>) => void),
  stop: vi.fn(),
}));
vi.mock("../lib/conversation/realtime", () => ({
  startRealtime: vi.fn(async (getId, event) => {
    await getId(new AbortController().signal);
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
        if (body.action === "finish" || body.action === "manualDraft") {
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

it("deletes the saved draft after confirmation and restarts in Conversation Interview", async () => {
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  vi.stubGlobal("confirm", confirm);
  const id = c.id;
  const manifestKey = `audio-manifest-${id}`;
  localStorage.setItem(manifestKey, "{}");
  window.history.replaceState(
    null,
    "",
    `/interview/conversation?survey=${houselistingSurvey.id}&conversation=${id}`,
  );

  render(<ConversationStage />);
  const button = await screen.findByRole("button", {
    name: "Delete draft and start over",
  });
  fireEvent.click(button);
  expect(localStorage.getItem("conversation-id")).toBe(id);
  expect(fetch).toHaveBeenCalledTimes(1);

  fireEvent.click(button);
  await waitFor(() =>
    expect(
      screen.queryByRole("button", {
        name: "Delete draft and start over",
      }),
    ).toBeNull(),
  );
  expect(fetch).toHaveBeenCalledWith(`/api/conversations/${id}`, {
    method: "DELETE",
  });
  expect(localStorage.getItem("conversation-id")).toBeNull();
  expect(localStorage.getItem(manifestKey)).toBeNull();
  expect(location.search).toBe(`?survey=${houselistingSurvey.id}`);
  expect(
    screen.getByRole("button", { name: "Start conversation microphone" }),
  ).toBeTruthy();
});

it("shows browser permission progress and lets the user cancel and retry", async () => {
  vi.mocked(startRealtime).mockImplementationOnce(
    async (_getId, _event, options) => {
      options?.onStartup?.("permission");
      return new Promise((_, reject) => {
        options?.signal?.addEventListener(
          "abort",
          () => reject(options.signal?.reason),
          { once: true },
        );
      });
    },
  );
  render(<ConversationStage />);
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Start conversation microphone",
    }),
  );
  expect(
    await screen.findByText("Allow microphone access in your browser"),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Start conversation microphone",
    }),
  );
  await screen.findByText("Listening to your conversation");
});

it("opens guidance during recording, retains new speech alongside saved text, completes and restores the transcript", async () => {
  const view = render(<ConversationStage />);
  await screen.findByRole("button", { name: "Start conversation microphone" });
  fireEvent.click(
    screen.getByRole("button", { name: "Start conversation microphone" }),
  );
  await screen.findByText("Listening to your conversation");
  await act(async () => {
    mic.event?.({ event: "transcript.partial", text: "We live in" });
  });
  const livePanel = document.querySelector(
    ".conversation-transcript-body",
  ) as HTMLElement;
  expect(livePanel.textContent).toContain("We live in");
  expect(livePanel.textContent).not.toContain(
    "Your conversation will appear here",
  );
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
  expect(livePanel.textContent).toContain("हम किराए पर रहते हैं।");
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

it("shows the saved transcript and a manual entry option while draft extraction is queued", async () => {
  c.state = "finalizing";
  c.analysis = {
    status: "queued",
    clipIds: ["one"],
    warnings: [],
    assumptions: [],
  };
  c.clips.push({
    id: "one",
    hash: "stream",
    status: "done",
    transcript: "Four people live here.",
    proposals: [],
    translation: { locale: "en-IN", status: "pending" },
  });
  render(<ConversationStage />);
  await screen.findByRole("heading", { name: "Draft preparation queued" });
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(
    document.querySelector(".conversation-transcript-body")?.textContent,
  ).toContain("Four people live here.");
  expect(mutations).toEqual([]);
  fireEvent.click(
    screen.getByRole("button", { name: "Enter answers manually" }),
  );
  await screen.findByText("Let’s fill in the gaps");
  expect(mutations).toEqual(["manualDraft"]);
});

it("puts a saved inference beside its form answer and hides the Wispr guide in conversation drafts", async () => {
  const floor = houselistingSurvey.fields.find((field) =>
    field.label["en-IN"].includes("material of floor"),
  )!;
  const reason = "Marble maps to Other.";
  c.state = "finalizing";
  c.analysis = {
    status: "done",
    clipIds: [],
    warnings: [],
    assumptions: [`${floor.label["en-IN"]}: ${reason}`],
  };
  c.session.data.answers[floor.id] = {
    state: "captured",
    value: floor.options.at(-1)!.value,
    evidence: {
      quote: "It has a marble floor.",
      source: "sarvam",
      turnId: "floor",
    },
  };
  render(<ConversationStage />);
  const answer = await screen.findByRole("combobox", {
    name: /material of floor/i,
  });
  const note = document.getElementById(`${answer.id}-inference`);
  expect(answer.getAttribute("aria-describedby")).toContain(note?.id);
  expect(note?.textContent).toContain(reason);
  expect(screen.queryByText("Check inferred and missing details")).toBeNull();
  expect(screen.queryByRole("link", { name: "Get Flow" })).toBeNull();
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
  expect(
    within(
      document.querySelector(".conversation-original") as HTMLElement,
    ).getByText("Name is Meera. Age is 38."),
  ).toBeTruthy();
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
