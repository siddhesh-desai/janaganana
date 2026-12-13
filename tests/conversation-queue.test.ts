import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSession } from "../lib/engine/session";
import { houselistingSurvey } from "../lib/survey/census";
import type { Conversation } from "../lib/conversation/state";
const queue = vi.hoisted(() => ({
  enqueue: vi.fn(async (..._args: unknown[]) => {}),
  query: vi.fn(async (..._args: unknown[]) => ({ rows: [], rowCount: 0 })),
}));
vi.mock("../lib/server/conversations/jobs", () => ({ enqueue: queue.enqueue }));
vi.mock("../lib/server/conversations/db", () => ({
  query: queue.query,
  dbTransaction: async (fn: () => unknown) => fn(),
}));
import { queueTranslations } from "../lib/server/conversations/translation";
let c: Conversation;
beforeEach(() => {
  queue.enqueue.mockClear();
  queue.query.mockClear();
  vi.stubEnv("DATABASE_URL", "configured-test-database");
  const session = createSession(houselistingSurvey, "hi-IN", "conversation");
  c = {
    id: session.id,
    owner: "test-owner",
    session,
    revision: 0,
    state: "ready",
    audit: [],
    createdAt: Date.now(),
    clips: [
      {
        id: "speech-one",
        hash: "stream",
        status: "done",
        transcript: "There are 4 people.",
        proposals: [],
      },
    ],
  };
});
afterEach(() => vi.unstubAllEnvs());

it("updates automatic output language when the majority changes and retranslates earlier parts", async () => {
  c.languageMode = "auto";
  c.clips[0].transcript = "हम अपने परिवार में चार लोग साथ रहते हैं।";
  await queueTranslations(c);
  expect(c.transcriptLocale).toBe("hi-IN");
  expect(c.session.locale).toBe("hi-IN");
  c.clips.push({
    id: "english",
    hash: "stream",
    status: "done",
    proposals: [],
    transcript:
      "We are all living together in this house and we have been staying here for many years now.",
  });
  await queueTranslations(c);
  expect(c.transcriptLocale).toBe("en-IN");
  expect(c.clips.every((clip) => clip.translation?.locale === "en-IN")).toBe(
    true,
  );
});

it("queues only translation during recording and pins the selected language", async () => {
  await queueTranslations(c);
  expect(c.transcriptLocale).toBe("hi-IN");
  expect(queue.enqueue).toHaveBeenCalledExactlyOnceWith(
    c.id,
    "translate",
    expect.stringContaining("speech-one/hi-IN"),
    { owner: c.owner, clipId: "speech-one" },
  );
  expect(c.session.data.answers.hlo9.state).toBe("missing");
  await queueTranslations(c);
  expect(queue.enqueue).toHaveBeenCalledTimes(1);
});

it("preserves completed translations and bounded failures until an explicit retry", async () => {
  c.clips[0].translation = { locale: "hi-IN", status: "failed" };
  c.clips.push({
    ...c.clips[0],
    id: "speech-two",
    translation: { locale: "hi-IN", status: "done", text: "हम 4 लोग हैं।" },
  });
  await queueTranslations(c);
  expect(queue.enqueue).not.toHaveBeenCalled();
  await queueTranslations(c, true);
  expect(queue.enqueue).toHaveBeenCalledTimes(1);
  expect(c.clips[0].translation?.status).toBe("pending");
  expect(c.clips[1].translation?.text).toBe("हम 4 लोग हैं।");
});
