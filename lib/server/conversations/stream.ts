import { applySafeDraft } from "../../conversation/apply-draft";
import { enqueue } from "./jobs";
import { randomUUID } from "node:crypto";
import { load, save, transaction } from "./store";
import { extractConversation } from "../providers/gemini";
import { verifyEvidence } from "../../conversation/evidence";
/** Persist immutable finalized text before any model call. */
export async function finalizeTranscript(
  id: string,
  owner: string,
  text: string,
  streamingToken?: string,
) {
  const clipId = randomUUID();
  const base = await transaction(async () => {
    const c = await load(id, owner);
    if (c.state !== "ready") throw new Error("Capture is closed");
    if (
      streamingToken &&
      (c.streamingToken !== streamingToken ||
        (c.streamingUntil ?? 0) <= Date.now())
    )
      throw new Error("Capture lease expired");
    if (c.clips.length >= 1000) throw new Error("Transcript limit reached");
    c.clips.push({
      id: clipId,
      hash: "stream",
      status: "done",
      transcript: text,
      proposals: [],
    });
    c.revision++;
    await save(c);
    return c;
  });
  return base;
}

export async function extractClip(id: string, owner: string, clipId: string) {
  const base = await load(id, owner);
  const clip = base.clips.find((x) => x.id === clipId);
  if (!clip || clip.status === "done" || clip.status === "excluded") return;
  const text = clip.transcript!;
  try {
    const segments =
      text
        .match(/[\s\S]{1,4000}/g)
        ?.map((text, i) => ({ id: clipId + "-" + i, text })) ?? [];
    const result = await extractConversation({
      apiKey: process.env.GEMINI_API_KEY!,
      model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
      survey: base.session.definition,
      segments,
    });
    await transaction(async () => {
      const c = await load(id, owner);
      const clip = c.clips.find((x) => x.id === clipId)!;
      if (clip.status === "excluded") return;
      clip.proposals = result.proposals
        .map((p) => ({
          ...p,
          evidence: p.evidence.map((e) => {
            const source = segments.find((s) => s.id === e.segmentId);
            if (!source) return e;
            const start = source.text.indexOf(e.quote);
            return start >= 0 && source.text.indexOf(e.quote, start + 1) < 0
              ? { ...e, start, end: start + e.quote.length }
              : e;
          }),
        }))
        .filter((p) => verifyEvidence(p, segments))
        .map((proposal) => ({ id: randomUUID(), proposal, status: "pending" }));
      clip.status = "done";
      applySafeDraft(c);
      c.revision++;
      await save(c);
    });
  } catch (error) {
    await transaction(async () => {
      const c = await load(id, owner);
      const clip = c.clips.find((x) => x.id === clipId)!;
      clip.status = "failed";
      clip.error =
        "Extraction failed (" +
        (error instanceof Error && "kind" in error
          ? String(error.kind)
          : "validation") +
        "). Transcript retained for manual entry.";
      c.revision++;
      await save(c);
    });
    if (process.env.DATABASE_URL) throw error;
  }
}

export async function extractWholeInterview(
  id: string,
  owner: string,
  clipIds: string[],
) {
  const { extractInterview } = await import("../providers/interview");
  const { populateInterview } =
    await import("../../conversation/populate-interview");
  const base = await transaction(async () => {
    const c = await load(id, owner);
    if (c.state !== "finalizing" || c.analysis?.status === "done") return null;
    c.analysis = {
      status: "processing",
      clipIds,
      warnings: [],
      assumptions: [],
    };
    await save(c);
    return c;
  });
  if (!base) return;
  try {
    const transcript = base.clips
      .filter((clip) => clipIds.includes(clip.id) && clip.status !== "excluded")
      .map((clip) => ({ id: clip.id, text: clip.transcript ?? "" }));
    const output = await extractInterview({
      survey: base.session.definition,
      transcript,
      context: base.session.data,
    });
    await transaction(async () => {
      const c = await load(id, owner);
      if (c.state !== "finalizing" || c.analysis?.status === "done") return;
      if (c.session.revision !== base.session.revision)
        throw new Error(
          "The draft changed during extraction. Retry against the latest answers.",
        );
      populateInterview(c, output, clipIds);
      c.revision++;
      await save(c);
    });
  } catch (error) {
    await transaction(async () => {
      const c = await load(id, owner);
      c.analysis = {
        status: "failed",
        clipIds,
        warnings: [],
        assumptions: [],
        error:
          error instanceof Error && "kind" in error
            ? String(error.kind)
            : "Could not build structured draft. Retry or complete manually.",
      };
      c.revision++;
      await save(c);
    });
    throw error;
  }
}
