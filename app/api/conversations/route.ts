import { cookies } from "next/headers";
import { randomBytes, createHash } from "node:crypto";
import { censusSurveys } from "@/lib/survey/census";
import { createSession } from "@/lib/engine/session";
import { save, transaction } from "@/lib/server/conversations/store";
import { z } from "zod";
import { enabled, originOK } from "@/lib/server/conversations/auth";
export const runtime = "nodejs";
export async function GET() {
  return Response.json(
    {
      enabled: enabled(),
      transport: "realtime",
      durable: !!process.env.DATABASE_URL,

      localDemo: true,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(r: Request) {
  try {
    if (!enabled() || !originOK(r))
      return Response.json(
        { error: "Conversation unavailable" },
        { status: 403 },
      );
    const body = z
      .object({
        surveyId: z.string(),
        locale: z.enum(["en-IN", "hi-IN"]),
      })
      .parse(await r.json());
    const definition = censusSurveys.find((s) => s.id === body.surveyId);
    if (!definition) throw new Error("Unknown survey");
    const jar = await cookies();
    if (!jar.get("conversation-owner"))
      jar.set("conversation-owner", randomBytes(32).toString("hex"), {
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 86400,
      });
    const token = jar.get("conversation-owner")!.value;
    const session = createSession(definition, body.locale, "conversation");
    const c = {
      id: session.id,
      owner: createHash("sha256").update(token).digest("hex"),
      revision: 0,
      session,
      state: "ready" as const,
      clips: [],
      createdAt: Date.now(),
      audit: [],
    };
    await transaction(() => save(c));
    return Response.json({ ...c, owner: undefined });
  } catch {
    return Response.json(
      {
        error:
          "Could not create conversation. Check the survey and service configuration.",
      },
      { status: 400 },
    );
  }
}
