import { boundedBody } from "@/lib/server/conversations/request";
import { z } from "zod";
import { owner, originOK } from "@/lib/server/conversations/auth";
import { load, transaction } from "@/lib/server/conversations/store";
import { putAudio } from "@/lib/server/conversations/storage";
import { enqueue } from "@/lib/server/conversations/jobs";
import { query } from "@/lib/server/conversations/db";
export async function POST(
  r: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    if (!originOK(r) || !process.env.DATABASE_URL)
      throw new Error("Unavailable");
    const id = (await ctx.params).id,
      who = await owner(),
      url = new URL(r.url),
      epoch = z.string().uuid().parse(url.searchParams.get("epoch"));
    await load(id, who);
    if (url.searchParams.get("recover") === "true") {
      await transaction(async () => {
        const c = await load(id, who);
        if (c.state !== "ready" || (c.streamingUntil ?? 0) > Date.now())
          throw new Error("Stop capture before recovering");
        const last = z.coerce
          .number()
          .int()
          .min(-1)
          .max(36000)
          .parse(url.searchParams.get("lastSequence"));
        await query(
          "INSERT INTO conversation_audio_epochs(conversation_id,epoch,expected_last,state) VALUES($1,$2,$3,'sealed') ON CONFLICT(conversation_id,epoch) DO UPDATE SET expected_last=EXCLUDED.expected_last,state='sealed'",
          [id, epoch, last],
        );
        await enqueue(id, "recover", `${id}/${epoch}/recover`, {
          owner: who,
          epoch,
        });
      });
      return Response.json({ queued: true });
    }
    const seq = z.coerce
      .number()
      .int()
      .min(0)
      .max(36000)
      .parse(url.searchParams.get("sequence"));
    if (Number(r.headers.get("content-length")) > 16000)
      throw new Error("Frame too large");
    const bytes = await boundedBody(r, 16000);
    if (!bytes.length || bytes.length > 16000 || bytes.length % 2)
      throw new Error("Invalid frame");
    await transaction(async () => {
      const c = await load(id, who);
      if (c.state !== "ready") throw new Error("Capture closed");
      await putAudio(id, epoch, seq, bytes);
    });
    return Response.json({ accepted: true });
  } catch {
    return Response.json(
      { error: "Audio recovery request failed" },
      { status: 400 },
    );
  }
}
export async function GET(
  _: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const id = (await ctx.params).id;
    await load(id, await owner());
    const result = await query(
      "SELECT epoch,count(*)::int AS frames,max(sequence) AS last_sequence FROM conversation_audio WHERE conversation_id=$1 GROUP BY epoch",
      [id],
    );
    return Response.json(result.rows);
  } catch {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
}
