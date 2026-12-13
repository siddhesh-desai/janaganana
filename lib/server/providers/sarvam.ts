import { z } from "zod";

const responseSchema = z.object({
  transcript: z.string(),
  language_code: z.string().nullable().optional(),
  request_id: z.string().nullable().optional(),
});

export class SarvamError extends Error {
  constructor(
    public readonly kind:
      | "configuration"
      | "authentication"
      | "quota"
      | "provider"
      | "network"
      | "invalid_response",
    public readonly status?: number,
  ) {
    super(`Sarvam transcription failed (${kind})`);
    this.name = "SarvamError";
  }
}

/** Server-side REST adapter. Callers must validate decoded duration (maximum 30s). */
export async function transcribeSarvam(input: {
  audio: Blob;
  filename: string;
  apiKey: string;
  mode?: "transcribe" | "codemix";
  fetcher?: typeof fetch;
  signal?: AbortSignal;
}) {
  if (!input.apiKey.trim()) throw new SarvamError("configuration");
  const body = new FormData();
  body.append("file", input.audio, input.filename);
  body.append("model", "saaras:v4");
  body.append("mode", input.mode ?? "transcribe");
  let response: Response;
  try {
    response = await (input.fetcher ?? fetch)(
      "https://api.sarvam.ai/speech-to-text",
      {
        method: "POST",
        headers: { "api-subscription-key": input.apiKey },
        body,
        signal: input.signal
          ? AbortSignal.any([input.signal, AbortSignal.timeout(60000)])
          : AbortSignal.timeout(60000),
      },
    );
  } catch {
    throw new SarvamError("network");
  }
  if (!response.ok) {
    throw new SarvamError(
      response.status === 401 || response.status === 403
        ? "authentication"
        : response.status === 429 || response.status === 402
          ? "quota"
          : "provider",
      response.status,
    );
  }
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new SarvamError("invalid_response");
  }
  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) throw new SarvamError("invalid_response");
  return parsed.data;
}
