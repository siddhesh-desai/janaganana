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
        locale: z.enum(["en-IN", "hi-IN"]).optional(),
      })
      .parse(await r.json());
    const definition = censusSurveys.find((s) => s.id === body.surveyId);
    if (!definition)
      return Response.json(
        { error: "Choose a valid survey before starting the microphone." },
        { status: 400 },
      );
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
    const session = createSession(definition, "en-IN", "conversation");
    const c = {
      id: session.id,
      owner: createHash("sha256").update(token).digest("hex"),
      transcriptLocale: "en-IN" as const,
      languageMode: "auto" as const,
      revision: 0,
      session,
      state: "ready" as const,
      clips: [],
      createdAt: Date.now(),
      audit: [],
    };
    await transaction(() => save(c));
    return Response.json({ ...c, owner: undefined });
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? String(error.code)
        : "";
    const serviceError = [
      "ECONNREFUSED",
      "ENOTFOUND",
      "ETIMEDOUT",
      "EHOSTUNREACH",
      "28P01",
      "3D000",
      "42P01",
    ].includes(code);
    const message =
      code === "42P01"
        ? "The conversation database needs initialization. Run npm run conversation:migrate, then retry."
        : ["28P01", "3D000"].includes(code)
          ? "The conversation database configuration is invalid. Check DATABASE_URL and the PostgreSQL service."
          : serviceError
            ? "The conversation database is unavailable. Start Docker Desktop and the conversation services, then retry."
            : "Could not create conversation. Check the survey and service configuration.";
    return Response.json(
      {
        error: message,
      },
      { status: serviceError ? 503 : 400 },
    );
  }
}
