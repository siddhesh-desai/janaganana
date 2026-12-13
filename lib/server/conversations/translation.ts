import type { Clip, Conversation } from "../../conversation/state";
import {
  transcriptClips,
  transcriptLocale,
  majorityLocale,
} from "../../conversation/transcript";
import { translateTranscript } from "../providers/translation";
import { enqueue } from "./jobs";
import { query } from "./db";
import { load, save, transaction } from "./store";

export async function queueTranslations(c: Conversation, retry = false) {
  const locale =
    c.languageMode === "auto"
      ? majorityLocale(c.clips, transcriptLocale(c))
      : transcriptLocale(c);
  c.transcriptLocale = locale;
  if (c.languageMode === "auto") c.session.locale = locale;
  for (const clip of transcriptClips(c.clips)) {
    if (
      clip.translation?.locale === locale &&
      clip.translation.status === "done"
    )
      continue;
    if (!retry && clip.translation?.locale === locale) continue;
    const key = `${c.id}/translate/${clip.id}/${locale}/mayura-v1`;
    clip.translation = { locale, status: "pending" };
    if (process.env.DATABASE_URL) {
      await enqueue(c.id, "translate", key, {
        owner: c.owner,
        clipId: clip.id,
      });
      await query(
        "UPDATE conversation_jobs SET status='ready',attempts=0,available_at=now() WHERE unique_key=$1 AND status IN ('failed','done')",
        [key],
      );
    }
  }
}

export async function translateClip(id: string, owner: string, clipId: string) {
  const c = await load(id, owner),
    locale = transcriptLocale(c);
  const clip = transcriptClips(c.clips).find((s) => s.id === clipId);
  if (
    !clip ||
    (clip.translation?.locale === locale && clip.translation.status === "done")
  )
    return;
  const source = clip.transcript!;
  const update = async (translation: Clip["translation"]) =>
    transaction(async () => {
      const latest = await load(id, owner);
      const current = transcriptClips(latest.clips).find(
        (s) => s.id === clipId,
      );
      if (
        !current ||
        current.transcript !== source ||
        transcriptLocale(latest) !== locale
      )
        return;
      current.translation = translation;
      // Presentation-only updates do not invalidate manual form edits or extraction.
      await save(latest);
    });
  try {
    const text = await translateTranscript({
      text: source,
      locale,
      apiKey: process.env.SARVAM_API_KEY ?? "",
    });
    await update({ locale, status: "done", text });
  } catch (error) {
    await update({ locale, status: "failed" });
    throw error;
  }
}
