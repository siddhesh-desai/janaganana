"use client";
import { useEffect, useRef } from "react";
import type { Clip, TranscriptLocale } from "@/lib/conversation/state";

export function ConversationTranscript({
  clips,
  locale,
  partial = "",
  onRetry,
  busy = false,
}: {
  clips: Clip[];
  locale: TranscriptLocale;
  partial?: string;
  onRetry: () => void;
  busy?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null),
    follow = useRef(true);
  const say = (en: string, hi: string) => (locale === "hi-IN" ? hi : en);
  const needsRetry = clips.some(
    (clip) =>
      !clip.translation ||
      clip.translation.locale !== locale ||
      clip.translation.status === "failed",
  );
  const pending = clips.some(
    (clip) =>
      clip.translation?.locale === locale &&
      clip.translation.status === "pending",
  );
  const content = clips
    .map((clip) => clip.id + clip.translation?.text + clip.translation?.status)
    .join("/");
  useEffect(() => {
    if (panel.current && follow.current)
      panel.current.scrollTop = panel.current.scrollHeight;
  }, [content, partial]);
  return (
    <section
      className="voice-capture-card conversation-transcript-panel"
      aria-label={say("Conversation transcript", "बातचीत का ट्रांसक्रिप्ट")}
    >
      <div className="voice-capture-label">
        {say(
          "Conversation transcript · English",
          "बातचीत का ट्रांसक्रिप्ट · हिन्दी",
        )}
      </div>
      <div
        className="conversation-transcript-body"
        ref={panel}
        onScroll={() => {
          const el = panel.current;
          if (el)
            follow.current =
              el.scrollHeight - el.clientHeight - el.scrollTop < 48;
        }}
      >
        {!clips.length && !partial && (
          <p className="conversation-transcript">
            {say(
              "Your conversation will appear here…",
              "आपकी बातचीत यहाँ दिखाई देगी…",
            )}
          </p>
        )}
        {clips.map((clip) => (
          <p className="conversation-transcript" key={clip.id}>
            {clip.translation?.locale === locale &&
            clip.translation.status === "done" ? (
              clip.translation.text
            ) : (
              <>
                <span className="conversation-transcript-pending">
                  {say("Original speech", "मूल बातचीत")}
                </span>{" "}
                {clip.transcript}
              </>
            )}
          </p>
        ))}
        {partial && (
          <p className="conversation-transcript">
            <span className="conversation-transcript-pending">
              {say("Live", "लाइव")}
            </span>{" "}
            {partial}
          </p>
        )}
      </div>
      <p className="conversation-translation-status" role="status">
        {needsRetry
          ? say(
              "Translation needs attention. Your original transcript is saved.",
              "अनुवाद पर ध्यान दें। मूल ट्रांसक्रिप्ट सुरक्षित है।",
            )
          : pending
            ? say("Translating…", "अनुवाद हो रहा है…")
            : partial
              ? say("Transcribing…", "बातचीत लिखी जा रही है…")
              : ""}
      </p>
      {needsRetry && (
        <button className="btn text-btn" disabled={busy} onClick={onRetry}>
          {say("Prepare / retry translation", "अनुवाद तैयार करें / फिर कोशिश करें")}
        </button>
      )}
      {(clips.length > 0 || partial) && (
        <details className="conversation-original">
          <summary>
            {say("View original transcript", "मूल ट्रांसक्रिप्ट देखें")}
          </summary>
          {clips.map((clip) => (
            <p className="conversation-transcript" key={clip.id}>
              {clip.transcript}
            </p>
          ))}
          {partial && <p className="voice-live-transcript">{partial}</p>}
        </details>
      )}
    </section>
  );
}
