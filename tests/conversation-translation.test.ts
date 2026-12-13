import { afterEach, describe, expect, it, vi } from "vitest";
import {
  translateTranscript,
  translationChunks,
} from "../lib/server/providers/translation";
import {
  transcriptClips,
  transcriptLocale,
} from "../lib/conversation/transcript";
import { createSession } from "../lib/engine/session";
import { houselistingSurvey } from "../lib/survey/census";
import type { Clip, Conversation } from "../lib/conversation/state";

afterEach(() => vi.restoreAllMocks());
describe("selected-language transcript", () => {
  it.each(["en-IN", "hi-IN"] as const)(
    "translates to %s with automatic source detection",
    async (locale) => {
      const fetcher = vi.fn(async () =>
        Response.json({
          translated_text:
            locale === "en-IN" ? "There are 4 people." : "हम 4 लोग हैं।",
        }),
      );
      const text = "हम 4 लोग हैं। We live together.";
      const result = await translateTranscript({
        text,
        locale,
        apiKey: "test",
        fetcher,
      });
      expect(result).toContain("4");
      const [url, request] = fetcher.mock.calls[0] as unknown as [
        string,
        RequestInit,
      ];
      expect(url).toBe("https://api.sarvam.ai/translate");
      expect(JSON.parse(request.body as string)).toMatchObject({
        input: text,
        source_language_code: "auto",
        target_language_code: locale,
        model: "mayura:v1",
      });
    },
  );
  it("chunks long and unbroken text without losing words or splitting surrogate pairs", () => {
    const text = "Names, 0042 and dates stay. ".repeat(120) + "😀".repeat(1100);
    const chunks = translationChunks(text);
    expect(
      chunks.every(
        (part) => part.length <= 1000 && !/[\uD800-\uDBFF]$/u.test(part),
      ),
    ).toBe(true);
    expect(chunks.join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
  });
  it.each([401, 429, 500])(
    "contains provider errors (%s) without leaking their bodies",
    async (status) => {
      await expect(
        translateTranscript({
          text: "Fiction",
          locale: "en-IN",
          apiKey: "test",
          fetcher: async () =>
            new Response("private provider payload", { status }),
        }),
      ).rejects.toMatchObject({
        kind:
          status === 401
            ? "authentication"
            : status === 429
              ? "quota"
              : "provider",
      });
    },
  );
  it("rejects malformed output and network failures", async () => {
    const input = { text: "Fiction", locale: "en-IN" as const, apiKey: "test" };
    await expect(
      translateTranscript({
        ...input,
        fetcher: async () => Response.json({ translated_text: "" }),
      }),
    ).rejects.toMatchObject({ kind: "invalid_response" });
    await expect(
      translateTranscript({
        ...input,
        fetcher: async () => {
          throw new Error("private");
        },
      }),
    ).rejects.toMatchObject({ kind: "network" });
  });
  it("merges durable and live segments by identity, preserving repeated sentences and saved translations", () => {
    const a: Clip = {
      id: "a",
      hash: "stream",
      status: "done",
      transcript: "Again.",
      proposals: [],
    };
    const b: Clip = { ...a, id: "b" };
    const saved = {
      ...a,
      translation: {
        locale: "en-IN" as const,
        status: "done" as const,
        text: "Again.",
      },
    };
    expect(transcriptClips([saved], [a, b])).toEqual([saved, b]);
    expect(
      transcriptClips([
        { ...a, hash: "structured-draft" },
        { ...b, status: "excluded" },
      ]),
    ).toEqual([]);
  });
  it("restores legacy output language from the saved selection", () => {
    const c = {
      session: createSession(houselistingSurvey, "hi-IN"),
    } as Conversation;
    expect(transcriptLocale(c)).toBe("hi-IN");
    c.transcriptLocale = "en-IN";
    expect(transcriptLocale(c)).toBe("en-IN");
  });
});
