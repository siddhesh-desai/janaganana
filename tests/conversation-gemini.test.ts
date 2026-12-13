import { describe, expect, it, vi } from "vitest";
import { extractConversation } from "../lib/server/providers/gemini";
import { houselistingSurvey } from "../lib/survey/census";

const input = {
  apiKey: "test-secret",
  model: "gemini-3.5-flash-lite",
  survey: houselistingSurvey,
  segments: [{ id: "1", text: "A fictional interview." }],
};
describe("Gemini extraction adapter", () => {
  it("requests structured JSON and parses an empty proposal set", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({
        candidates: [{ content: { parts: [{ text: '{"proposals":[]}' }] } }],
      }),
    );
    expect(await extractConversation({ ...input, fetcher })).toEqual({
      proposals: [],
    });
    const request = (
      fetcher.mock.calls[0] as unknown as [string, RequestInit]
    )[1];
    const body = JSON.parse(request.body as string);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema).toBeDefined();
  });
  it("rejects invalid model output without returning its contents", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({
        candidates: [
          { content: { parts: [{ text: '{"proposals":[],"extra":true}' }] } },
        ],
      }),
    );
    await expect(
      extractConversation({ ...input, fetcher }),
    ).rejects.toMatchObject({ kind: "invalid_response" });
  });
  it("isolates malformed proposals without discarding valid neighbours", async () => {
    const valid = {
      fieldId: "hl09",
      target: { kind: "household" },
      state: "captured",
      value: 4,
      classification: "direct_assertion",
      evidence: [{ segmentId: "1", start: 0, end: 1, quote: "A" }],
    };
    const fetcher = vi.fn(async () =>
      Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    proposals: [valid, { ...valid, state: "invented" }],
                  }),
                },
              ],
            },
          },
        ],
      }),
    );
    const result = await extractConversation({ ...input, fetcher });
    expect(result.proposals).toHaveLength(1);
  });
});
