import type { Conversation } from "../../conversation/state";
import { query, dbTransaction } from "./db";
import * as files from "./file-store";
const postgres = () => !!process.env.DATABASE_URL;
export const transaction = <T>(fn: () => Promise<T>) =>
  postgres() ? dbTransaction(fn) : files.transaction(fn);
export async function save(c: Conversation) {
  if (!postgres()) return files.save(c);
  const r = await query(
    `INSERT INTO conversations(id,owner,snapshot) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET snapshot=EXCLUDED.snapshot WHERE conversations.deleted_at IS NULL AND conversations.expires_at>now() RETURNING id`,
    [c.id, c.owner, JSON.stringify(c)],
  );
  if (!r.rowCount) throw new Error("Conversation deleted or expired");
}
export async function load(id: string, owner: string): Promise<Conversation> {
  if (!postgres()) return files.load(id, owner);
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("Not found");
  const r = await query(
    "SELECT snapshot FROM conversations WHERE id=$1 AND owner=$2 AND deleted_at IS NULL AND expires_at>now()",
    [id, owner],
  );
  if (!r.rowCount) throw new Error("Not found or expired");
  return r.rows[0].snapshot;
}
export async function remove(id: string) {
  if (!postgres()) return files.remove(id);
  await query(
    "UPDATE conversations SET deleted_at=now(),snapshot=jsonb_build_object('id',id) WHERE id=$1",
    [id],
  );
  await query(
    "UPDATE conversation_jobs SET status='cancelled' WHERE conversation_id=$1",
    [id],
  );
}
