import type { Clip, Conversation, TranscriptLocale } from "./state";

export function majorityLocale(
  clips: Clip[],
  previous: TranscriptLocale = "en-IN",
): TranscriptLocale {
  let hindi = 0,
    english = 0;
  for (const clip of transcriptClips(clips)) {
    for (const word of clip.transcript!.match(/\p{L}[\p{L}\p{M}]*/gu) ?? []) {
      if (/[\u0900-\u097F]/u.test(word)) hindi++;
      else if (/[a-z]/iu.test(word)) english++;
    }
  }
  return hindi === english ? previous : hindi > english ? "hi-IN" : "en-IN";
}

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
