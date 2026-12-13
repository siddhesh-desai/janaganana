import { randomUUID } from "node:crypto";
import { WebSocket, type RawData } from "ws";
import { query } from "./db";
import { putAudio } from "./storage";
import { load, save, transaction } from "./store";
import { finalizeTranscript } from "./stream";

const leaseMs = 45000;
export const conversationStreamPath = "/api/conversation-stream";
export const conversationStreamMaxPayload = 20000;

type StreamLease = {
  id: string;
  owner: string;
  epoch: string | null;
  durable: boolean;
  token: string;
};

export async function acquireStream(url: URL, owner: string) {
  const id = url.searchParams.get("id") ?? "";
  const epoch = url.searchParams.get("epoch");
  const durable = !!process.env.DATABASE_URL;
  if (durable && !/^[a-f0-9-]{36}$/.test(epoch ?? ""))
    throw new Error("Epoch required");
  const token = randomUUID();
  await transaction(async () => {
    const c = await load(id, owner);
    if (c.state !== "ready" || (c.streamingUntil ?? 0) > Date.now())
      throw new Error("Capture unavailable");
    if (durable)
      await query(
        "INSERT INTO conversation_audio_epochs(conversation_id,epoch) VALUES($1,$2) ON CONFLICT DO NOTHING",
        [id, epoch],
      );
    c.streamingUntil = Date.now() + leaseMs;
    c.streamingToken = token;
    await save(c);
  });
  return { id, owner, epoch, durable, token };
}

async function loadActiveStream({ id, owner, token }: StreamLease) {
  const c = await load(id, owner);
  if (c.streamingToken !== token || (c.streamingUntil ?? 0) <= Date.now())
    throw new Error("Capture lease expired");
  return c;
}

export async function releaseStream({ id, owner, token }: StreamLease) {
  await transaction(async () => {
    const c = await load(id, owner);
    if (c.streamingToken !== token) return;
    c.streamingUntil = 0;
    delete c.streamingToken;
    await save(c);
  });
}

function asBuffer(data: RawData) {
  if (Buffer.isBuffer(data)) return data;
  return Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data);
}

export function streamConversation(
  client: WebSocket,
  lease: StreamLease,
  {
    socketLimitMs = 3600000,
    pauseAfterMs,
  }: {
    socketLimitMs?: number;
    pauseAfterMs?: number;
  } = {},
) {
  const { id, owner, epoch, durable } = lease;
  const streamHeartbeat = setInterval(() => {
    void transaction(async () => {
      const c = await loadActiveStream(lease);
      c.streamingUntil = Date.now() + leaseMs;
      await save(c);
    }).catch(() => client.close(1008));
  }, 15000);
  const upstream = new WebSocket(
    "wss://api.sarvam.ai/speech-to-text-realtime/ws?language_code=auto&model=saaras%3Av4&stream_type=fast&encoding=linear16&sample_rate=16000&return_timestamps=true",
    {
      headers: { "api-subscription-key": process.env.SARVAM_API_KEY! },
      handshakeTimeout: 15000,
    },
  );
  let queue = Promise.resolve(),
    bytes = 0,
    ended = false;
  const send = (v: object) => {
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(v));
  };
  const timeout = setTimeout(() => {
    send({ event: "error", message: "Recording limit reached" });
    client.close(1001, "Recording limit reached");
  }, socketLimitMs);
  let audioQueue = Promise.resolve();
  let waitingFrames = 0;
  client.on("message", (data, binary) => {
    if (waitingFrames >= 300) {
      send({
        event: "error",
        message:
          "Storage backlog reached; audio remains in your browser for recovery.",
      });
      client.close(1013);
      return;
    }
    waitingFrames++;
    audioQueue = audioQueue
      .then(async () => {
        if (upstream.readyState !== WebSocket.OPEN || ended) return;
        if (binary) {
          let frame = asBuffer(data);
          if (durable) {
            if (frame.length < 4) throw new Error("Invalid audio frame");
            const sequence = frame.readUInt32BE(0);
            if (sequence > 36000) throw new Error("Sequence limit");
            frame = frame.subarray(4);
            if (frame.length > 16000) throw new Error("Frame too large");
            await transaction(async () => {
              await loadActiveStream(lease);
              await putAudio(id, epoch!, sequence, frame);
            });
            send({ event: "audio.ack", sequence });
          }
          bytes += frame.length;
          if (
            bytes > 16000 * 2 * 3600 ||
            frame.length > 16000 ||
            upstream.bufferedAmount > 320000
          ) {
            client.close(1008, "Audio limit");
            return;
          }
          upstream.send(
            JSON.stringify({
              event: "audio_input",
              audio: frame.toString("base64"),
            }),
          );
        } else {
          try {
            const message = JSON.parse(asBuffer(data).toString());
            if (message.event === "end") {
              if (durable) {
                const last = message.lastSequence;
                if (!Number.isInteger(last) || last < -1 || last > 36000)
                  throw new Error("Finish manifest required");
                await transaction(async () => {
                  await loadActiveStream(lease);
                  await query(
                    "UPDATE conversation_audio_epochs SET expected_last=$3,state='sealed' WHERE conversation_id=$1 AND epoch=$2",
                    [id, epoch, last],
                  );
                });
              }
              ended = true;
              upstream.send(JSON.stringify({ event: "end" }));
            }
          } catch {
            client.close(1008);
          }
        }
      })
      .catch(() => {
        send({
          event: "error",
          message: "Durable audio storage failed. Recording paused.",
        });
        client.close(1011);
      })
      .finally(() => {
        waitingFrames--;
      });
  });
  const warning =
    pauseAfterMs === undefined
      ? undefined
      : setTimeout(() => {
          send({ event: "stream.limit" });
        }, pauseAfterMs);
  upstream.on("message", (raw) => {
    try {
      const event = JSON.parse(raw.toString());
      if (
        event.event === "transcript.final" &&
        typeof event.text === "string" &&
        event.text.trim()
      ) {
        send(event);
        queue = queue
          .then(() => finalizeTranscript(id, owner, event.text, lease.token))
          .then(() => send({ event: "draft.updated" }))
          .catch(() =>
            send({
              event: "error",
              message: "Transcript could not be saved; pause and review.",
            }),
          );
      } else if (event.event === "session.end") {
        void queue.finally(() => {
          send(event);
          client.close(1000);
        });
      } else if (event.event === "error") {
        send({
          event: "error",
          message: "Speech service error",
          code: event.code,
        });
      } else if (
        [
          "session.begin",
          "transcript.partial",
          "vad.speech_start",
          "vad.speech_end",
        ].includes(event.event)
      )
        send(event);
    } catch {
      send({
        event: "error",
        message: "Invalid speech service response",
      });
    }
  });
  upstream.on("error", () => {
    send({
      event: "error",
      message: "Speech connection failed. Restart microphone.",
    });
    client.close(1011);
  });
  upstream.on("close", () => {
    void queue.finally(() => {
      if (client.readyState === WebSocket.OPEN) {
        send({ event: "stream.closed" });
        client.close();
      }
    });
  });

  client.on("error", () => client.terminate());
  return new Promise<void>((resolve) => {
    client.once("close", () => {
      clearTimeout(timeout);
      clearTimeout(warning);
      clearInterval(streamHeartbeat);
      upstream.close();
      void Promise.allSettled([queue, audioQueue])
        .then(() => releaseStream(lease))
        .catch(() => {
          // The lease expires if the record disappeared or cleanup could not run.
        })
        .finally(resolve);
    });
  });
}
