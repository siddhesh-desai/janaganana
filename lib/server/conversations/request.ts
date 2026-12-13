export async function boundedBody(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Empty request");
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) {
        await reader.cancel();
        throw new Error("Request too large");
      }
      parts.push(value);
    }
    return Buffer.concat(parts.map((p) => Buffer.from(p)));
  } finally {
    reader.releaseLock();
  }
}
