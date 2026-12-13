import type { Clip, Conversation, TranscriptLocale } from "./state";

export function transcriptLocale(c: Conversation): TranscriptLocale {
  return (
    c.transcriptLocale ?? (c.session.locale === "hi-IN" ? "hi-IN" : "en-IN")
  );
}

// Segment identity preserves repeated sentences and reconciles WebSocket/poll updates.
export function transcriptClips(saved: Clip[], incoming: Clip[] = []): Clip[] {
  const byId = new Map(saved.map((clip) => [clip.id, clip]));
  for (const clip of incoming) if (!byId.has(clip.id)) byId.set(clip.id, clip);
  return [...byId.values()].filter(
    (clip) =>
      clip.hash !== "structured-draft" &&
      clip.status !== "excluded" &&
      !!clip.transcript?.trim(),
  );
}
