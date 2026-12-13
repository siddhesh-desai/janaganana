// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { audioBuffer } from "../lib/conversation/local-buffer";
import { startRealtime } from "../lib/conversation/realtime";
let node: { port: { onmessage: ((e: { data: Float32Array }) => void) | null } },
  socket: Socket;
const stopTrack = vi.fn();
const getConversationId = async () => "test-session";
class Socket {
  static OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  sent: unknown[] = [];
  onmessage: any;
  onclose: any;
  onerror: any;
  constructor() {
    socket = this;
    queueMicrotask(() =>
      this.onmessage?.({ data: JSON.stringify({ event: "session.begin" }) }),
    );
  }
  send(v: unknown) {
    this.sent.push(v);
  }
  close() {
    this.readyState = 3;
  }
}
beforeEach(async () => {
  for (const f of await audioBuffer.all()) await audioBuffer.remove(f.key);
  localStorage.clear();
  vi.stubGlobal("WebSocket", Socket);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ durable: true })),
  );
  vi.stubGlobal(
    "AudioWorkletNode",
    class {
      port = { onmessage: null };
      constructor() {
        node = this;
      }
      connect() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "AudioContext",
    class {
      sampleRate = 16000;
      destination = {};
      audioWorklet = { addModule: async () => {} };
      createMediaStreamSource() {
        return { connect() {}, disconnect() {} };
      }
      createGain() {
        return { gain: { value: 0 }, connect() {}, disconnect() {} };
      }
      async resume() {}
      async close() {}
    },
  );
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: async () => ({ getTracks: () => [{ stop: stopTrack }] }),
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("retains PCM until durable acknowledgement and flushes an interrupted tail", async () => {
  const stop = await startRealtime(getConversationId, () => {});
  node.port.onmessage!({ data: new Float32Array(1600) });
  await waitFor(() => expect(socket.sent.length).toBe(1));
  const frames = await audioBuffer.all();
  expect(frames).toHaveLength(1);
  expect(frames[0].audio.byteLength).toBe(3200);
  socket.onmessage({
    data: JSON.stringify({ event: "audio.ack", sequence: 0 }),
  });
  await waitFor(async () => expect(await audioBuffer.all()).toHaveLength(0));
  node.port.onmessage!({ data: new Float32Array(100) });
  socket.readyState = 3;
  socket.onclose();
  await waitFor(async () => expect(await audioBuffer.all()).toHaveLength(1));
  expect((await audioBuffer.all())[0].audio.byteLength).toBe(200);
  expect(stopTrack).toHaveBeenCalledOnce();
  stop();
});

it("times out while waiting for browser permission and releases a late microphone grant", async () => {
  vi.useFakeTimers();
  const id = vi.fn(getConversationId);
  let grant!: (stream: {
    getTracks: () => { stop: typeof stopTrack }[];
  }) => void;
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: () =>
        new Promise((resolve) => {
          grant = resolve;
        }),
    },
  });
  try {
    const started = startRealtime(id, () => {});
    const failed = expect(started).rejects.toThrow(
      "Microphone permission timed out",
    );
    await vi.advanceTimersByTimeAsync(30_000);
    await failed;
    expect(id).not.toHaveBeenCalled();
    grant({ getTracks: () => [{ stop: stopTrack }] });
    await Promise.resolve();
    expect(stopTrack).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
