import { beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "test-owner" }) }),
}));
let store: typeof import("../lib/server/conversations/store");
let api: typeof import("../app/api/conversations/[id]/route");
let id: string;
const who = createHash("sha256").update("test-owner").digest("hex");
beforeEach(async () => {
  vi.resetModules();
  process.env.CONVERSATION_ALLOW_FILE_DEMO = "true";
  process.env.CONVERSATION_DATA_DIR = await mkdtemp(
    join(tmpdir(), "conversation-test-"),
  );
  process.env.SARVAM_API_KEY = "mock";
  process.env.GEMINI_API_KEY = "mock";
  store = await import("../lib/server/conversations/store");
  api = await import("../app/api/conversations/[id]/route");
  const { createSession } = await import("../lib/engine/session");
  const { houselistingSurvey } = await import("../lib/survey/census");
  const session = createSession(houselistingSurvey, "en-IN");
  id = session.id;
  await store.save({
    id,
    owner: who,
    revision: 0,
    session,
    state: "ready",
    clips: [],
    createdAt: Date.now(),
    audit: [],
  });
});
const post = (body: object, origin = "http://localhost:3000") =>
  api.POST(
    new Request("http://localhost:3000/api/conversations/" + id, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
describe("conversation API barriers", () => {
  it("rejects cross-origin mutations and unrelated owners", async () => {
    expect(
      (await post({ action: "finish", revision: 0 }, "https://evil.invalid"))
        .status,
    ).toBe(403);
    await expect(store.load(id, "other")).rejects.toThrow("Not found");
  });
  it("rejects stale mutations", async () => {
    expect((await post({ action: "finish", revision: 9 })).status).toBe(400);
  });
  it("blocks completion before review and missing required answers", async () => {
    expect(
      (await post({ action: "complete", revision: 0, reviewed: true })).status,
    ).toBe(400);
    expect((await post({ action: "finish", revision: 0 })).status).toBe(200);
    expect(
      (await post({ action: "complete", revision: 1, reviewed: true })).status,
    ).toBe(400);
  });
  it("does not expose ownership secrets", async () => {
    const r = await api.GET(new Request("http://localhost"), {
      params: Promise.resolve({ id }),
    });
    expect(await r.json()).not.toHaveProperty("owner");
  });
  it("excludes concurrent capture and fences cleanup after lease expiry", async () => {
    const { acquireStream, releaseStream } =
      await import("../lib/server/conversations/realtime");
    const { finalizeTranscript } =
      await import("../lib/server/conversations/stream");
    const url = new URL("http://localhost/?id=" + id);
    const first = await acquireStream(url, who);
    await expect(acquireStream(url, who)).rejects.toThrow(
      "Capture unavailable",
    );
    const response = await api.GET(new Request("http://localhost"), {
      params: Promise.resolve({ id }),
    });
    expect(await response.json()).not.toHaveProperty("streamingToken");
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 46000);
    try {
      const replacement = await acquireStream(url, who);
      await releaseStream(first);
      await expect(
        finalizeTranscript(id, who, "Stale transcript", first.token),
      ).rejects.toThrow("Capture lease expired");
      await finalizeTranscript(
        id,
        who,
        "Current transcript",
        replacement.token,
      );
      await releaseStream(replacement);
      expect(
        (await store.load(id, who)).clips.map((clip) => clip.transcript),
      ).toEqual(["Current transcript"]);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
