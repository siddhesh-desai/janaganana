import { query } from "../lib/server/conversations/db";
import { putAudio } from "../lib/server/conversations/storage";
import next from "next";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import { load, save, transaction } from "../lib/server/conversations/store";
import { finalizeTranscript } from "../lib/server/conversations/stream";
async function main() {
  const dev = process.env.NODE_ENV !== "production";
  const app = next({
    dev,
    hostname: "0.0.0.0",
    port: Number(process.env.PORT ?? 3000),
  });
  await app.prepare();
  const handler = app.getRequestHandler();
  const upgrade = app.getUpgradeHandler();
  const server = createServer((req, res) => void handler(req, res));
  const wss = new WebSocketServer({ noServer: true, maxPayload: 20000 });
  const active = new Set<string>();
  server.on("upgrade", async (req, socket, head) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    if (url.pathname !== "/api/conversation-stream") {
      upgrade(req, socket, head);
      return;
    }
    try {
      if (
        !process.env.DATABASE_URL &&
        process.env.CONVERSATION_ALLOW_FILE_DEMO !== "true"
      )
        throw new Error("Durable services required");
      if (!dev && process.env.CONVERSATION_LOCAL_DEMO !== "true")
        throw new Error("Unavailable");
      if (
        !process.env.SARVAM_API_KEY ||
        req.headers.origin !==
          `${req.headers["x-forwarded-proto"] ?? "http"}://${req.headers.host}`
      )
        throw new Error("Forbidden");
      const token = req.headers.cookie
        ?.split(";")
        .map((x) => x.trim())
        .find((x) => x.startsWith("conversation-owner="))
        ?.slice("conversation-owner=".length);
      if (!token) throw new Error("Unauthorized");
      const owner = createHash("sha256").update(token).digest("hex"),
        id = url.searchParams.get("id") ?? "";
      const epoch = url.searchParams.get("epoch");
      if (process.env.DATABASE_URL && !/^[a-f0-9-]{36}$/.test(epoch ?? ""))
        throw new Error("Epoch required");
      const c = await load(id, owner);
      if (c.state !== "ready" || active.has(id))
        throw new Error("Capture unavailable");
      active.add(id);
      if (process.env.DATABASE_URL)
        await query(
          "INSERT INTO conversation_audio_epochs(conversation_id,epoch) VALUES($1,$2) ON CONFLICT DO NOTHING",
          [id, epoch],
        );
      await transaction(async () => {
        const c = await load(id, owner);
        c.streamingUntil = Date.now() + 45000;
        await save(c);
      });
      wss.handleUpgrade(req, socket, head, (client) => {
        const streamHeartbeat = setInterval(() => {
          void transaction(async () => {
            const c = await load(id, owner);
            c.streamingUntil = Date.now() + 45000;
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
          if (client.readyState === WebSocket.OPEN)
            client.send(JSON.stringify(v));
        };
        const timeout = setTimeout(() => {
          send({ event: "error", message: "One-hour recording limit reached" });
          client.close();
        }, 3600000);
        let audioQueue = Promise.resolve();
        let waitingFrames = 0;
        client.on("message", (data, binary) => {
          if (++waitingFrames > 300) {
            send({
              event: "error",
              message:
                "Storage backlog reached; audio remains in your browser for recovery.",
            });
            client.close(1013);
            return;
          }
          audioQueue = audioQueue
            .then(async () => {
              if (upstream.readyState !== WebSocket.OPEN || ended) return;
              if (binary) {
                let frame = Buffer.from(data as Buffer);
                if (process.env.DATABASE_URL) {
                  const sequence = frame.readUInt32BE(0);
                  if (sequence > 36000) throw new Error("Sequence limit");
                  frame = frame.subarray(4);
                  if (frame.length > 16000) throw new Error("Frame too large");
                  await transaction(async () => {
                    await load(id, owner);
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
                  const message = JSON.parse(data.toString());
                  if (message.event === "end") {
                    if (process.env.DATABASE_URL) {
                      const last = message.lastSequence;
                      if (!Number.isInteger(last) || last < -1 || last > 36000)
                        throw new Error("Finish manifest required");
                      await query(
                        "UPDATE conversation_audio_epochs SET expected_last=$3,state='sealed' WHERE conversation_id=$1 AND epoch=$2",
                        [id, epoch, last],
                      );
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
        upstream.on("message", (raw) => {
          try {
            const event = JSON.parse(raw.toString());
            if (
              event.event === "transcript.final" &&
              typeof event.text === "string" &&
              event.text.trim()
            ) {
              queue = queue
                .then(() =>
                  finalizeTranscript(
                    id,
                    owner,
                    event.text,
                    typeof (event.language_code ?? event.language) === "string"
                      ? (event.language_code ?? event.language)
                      : undefined,
                  ),
                )
                .then((saved) =>
                  send({ ...event, segment: saved.clips.at(-1) }),
                )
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
        client.on("close", () => {
          clearTimeout(timeout);
          clearInterval(streamHeartbeat);
          active.delete(id);
          void queue.finally(() =>
            transaction(async () => {
              try {
                const c = await load(id, owner);
                c.streamingUntil = 0;
                await save(c);
              } catch {}
            }),
          );
          upstream.close();
        });
      });
    } catch {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
    }
  });
  server.listen(
    Number(process.env.PORT ?? 3000),
    process.env.CONVERSATION_HOST ?? "0.0.0.0",
    () => console.log("Conversation server ready"),
  );
}
void main();
