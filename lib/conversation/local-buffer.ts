export type Frame = {
  key: string;
  id: string;
  epoch: string;
  sequence: number;
  audio: ArrayBuffer;
  createdAt: number;
};
async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open("janaganana-audio", 1);
    r.onupgradeneeded = () =>
      r.result.createObjectStore("frames", { keyPath: "key" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function run<T>(fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("frames", "readwrite"),
        r = fn(tx.objectStore("frames"));
      tx.oncomplete = () => resolve(r.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export const audioBuffer = {
  put: (v: Frame) => run((s) => s.put(v)),
  remove: (key: string) => run((s) => s.delete(key)),
  all: () => run((s) => s.getAll()) as Promise<Frame[]>,
};
