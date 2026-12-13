import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createSession, targets, answerFor } from "../lib/engine/session";
import { houselistingSurvey } from "../lib/survey/census";
import { exportCSV, exportJSON } from "../lib/engine/export";
import type { Conversation } from "../lib/conversation/state";

const jobs = vi.hoisted(() => ({
  enqueue: vi.fn(async (..._args: unknown[]) => {}),
}));
vi.mock("../lib/server/conversations/jobs", () => jobs);
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "flow-owner" }) }),
}));
let store: typeof import("../lib/server/conversations/store");
let api: typeof import("../app/api/conversations/[id]/route");
let stream: typeof import("../lib/server/conversations/stream");
let translation: typeof import("../lib/server/conversations/translation");
let id: string;
const who = createHash("sha256").update("flow-owner").digest("hex");
beforeEach(async () => {
  vi.resetModules();
  jobs.enqueue.mockClear();
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("CONVERSATION_ALLOW_FILE_DEMO", "true");
  vi.stubEnv(
    "CONVERSATION_DATA_DIR",
    await mkdtemp(join(tmpdir(), "conversation-flow-")),
  );
  vi.stubEnv("SARVAM_API_KEY", "mock");
  vi.stubEnv("GEMINI_API_KEY", "mock");
  store = await import("../lib/server/conversations/store");
  api = await import("../app/api/conversations/[id]/route");
  stream = await import("../lib/server/conversations/stream");
  translation = await import("../lib/server/conversations/translation");
  const session = createSession(houselistingSurvey, "en-IN", "conversation");
  id = session.id;
  await store.save({
    id,
    owner: who,
    transcriptLocale: "en-IN",
    revision: 0,
    session,
    state: "ready",
    clips: [],
    createdAt: Date.now(),
    audit: [],
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function mutate(action: string, extra: object = {}) {
  const current = await store.load(id, who);
  const r = await api.POST(
    new Request(`http://localhost:3000/api/conversations/${id}`, {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({ action, revision: current.revision, ...extra }),
    }),
    { params: Promise.resolve({ id }) },
  );
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data as Conversation;
}
describe("conversation capture through review and export", () => {
  it("retains Hindi evidence, translates, extracts on Complete, accepts manual follow-ups, exports and reopens", async () => {
    const source = "मेरे परिवार में 4 लोग हैं।";
    let c = await stream.finalizeTranscript(id, who, source, "hi-IN");
    expect(jobs.enqueue).not.toHaveBeenCalled();
    expect(c.session.data.answers.hlo9.state).toBe("missing");
    const output = {
      language: "hi-IN",
      rosterComplete: false,
      household: {
        ...Object.fromEntries(
          houselistingSurvey.fields.map((f) => [f.id, null]),
        ),
        hlo9: 4,
      },
      groups: {},
      evidence: [
        {
          entityId: null,
          groupId: null,
          fieldId: "hlo9",
          quotes: [source],
          inferred: false,
          reason: null,
        },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) =>
        String(url).includes("/translate")
          ? Response.json({
              translated_text: "There are 4 people in my household.",
            })
          : Response.json({
              candidates: [
                { content: { parts: [{ text: JSON.stringify(output) }] } },
              ],
            }),
      ),
    );
    await translation.translateClip(id, who, c.clips[0].id);
    c = await store.load(id, who);
    expect(c.clips[0].transcript).toBe(source);
    expect(c.clips[0].translation?.text).toContain("4 people");
    await mutate("finish");
    expect(jobs.enqueue).toHaveBeenCalledTimes(1);
    expect(jobs.enqueue.mock.calls[0][1]).toBe("extract-interview");
    await stream.extractWholeInterview(id, who, [c.clips[0].id]);
    c = await store.load(id, who);
    expect(c.session.data.answers.hlo9.value).toBe(4);
    expect(c.session.locale).toBe("en-IN");
    expect(JSON.stringify(c.session.data.answers.hlo9)).toContain(source);
    await expect(mutate("complete", { reviewed: true })).rejects.toThrow(
      "Answer required",
    );
    for (const target of targets(c.session))
      if (answerFor(c.session, target)?.state === "missing")
        await mutate("answer", { target, state: "unknown" });
    c = await mutate("complete", { reviewed: true });
    expect(c.session.completed).toBe(true);
    expect(exportJSON(c.session)).toContain("survey-response-v1");
    expect(exportCSV(c.session)).toContain("session_id");
    await expect(
      mutate("answer", { target: { fieldId: "hlo9" }, value: "5" }),
    ).rejects.toThrow("Reopen");
    c = await mutate("reopen");
    expect(c.session.completed).toBe(false);
    expect(c.clips[0].translation?.text).toContain("4 people");
  });
  it("handles translation failure/retry without changing manual answers or evidence", async () => {
    let c = await stream.finalizeTranscript(
      id,
      who,
      "My building number is 0042.",
    );
    c = await mutate("answer", { target: { fieldId: "hlo1" }, value: "0042" });
    const sessionBefore = structuredClone(c.session);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("private", { status: 429 })),
    );
    await expect(
      translation.translateClip(id, who, c.clips[0].id),
    ).rejects.toMatchObject({ kind: "quota" });
    expect((await store.load(id, who)).clips[0].translation?.status).toBe(
      "failed",
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ translated_text: "My building number is 0042." }),
      ),
    );
    c = await mutate("retryTranslation");
    expect(c.clips[0].translation?.status).toBe("done");
    expect(c.session).toEqual(sessionBefore);
  });
  it("keeps all segments after pause/resume and recovered text uses the same translation path", async () => {
    await stream.finalizeTranscript(id, who, "First part.");
    await mutate("resume");
    const c = await stream.finalizeTranscript(
      id,
      who,
      "Recovered second part.",
    );
    expect(c.clips.map((s) => s.transcript)).toEqual([
      "First part.",
      "Recovered second part.",
    ]);
    expect(c.clips.every((s) => s.translation?.status === "pending")).toBe(
      true,
    );
  });
  it("discards a late translation after conversation deletion", async () => {
    const c = await stream.finalizeTranscript(id, who, "Fictional data.");
    let resolve!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((r) => {
            resolve = r;
          }),
      ),
    );
    const task = translation.translateClip(id, who, c.clips[0].id);
    await vi.waitFor(() => expect(resolve).toBeDefined());
    await store.transaction(() => store.remove(id));
    resolve(Response.json({ translated_text: "Translated fiction." }));
    await expect(task).rejects.toThrow();
    await expect(store.load(id, who)).rejects.toThrow();
  });
});
