import { z } from "zod";
import type { TranscriptLocale } from "../../conversation/state";
import { SarvamError } from "./sarvam";

const responseSchema = z.object({
  translated_text: z.string().trim().min(1).max(12000),
});

export function translationChunks(text: string): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > 1000) {
    const window = rest.slice(0, 1000);
    const boundaries = [...window.matchAll(/[.!?।\n]\s+/gu)];
    let end = boundaries.at(-1)?.index;
    end = end === undefined ? window.lastIndexOf(" ") : end + 1;
    if (end < 500) end = 1000;
    if (/[\uD800-\uDBFF]/u.test(rest[end - 1])) end--;
    chunks.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export async function translateTranscript(input: {
  text: string;
  locale: TranscriptLocale;
  apiKey: string;
  fetcher?: typeof fetch;
}) {
  if (!input.apiKey.trim()) throw new SarvamError("configuration");
  if (
    !input.text.trim() ||
    input.text.length > 200000 ||
    !["en-IN", "hi-IN"].includes(input.locale)
  )
    throw new SarvamError("configuration");
  const parts: string[] = [];
  for (const chunk of translationChunks(input.text)) {
    let response: Response;
    try {
      response = await (input.fetcher ?? fetch)(
        "https://api.sarvam.ai/translate",
        {
          method: "POST",
          headers: {
            "api-subscription-key": input.apiKey,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            input: chunk,
            source_language_code: "auto",
            target_language_code: input.locale,
            model: "mayura:v1",
            mode: "formal",
            numerals_format: "international",
            output_script: "fully-native",
          }),
          signal: AbortSignal.timeout(15000),
        },
      );
    } catch {
      throw new SarvamError("network");
    }
    if (!response.ok)
      throw new SarvamError(
        response.status === 401 || response.status === 403
          ? "authentication"
          : response.status === 429 || response.status === 402
            ? "quota"
            : "provider",
        response.status,
      );
    let parsed;
    try {
      parsed = responseSchema.safeParse(await response.json());
    } catch {
      throw new SarvamError("invalid_response");
    }
    if (!parsed.success) throw new SarvamError("invalid_response");
    parts.push(parsed.data.translated_text);
  }
  return parts.join(" ");
}
