import { Pool, type PoolClient } from "pg";
import { AsyncLocalStorage } from "node:async_hooks";
const globalDB = globalThis as typeof globalThis & {
  conversationPool?: Pool;
  conversationTx?: AsyncLocalStorage<PoolClient>;
};
export const tx = (globalDB.conversationTx ??=
  new AsyncLocalStorage<PoolClient>());
export function pool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  return (globalDB.conversationPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 8,
    connectionTimeoutMillis: 5000,
  }));
}
export function query(sql: string, values: unknown[] = []) {
  return (tx.getStore() ?? pool()).query(sql, values);
}
export async function dbTransaction<T>(fn: () => Promise<T>): Promise<T> {
  if (tx.getStore()) return fn();
  const client = await pool().connect();
  try {
    await client.query("BEGIN"); // Consistent ordering across HTTP and worker processes.
    await client.query("SELECT pg_advisory_xact_lock(710024)");
    const result = await tx.run(client, fn);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
