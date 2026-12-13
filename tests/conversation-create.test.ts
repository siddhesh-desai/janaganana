import { afterEach, expect, it, vi } from "vitest";
import { houselistingSurvey } from "../lib/survey/census";
const mocks = vi.hoisted(() => ({ transaction: vi.fn(), save: vi.fn() }));
vi.mock("../lib/server/conversations/store", () => mocks);
vi.mock("../lib/server/conversations/auth", () => ({
  enabled: () => true,
  originOK: () => true,
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "fictional-owner" }) }),
}));
import { POST } from "../app/api/conversations/route";
afterEach(() => vi.resetAllMocks());
it.each([
  ["ECONNREFUSED", "Start Docker Desktop"],
  ["42P01", "conversation:migrate"],
  ["28P01", "DATABASE_URL"],
])(
  "explains %s without exposing provider or database details",
  async (code, message) => {
    mocks.transaction.mockRejectedValue(
      Object.assign(new Error("private connection details"), { code }),
    );
    const response = await POST(
      new Request("http://localhost:3000/api/conversations", {
        method: "POST",
        body: JSON.stringify({
          surveyId: houselistingSurvey.id,
          locale: "en-IN",
        }),
      }),
    );
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error).toContain(message);
    expect(body.error).not.toContain("private");
  },
);
