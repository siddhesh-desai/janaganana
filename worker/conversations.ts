import { claim, settle } from "../lib/server/conversations/jobs";
import {
  extractWholeInterview,
  extractClip,
  finalizeTranscript,
} from "../lib/server/conversations/stream";
import { load } from "../lib/server/conversations/store";
import { query } from "../lib/server/conversations/db";
import { readAudio, deleteAudio } from "../lib/server/conversations/storage";
import { WebSocket } from "ws";
import { translateClip } from "../lib/server/conversations/translation";
async function recover(id: string, owner: string, epoch: string) {
  const rows = (
    await query(
      "SELECT object_key,sequence FROM conversation_audio WHERE conversation_id=$1 AND epoch=$2 ORDER BY sequence",
      [id, epoch],
    )
  ).rows;
  if (!rows.length || rows.some((r, i) => r.sequence !== i))
    throw new Error("Missing audio frames");
  const text = await new Promise<string>((resolve, reject) => {
    const ws = new WebSocket(
      "wss://api.sarvam.ai/speech-to-text-realtime/ws?language_code=auto&model=saaras%3Av4&stream_type=fast&encoding=linear16&sample_rate=16000",
      { headers: { "api-subscription-key": process.env.SARVAM_API_KEY! } },
    );
    let final = "";
    const timeout = setTimeout(
      () => {
        ws.close();
        reject(new Error("Recovery timeout"));
      },
      Math.min(3660000, rows.length * 500 + 60000),
    );
    ws.on("error", reject);
    ws.on("message", async (raw) => {
      const e = JSON.parse(raw.toString());
      if (e.event === "session.begin") {
        try {
          for (const row of rows) {
            await load(id, owner);
            const audio = await readAudio(row.object_key);
            ws.send(
              JSON.stringify({
                event: "audio_input",
                audio: audio.toString("base64"),
              }),
            );
            await new Promise((r) => setTimeout(r, audio.length / 32));
          }
          ws.send(JSON.stringify({ event: "end" }));
        } catch (e) {
          reject(e);
          ws.close();
        }
      }
      if (e.event === "transcript.final") final += (final ? "\n" : "") + e.text;
      if (e.event === "error") {
        reject(new Error("Speech recovery failed"));
        ws.close();
      }
      if (e.event === "session.end") {
        clearTimeout(timeout);
        ws.close();
        resolve(final);
      }
    });
    ws.on("close", () => clearTimeout(timeout));
  });
  if (text.trim()) await finalizeTranscript(id, owner, text);
}
async function sweep() {
  const expired = await query(
    "SELECT id FROM conversations WHERE deleted_at IS NOT NULL OR expires_at<=now()",
  );
  for (const row of expired.rows) {
    await query(
      "UPDATE conversations SET deleted_at=COALESCE(deleted_at,now()),snapshot=jsonb_build_object('id',id) WHERE id=$1",
      [row.id],
    );
    const audio = await query(
      "SELECT object_key FROM conversation_audio WHERE conversation_id=$1",
      [row.id],
    );
    for (const a of audio.rows) {
      await deleteAudio(a.object_key);
      await query("DELETE FROM conversation_audio WHERE object_key=$1", [
        a.object_key,
      ]);
    }
    await query("DELETE FROM conversation_jobs WHERE conversation_id=$1", [
      row.id,
    ]);
  }
}
async function main() {
  let lastSweep = 0;
  while (true) {
    if (Date.now() - lastSweep > 60000) {
      try {
        await sweep();
      } catch {
        console.error(
          "Retention cleanup will retry; check storage availability",
        );
      }
      lastSweep = Date.now();
    }
    const job = await claim();
    if (!job) {
      await new Promise((r) => setTimeout(r, 1000));
      continue;
    }
    const heartbeat = setInterval(() => {
      void query(
        "UPDATE conversation_jobs SET lease_until=now()+interval '3 minutes' WHERE id=$1 AND lease_token=$2 AND status='running'",
        [job.id, job.lease_token],
      ).catch(() => {});
    }, 30000);
    try {
      if (job.kind === "translate")
        await translateClip(
          job.conversation_id,
          job.payload.owner,
          job.payload.clipId,
        );
      else if (job.kind === "extract-interview")
        await extractWholeInterview(
          job.conversation_id,
          job.payload.owner,
          job.payload.clipIds,
        );
      else if (job.kind === "extract")
        await extractClip(
          job.conversation_id,
          job.payload.owner,
          job.payload.clipId,
        );
      else if (job.kind === "recover") {
        if (job.attempts > 1)
          throw new Error(
            "Recovery submission uncertain; do not automatically rebill",
          );
        await recover(
          job.conversation_id,
          job.payload.owner,
          job.payload.epoch,
        );
      }
      await settle(job.id, job.lease_token);
    } catch {
      await settle(
        job.id,
        job.lease_token,
        job.kind === "recover"
          ? "Recovery requires operator review"
          : "Processing failed",
      );
    } finally {
      clearInterval(heartbeat);
    }
  }
}
void main().catch(() => {
  console.error(
    "Conversation worker stopped; check database/storage configuration",
  );
  process.exitCode = 1;
});
