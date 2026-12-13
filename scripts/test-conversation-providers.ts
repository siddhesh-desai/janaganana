import assert from "node:assert/strict";
// Opt-in live provider check: fictional data, isolated file snapshots, no database writes.
import { resolve } from "node:path";
import {
  createSession,
  targets,
  answerFor,
  applyTurn,
  complete,
  reopen,
} from "../lib/engine/session";
import { houselistingSurvey } from "../lib/survey/census";
import { exportJSON, exportCSV } from "../lib/engine/export";
import type { Conversation } from "../lib/conversation/state";
async function main() {
  process.env.DATABASE_URL = "";
  process.env.CONVERSATION_DATA_DIR = resolve(
    "tmp",
    `live-conversation-${Date.now()}`,
  );
  const store = await import("../lib/server/conversations/store");
  const stream = await import("../lib/server/conversations/stream");
  const translation = await import("../lib/server/conversations/translation");
  const { translateTranscript } =
    await import("../lib/server/providers/translation");
  const session = createSession(houselistingSurvey, "en-IN", "conversation");
  let c: Conversation = {
    id: session.id,
    owner: "fictional-live-test",
    transcriptLocale: "en-IN",
    revision: 0,
    session,
    state: "ready",
    clips: [],
    createdAt: Date.now(),
    audit: [],
  };
  await store.save(c);
  c = await stream.finalizeTranscript(
    c.id,
    c.owner,
    "मेरे परिवार में कुल 4 लोग हैं। परिवार की मुखिया मीरा शर्मा हैं।",
    "hi-IN",
  );
  assert.equal(c.session.data.answers.hlo9.state, "missing");
  await translation.translateClip(c.id, c.owner, c.clips[0].id);
  c = await store.load(c.id, c.owner);
  assert.equal(c.clips[0].translation?.status, "done");
  assert.match(c.clips[0].translation!.text!, /4|four/i);
  console.log("Live source persistence and English translation: passed");
  const clipIds = c.clips.map((s) => s.id);
  c.state = "finalizing";
  c.analysis = { status: "queued", clipIds, warnings: [], assumptions: [] };
  await store.save(c);
  await stream.extractWholeInterview(c.id, c.owner, clipIds);
  c = await store.load(c.id, c.owner);
  assert.equal(c.analysis?.status, "done");
  assert.equal(c.session.locale, "en-IN");
  assert.equal(c.session.data.answers.hlo9.value, 4);
  assert.match(c.session.data.answers.hlo9.evidence!.quote, /4/);
  console.log(
    "Live Gemini extraction with original Hindi evidence and English selection: passed",
  );
  for (const target of targets(c.session)) {
    if (answerFor(c.session, target)?.state !== "missing") continue;
    const result = applyTurn(c.session, {
      id: crypto.randomUUID(),
      revision: c.session.revision,
      source: "manual",
      transcript: "Unknown in fictional test",
      patches: [
        {
          target,
          value: null,
          state: "unknown",
          correction: true,
          quote: "Unknown in fictional test",
        },
      ],
    });
    assert.equal(result.errors.length, 0);
    c.session = result.session;
  }
  c.session = complete(c.session);
  assert.equal(c.session.completed, true);
  assert.match(exportJSON(c.session), /survey-response-v1/);
  assert.match(exportCSV(c.session), /session_id/);
  c.session = reopen(c.session);
  assert.equal(c.session.completed, false);
  await store.save(c);
  console.log(
    "Manual follow-ups, completion, JSON/CSV exports, persistence and reopening: passed",
  );
  for (const [text, locale] of [
    ["There are 4 people in my household.", "hi-IN"],
    ["हम 4 लोग हैं। We do not own a car.", "en-IN"],
  ] as const) {
    const translated = await translateTranscript({
      text,
      locale,
      apiKey: process.env.SARVAM_API_KEY!,
    });
    assert.match(translated, /4|चार|four/i);
    if (locale === "hi-IN") assert.match(translated, /[\u0900-\u097F]/u);
    else assert.match(translated, /not|no |don't|don’t/i);
    console.log(
      `Live ${locale} translation preserves number meaning${locale === "en-IN" ? " and negation" : " and Hindi script"}: passed`,
    );
  }
}
void main().catch((e) => {
  console.error("Live conversation check failed: " + (e.kind ?? e.message));
  process.exitCode = 1;
});
