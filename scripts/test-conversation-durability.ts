import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool, query } from "../lib/server/conversations/db";
import {
  load,
  save,
  remove,
  transaction,
} from "../lib/server/conversations/store";
import {
  putAudio,
  readAudio,
  deleteAudio,
} from "../lib/server/conversations/storage";
import { enqueue, claim, settle } from "../lib/server/conversations/jobs";
import { createSession } from "../lib/engine/session";
import { houselistingSurvey } from "../lib/survey/census";
async function main() {
  const session = createSession(houselistingSurvey, "en-IN", "conversation"),
    id = session.id,
    epoch = randomUUID();
  const c = {
    id,
    owner: "test-owner",
    revision: 0,
    session,
    state: "ready" as const,
    clips: [],
    createdAt: Date.now(),
    audit: [],
  };
  await transaction(() => save(c));
  assert.equal((await load(id, "test-owner")).id, id);
  await assert.rejects(load(id, "other-owner"));
  const pcm = Buffer.alloc(3200, 1);
  await transaction(() => putAudio(id, epoch, 0, pcm));
  await transaction(() => putAudio(id, epoch, 0, pcm));
  await assert.rejects(
    transaction(() => putAudio(id, epoch, 0, Buffer.alloc(3200, 2))),
  );
  const audio = await query(
    "SELECT object_key FROM conversation_audio WHERE conversation_id=$1",
    [id],
  );
  assert.equal(audio.rowCount, 1);
  assert.deepEqual(await readAudio(audio.rows[0].object_key), pcm);
  await enqueue(id, "test", id + "-job", {});
  await enqueue(id, "test", id + "-job", {});
  const job = await claim();
  assert.equal(job.conversation_id, id);
  assert.equal(await claim(), undefined);
  await query(
    "UPDATE conversation_jobs SET lease_until=now()-interval '1 second' WHERE id=$1",
    [job.id],
  );
  const reclaimed = await claim();
  assert.equal(reclaimed.id, job.id);
  assert.notEqual(reclaimed.lease_token, job.lease_token);
  await settle(job.id, job.lease_token);
  assert.equal(
    (await query("SELECT status FROM conversation_jobs WHERE id=$1", [job.id]))
      .rows[0].status,
    "running",
  );
  await settle(reclaimed.id, reclaimed.lease_token);
  await transaction(() => remove(id));
  await assert.rejects(load(id, "test-owner"));
  await assert.rejects(transaction(() => save(c)));
  await deleteAudio(audio.rows[0].object_key);
  await query("DELETE FROM conversation_audio WHERE conversation_id=$1", [id]);
  await query("DELETE FROM conversation_jobs WHERE conversation_id=$1", [id]);
  await query("DELETE FROM conversations WHERE id=$1", [id]);
  console.log(
    "Postgres persistence, private S3 objects, duplicate/hash protection, lease recovery, stale-worker fencing, ownership and tombstones: passed",
  );
  await pool().end();
}
void main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
  void pool().end();
});
