import { describe, expect, it, vi } from "vitest";
import { SarvamError, transcribeSarvam } from "../lib/server/providers/sarvam";

const input = {
  apiKey: "test-secret",
  filename: "fiction.wav",
  audio: new Blob(["audio"], { type: "audio/wav" }),
};
describe("Sarvam REST adapter", () => {
  it("sends a multipart clip and preserves the original transcript", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ transcript: "नमस्ते world", language_code: "hi-IN" }),
    );
    const result = await transcribeSarvam({ ...input, fetcher });
    expect(result.transcript).toBe("नमस्ते world");
    const [url, request] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.sarvam.ai/speech-to-text");
    expect(
      (request.headers as Record<string, string>)["api-subscription-key"],
    ).toBe("test-secret");
    expect((request.body as FormData).get("model")).toBe("saaras:v4");
    expect((request.body as FormData).get("mode")).toBe("transcribe");
  });
  it("classifies failures without returning provider error bodies", async () => {
    const fetcher = vi.fn(
      async () => new Response("secret transcript", { status: 429 }),
    );
    await expect(transcribeSarvam({ ...input, fetcher })).rejects.toMatchObject(
      { kind: "quota", status: 429 },
    );
    await expect(
      transcribeSarvam({ ...input, apiKey: "" }),
    ).rejects.toBeInstanceOf(SarvamError);
  });
  it("rejects malformed successful responses", async () => {
    const fetcher = vi.fn(async () => Response.json({ unexpected: true }));
    await expect(transcribeSarvam({ ...input, fetcher })).rejects.toMatchObject(
      { kind: "invalid_response" },
    );
  });
});
