import { enqueue } from "@/lib/server/conversations/jobs";
import { query } from "@/lib/server/conversations/db";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  load,
  save,
  transaction,
  remove,
} from "@/lib/server/conversations/store";
import { enabled, originOK, owner } from "@/lib/server/conversations/auth";
import {
  queueTranslations,
  translateClip,
} from "@/lib/server/conversations/translation";
import { transcriptClips } from "@/lib/conversation/transcript";

import {
  addRecord,
  removeRecord,
  answerFor,
  applyTurn,
  complete,
  fieldFor,
  prepareRepeatRecords,
  reopen,
} from "@/lib/engine/session";
import { parseFieldInput } from "@/lib/survey/input";
import type { Conversation } from "@/lib/conversation/state";
export const runtime = "nodejs";
export const maxDuration = 180;
type Context = { params: Promise<{ id: string }> };
const publicState = (c: Conversation) => ({ ...c, owner: undefined });
export async function GET(_: Request, ctx: Context) {
  try {
    const c = await load((await ctx.params).id, await owner());
    const jobs = process.env.DATABASE_URL
      ? (
          await query(
            "SELECT id,kind,status,attempts,error FROM conversation_jobs WHERE conversation_id=$1",
            [c.id],
          )
        ).rows
      : [];
    return Response.json(
      { ...publicState(c), jobs },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Not found or expired" }, { status: 404 });
  }
}
export async function DELETE(r: Request, ctx: Context) {
  if (!originOK(r)) return new Response(null, { status: 403 });
  try {
    const id = (await ctx.params).id;
    await transaction(async () => {
      await load(id, await owner());
      await remove(id);
    });
    return Response.json({ deleted: true });
  } catch {
    return new Response(null, { status: 404 });
  }
}
export async function POST(r: Request, ctx: Context) {
  if (!enabled() || !originOK(r)) return new Response(null, { status: 403 });
  const id = (await ctx.params).id;
  const who = await owner();
  try {
    const body = z
      .object({
        action: z.enum([
          "answer",
          "addMember",
          "removeMember",
          "manualDraft",
          "accept",
          "reject",
          "exclude",
          "finish",
          "resume",
          "complete",
          "reopen",
          "retryJobs",
          "excludeRecovery",
          "retryTranslation",
        ]),
        revision: z.number().int(),
        target: z
          .object({
            fieldId: z.string(),
            groupId: z.string().optional(),
            recordId: z.string().optional(),
          })
          .optional(),
        value: z.string().max(200).optional(),
        state: z.enum(["captured", "unknown", "refused"]).optional(),
        proposalId: z.string().optional(),
        clipId: z.string().optional(),
        reviewed: z.boolean().optional(),
        groupId: z.string().optional(),
        recordId: z.string().optional(),
        manifest: z
          .record(z.string().uuid(), z.number().int().min(-1).max(36000))
          .optional(),
      })
      .parse(await r.json());
    const c = await transaction(async () => {
      const c = await load(id, who);
      if (body.action === "retryTranslation") {
        await queueTranslations(c, true);
        await save(c);
        return c;
      }
      if (c.revision !== body.revision)
        throw new Error("Record changed. Reload and try again.");
      if (
        ["queued", "processing"].includes(c.analysis?.status ?? "") &&
        !["retryJobs", "manualDraft"].includes(body.action)
      )
        throw new Error("Wait for the completed conversation to be processed");
      if (c.state === "completed" && body.action !== "reopen")
        throw new Error("Reopen before editing");
      if ((c.streamingUntil ?? 0) > Date.now())
        throw new Error("Stop streaming and wait for final processing");
      if (body.action === "excludeRecovery" && process.env.DATABASE_URL) {
        await query(
          "UPDATE conversation_audio_epochs e SET state='excluded' WHERE conversation_id=$1 AND (state='open' OR EXISTS(SELECT 1 FROM conversation_jobs j WHERE j.conversation_id=e.conversation_id AND j.kind='recover' AND j.status='failed' AND j.payload->>'epoch'=e.epoch::text))",
          [id],
        );
        await query(
          "UPDATE conversation_jobs SET status='cancelled' WHERE conversation_id=$1 AND kind='recover' AND status='failed'",
          [id],
        );
      }
      if (body.action === "retryJobs" && process.env.DATABASE_URL)
        await query(
          "UPDATE conversation_jobs SET status='ready',attempts=0,available_at=now() WHERE conversation_id=$1 AND kind IN ('extract','extract-interview') AND status='failed'",
          [id],
        );
      if (body.action === "manualDraft") {
        c.analysis = {
          status: "done",
          clipIds: c.clips.map((clip) => clip.id),
          warnings: ["Automatic extraction excluded; complete manually"],
          assumptions: [],
        };
        if (process.env.DATABASE_URL)
          await query(
            "UPDATE conversation_jobs SET status='cancelled' WHERE conversation_id=$1 AND kind='extract-interview' AND status<>'done'",
            [id],
          );
        c.state = "finalizing";
      }
      if (body.action === "finish") {
        if (process.env.DATABASE_URL) {
          const pending = await query(
            "SELECT id FROM conversation_jobs WHERE conversation_id=$1 AND kind='recover' AND status IN ('running','ready')",
            [id],
          );
          if (pending.rowCount)
            throw new Error(
              "Wait for audio recovery to finish before building the draft",
            );
        }
        if (process.env.DATABASE_URL) {
          const gaps = await query(
            "SELECT e.epoch FROM conversation_audio_epochs e LEFT JOIN conversation_audio a ON a.conversation_id=e.conversation_id AND a.epoch=e.epoch WHERE e.conversation_id=$1 AND e.state<>'excluded' GROUP BY e.epoch,e.state,e.expected_last HAVING e.state='open' OR count(a.sequence)<>e.expected_last+1 OR max(a.sequence)<>e.expected_last",
            [id],
          );
          if (gaps.rowCount)
            throw new Error(
              "Unfinished audio epoch; recover or explicitly exclude it before finishing",
            );
        }
        if (process.env.DATABASE_URL) {
          for (const [epoch, last] of Object.entries(body.manifest ?? {})) {
            const r = await query(
              "SELECT count(*)::int AS count,max(sequence) AS max FROM conversation_audio WHERE conversation_id=$1 AND epoch=$2",
              [id, epoch],
            );
            if (
              r.rows[0].count !== last + 1 ||
              (last >= 0 && r.rows[0].max !== last)
            )
              throw new Error(
                "Missing durable audio uploads; recover queued audio first",
              );
          }
        }
        if (c.clips.some((x) => x.status === "processing"))
          throw new Error("Wait for processing");
        c.state = "finalizing";
        const clipIds = c.clips
          .filter(
            (clip) =>
              clip.status !== "excluded" &&
              clip.hash !== "structured-draft" &&
              !!clip.transcript?.trim(),
          )
          .map((clip) => clip.id);
        if (
          clipIds.length &&
          JSON.stringify(clipIds) !== JSON.stringify(c.analysis?.clipIds ?? [])
        ) {
          c.analysis = {
            status: "queued",
            clipIds,
            warnings: [],
            assumptions: [],
          };
          await enqueue(
            id,
            "extract-interview",
            `${id}/finish/${createHash("sha256").update(clipIds.join("/")).digest("hex")}`,
            { owner: who, clipIds },
          );
        }
      }
      if (body.action === "resume") c.state = "ready";
      if (body.action === "addMember" && body.groupId)
        c.session = addRecord(c.session, body.groupId);
      if (body.action === "removeMember" && body.groupId && body.recordId)
        c.session = removeRecord(c.session, body.groupId, body.recordId);
      if (body.action === "reopen") {
        c.session = reopen(c.session);
        c.state = "finalizing";
      }
      if (body.action === "exclude") {
        const clip = c.clips.find((x) => x.id === body.clipId);
        if (!clip || !["failed", "processing"].includes(clip.status))
          throw new Error("Only failed clips can be excluded");
        clip.status = "excluded";
        if (process.env.DATABASE_URL)
          await query(
            "UPDATE conversation_jobs SET status='cancelled' WHERE conversation_id=$1 AND payload->>'clipId'=$2",
            [id, clip.id],
          );
      }
      if (body.action === "reject" || body.action === "accept") {
        const item = c.clips
          .flatMap((x) => x.proposals)
          .find((x) => x.id === body.proposalId);
        if (!item || item.status !== "pending")
          throw new Error("Proposal unavailable");
        if (body.action === "reject") item.status = "rejected";
        else {
          const p = item.proposal;
          const target =
            body.target ??
            (p.target.kind === "household"
              ? { fieldId: p.fieldId }
              : undefined);
          if (
            !target ||
            target.fieldId !== p.fieldId ||
            (p.target.kind !== "household" &&
              target.groupId !== p.target.groupId)
          )
            throw new Error("Select a member");
          const quote = p.evidence.map((e) => e.quote).join("\n");
          if (quote.length > 4000) throw new Error("Evidence too long");
          const result = applyTurn(c.session, {
            id: randomUUID(),
            revision: c.session.revision,
            source: "sarvam",
            transcript: quote,
            patches: [
              {
                target,
                value: p.value,
                state: p.state,
                correction: true,
                quote,
                inferenceReason: item.inferenceReason,
              },
            ],
          });
          if (result.errors.length || result.conflicts.length)
            throw new Error(result.errors.join(" ") || "Conflict");
          c.session = prepareRepeatRecords(result.session);
          item.status = "accepted";
        }
      }
      if (body.action === "answer") {
        if (!body.target) throw new Error("Choose field");
        const field = fieldFor(c.session, body.target);
        if (!field) throw new Error("Unknown field");
        const raw = body.value ?? "";
        const state = body.state ?? "captured";
        const value = state === "captured" ? parseFieldInput(field, raw) : null;
        const quote = raw || state;
        const result = applyTurn(c.session, {
          id: randomUUID(),
          revision: c.session.revision,
          source: "manual",
          transcript: quote,
          patches: [
            {
              target: body.target,
              value: state === "captured" ? (value ?? raw) : null,
              state,
              correction: true,
              quote,
            },
          ],
        });
        if (result.errors.length) throw new Error(result.errors.join(" "));
        c.session = prepareRepeatRecords(result.session);
      }
      if (body.action === "complete") {
        if (process.env.DATABASE_URL) {
          const jobs = await query(
            "SELECT id FROM conversation_jobs WHERE conversation_id=$1 AND kind<>'translate' AND status IN ('ready','running','failed')",
            [id],
          );
          if (jobs.rowCount)
            throw new Error("Processing jobs require attention");
        }
        if (
          c.state !== "finalizing" ||
          !body.reviewed ||
          (c.analysis && c.analysis.status !== "done") ||
          c.clips.some((x) => !["done", "excluded"].includes(x.status)) ||
          c.clips.some((x) => x.proposals.some((p) => p.status === "pending"))
        )
          throw new Error("Finish processing and review every proposal first");
        const session = complete(c.session);
        if (!session.completed)
          throw new Error("Answer required questions first");
        c.session = session;
        c.state = "completed";
      }
      c.revision++;
      c.audit.push({ at: Date.now(), action: body.action });
      await save(c);
      return c;
    });
    if (body.action === "retryTranslation" && !process.env.DATABASE_URL) {
      for (const clip of transcriptClips(c.clips))
        await translateClip(id, who, clip.id);
      return Response.json(publicState(await load(id, who)));
    }
    return Response.json(publicState(c));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Request failed" },
      { status: 400 },
    );
  }
}
