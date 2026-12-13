import { createHash } from "node:crypto";
export function durableEnabled() {
  return (
    !!process.env.DATABASE_URL &&
    !!process.env.AUDIO_STORAGE_BUCKET &&
    !!process.env.AUDIO_STORAGE_ENDPOINT &&
    !!process.env.AUDIO_STORAGE_ACCESS_KEY_ID &&
    !!process.env.AUDIO_STORAGE_SECRET_ACCESS_KEY
  );
}

export function enabled() {
  return (
    !!process.env.SARVAM_API_KEY &&
    !!process.env.GEMINI_API_KEY &&
    (durableEnabled() ||
      (!process.env.VERCEL &&
        !process.env.DATABASE_URL &&
        process.env.CONVERSATION_ALLOW_FILE_DEMO === "true")) &&
    (process.env.NODE_ENV !== "production" ||
      process.env.CONVERSATION_LOCAL_DEMO === "true")
  );
}
export function originOK(r: Request) {
  try {
    const origin = new URL(r.headers.get("origin") ?? "");
    return (
      ["http:", "https:"].includes(origin.protocol) &&
      origin.host === (r.headers.get("host") ?? new URL(r.url).host)
    );
  } catch {
    return false;
  }
}
export async function owner() {
  const { cookies } = await import("next/headers");
  const value = (await cookies()).get("conversation-owner")?.value;
  return ownerHash(value);
}

export function ownerHash(value?: string) {
  return value ? createHash("sha256").update(value).digest("hex") : "";
}
