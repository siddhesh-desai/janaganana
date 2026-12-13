import next from "next";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { enabled, ownerHash } from "../lib/server/conversations/auth";
import {
  acquireStream,
  conversationStreamMaxPayload,
  conversationStreamPath,
  releaseStream,
  streamConversation,
} from "../lib/server/conversations/realtime";

async function main() {
  const dev = process.env.NODE_ENV !== "production";
  const port = Number(process.env.PORT ?? 3000);
  const app = next({ dev, hostname: "0.0.0.0", port });
  await app.prepare();
  const handler = app.getRequestHandler();
  const upgrade = app.getUpgradeHandler();
  const server = createServer((req, res) => void handler(req, res));
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: conversationStreamMaxPayload,
  });

  server.on("upgrade", async (req, socket, head) => {
    const protocol = req.headers["x-forwarded-proto"] ?? "http";
    const origin = `${protocol}://${req.headers.host}`;
    const url = new URL(req.url ?? "/", origin);
    if (url.pathname !== conversationStreamPath) {
      upgrade(req, socket, head);
      return;
    }

    let lease: Awaited<ReturnType<typeof acquireStream>> | undefined;
    const releaseOnFailure = () => {
      if (lease) void releaseStream(lease).catch(() => {});
    };
    try {
      const owner = ownerHash(
        req.headers.cookie
          ?.split(";")
          .map((cookie) => cookie.trim())
          .find((cookie) => cookie.startsWith("conversation-owner="))
          ?.slice("conversation-owner=".length),
      );
      if (!enabled() || req.headers.origin !== origin || !owner)
        throw new Error("Forbidden");
      lease = await acquireStream(url, owner);
      if (socket.destroyed) {
        releaseOnFailure();
        return;
      }
      const acquired = lease;
      socket.once("close", releaseOnFailure);
      wss.handleUpgrade(req, socket, head, (client) => {
        socket.off("close", releaseOnFailure);
        void streamConversation(client, acquired);
      });
    } catch {
      socket.off("close", releaseOnFailure);
      releaseOnFailure();
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    }
  });
  server.listen(port, process.env.CONVERSATION_HOST ?? "0.0.0.0", () =>
    console.log("Conversation server ready"),
  );
}
void main();
