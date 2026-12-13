import { mkdir, readFile, writeFile, rename, rm } from "node:fs/promises";
import { resolve } from "node:path";
import type { Conversation } from "../../conversation/state";
const root = resolve(
  /* turbopackIgnore: true */ process.env.CONVERSATION_DATA_DIR ??
    ".conversation-data",
);
const shared = globalThis as typeof globalThis & {
  conversationChain?: Promise<unknown>;
};
export function transaction<T>(fn: () => Promise<T>): Promise<T> {
  const next = (shared.conversationChain ?? Promise.resolve()).then(fn, fn);
  shared.conversationChain = next.catch(() => {});
  return next;
}
export async function save(c: Conversation) {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const path = resolve(root, c.id + ".json");
  await writeFile(path + ".tmp", JSON.stringify(c), { mode: 0o600 });
  await rename(path + ".tmp", path);
}
export async function load(id: string, owner: string) {
  if (!/^[\da-f-]{36}$/.test(id)) throw new Error("Not found");
  const c = JSON.parse(
    await readFile(resolve(root, id + ".json"), "utf8"),
  ) as Conversation;
  if (c.owner !== owner) throw new Error("Not found");
  if (Date.now() - c.createdAt > 86400000) {
    await remove(id);
    throw new Error("Expired");
  }
  return c;
}
export async function remove(id: string) {
  await rm(resolve(root, id + ".json"), { force: true });
}
