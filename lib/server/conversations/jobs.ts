import { randomUUID } from "node:crypto";
import { query, dbTransaction } from "./db";
export async function enqueue(
  id: string,
  kind: string,
  key: string,
  payload: object,
) {
  await query(
    "INSERT INTO conversation_jobs(id,conversation_id,kind,unique_key,payload) VALUES($1,$2,$3,$4,$5) ON CONFLICT(unique_key) DO NOTHING",
    [randomUUID(), id, kind, key, JSON.stringify(payload)],
  );
}
export async function claim() {
  return dbTransaction(async () => {
    const token = randomUUID();
    const r = await query(
      `UPDATE conversation_jobs SET status='running',attempts=attempts+1,lease_token=$1,lease_until=now()+interval '3 minutes' WHERE id=(SELECT j.id FROM conversation_jobs j JOIN conversations c ON c.id=j.conversation_id WHERE c.deleted_at IS NULL AND c.expires_at>now() AND NOT EXISTS (SELECT 1 FROM conversation_jobs other WHERE other.conversation_id=j.conversation_id AND other.id<>j.id AND other.status='running' AND other.lease_until>now()) AND (SELECT count(*) FROM conversation_jobs WHERE status='running' AND lease_until>now())<2 AND ((j.status='ready' AND j.available_at<=now()) OR (j.status='running' AND j.lease_until<now())) ORDER BY CASE WHEN j.kind='translate' THEN 1 ELSE 0 END,available_at FOR UPDATE OF j SKIP LOCKED LIMIT 1) RETURNING *`,
      [token],
    );
    return r.rows[0];
  });
}
export async function settle(id: string, token: string, error?: string) {
  await query(
    `UPDATE conversation_jobs SET status=CASE WHEN $3::text IS NULL THEN 'done' WHEN attempts>=3 THEN 'failed' ELSE 'ready' END,error=$3,available_at=now()+interval '15 seconds',lease_until=NULL WHERE id=$1 AND lease_token=$2 AND status='running'`,
    [id, token, error ?? null],
  );
}
