import { upgradeWebSocket, waitUntil } from "@vercel/functions";
import {
  durableEnabled,
  enabled,
  originOK,
  owner,
} from "@/lib/server/conversations/auth";
import {
  acquireStream,
  conversationStreamMaxPayload,
  releaseStream,
  streamConversation,
} from "@/lib/server/conversations/realtime";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!enabled() || !durableEnabled() || !originOK(request))
    return new Response(null, { status: 403 });
  const who = await owner();
  if (!who) return new Response(null, { status: 403 });

  let lease: Awaited<ReturnType<typeof acquireStream>>;
  try {
    lease = await acquireStream(new URL(request.url), who);
  } catch {
    return new Response(null, { status: 403 });
  }
  try {
    return await upgradeWebSocket(
      (client) => {
        waitUntil(
          streamConversation(client, lease, {
            pauseAfterMs: 240000,
            socketLimitMs: 285000,
          }),
        );
      },
      { maxPayload: conversationStreamMaxPayload },
    );
  } catch {
    await releaseStream(lease).catch(() => {});
    return new Response(null, { status: 503 });
  }
}
