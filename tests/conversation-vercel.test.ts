import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { GET } from "../app/api/conversation-stream/route";
import { enabled } from "../lib/server/conversations/auth";

const {
  getCookie,
  upgradeWebSocket,
  waitUntil,
  acquireStream,
  releaseStream,
  streamConversation,
} = vi.hoisted(() => ({
  getCookie: vi.fn(),
  upgradeWebSocket: vi.fn(),
  waitUntil: vi.fn(),
  acquireStream: vi.fn(),
  releaseStream: vi.fn(),
  streamConversation: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: getCookie }),
}));
vi.mock("@vercel/functions", () => ({ upgradeWebSocket, waitUntil }));
vi.mock("../lib/server/conversations/realtime", () => ({
  acquireStream,
  releaseStream,
  streamConversation,
  conversationStreamMaxPayload: 20000,
}));

const url = new URL("https://janaganana.example/api/conversation-stream");
url.searchParams.set("id", randomUUID());
url.searchParams.set("epoch", randomUUID());
const request = (origin = url.origin) =>
  new Request(url, { headers: { origin, upgrade: "websocket" } });

beforeEach(() => {
  vi.resetAllMocks();
  for (const name of [
    "SARVAM_API_KEY",
    "GEMINI_API_KEY",
    "DATABASE_URL",
    "AUDIO_STORAGE_BUCKET",
    "AUDIO_STORAGE_ENDPOINT",
    "AUDIO_STORAGE_ACCESS_KEY_ID",
    "AUDIO_STORAGE_SECRET_ACCESS_KEY",
  ])
    vi.stubEnv(name, "test");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("CONVERSATION_LOCAL_DEMO", "true");
  getCookie.mockReturnValue({ value: "test-owner" });
});
afterEach(() => vi.unstubAllEnvs());

describe("Vercel Conversation stream", () => {
  it("requires durable storage, the same origin, and an owner cookie", async () => {
    expect((await GET(request("https://another.example"))).status).toBe(403);
    getCookie.mockReturnValueOnce(undefined);
    expect((await GET(request())).status).toBe(403);
    vi.stubEnv("DATABASE_URL", undefined);
    vi.stubEnv("CONVERSATION_ALLOW_FILE_DEMO", "true");
    expect(enabled()).toBe(false);
    expect((await GET(request())).status).toBe(403);
    expect(acquireStream).not.toHaveBeenCalled();
    expect(upgradeWebSocket).not.toHaveBeenCalled();
  });

  it("passes the authorized stream to the Vercel socket with time to drain", async () => {
    const socket = {};
    const lease = { token: "recording" };
    const finished = Promise.resolve();
    acquireStream.mockResolvedValue(lease);
    streamConversation.mockReturnValue(finished);
    upgradeWebSocket.mockImplementation(async (handler) => {
      handler(socket);
      return new Response(null, { status: 204 });
    });

    expect((await GET(request())).status).toBe(204);
    expect(acquireStream).toHaveBeenCalledWith(
      url,
      expect.stringMatching(/^[a-f0-9]{64}$/),
    );
    expect(streamConversation).toHaveBeenCalledWith(socket, lease, {
      pauseAfterMs: 240000,
      socketLimitMs: 285000,
    });
    expect(upgradeWebSocket.mock.calls[0][1]).toEqual({ maxPayload: 20000 });
    expect(waitUntil).toHaveBeenCalledWith(finished);
    expect(releaseStream).not.toHaveBeenCalled();
  });

  it("releases a lease when the WebSocket upgrade fails", async () => {
    const lease = { token: "recording" };
    acquireStream.mockResolvedValue(lease);
    upgradeWebSocket.mockRejectedValue(new Error("Upgrade failed"));
    releaseStream.mockResolvedValue(undefined);
    expect((await GET(request())).status).toBe(503);
    expect(releaseStream).toHaveBeenCalledWith(lease);
  });
});
