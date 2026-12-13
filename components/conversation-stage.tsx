"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  Mic,
  Pause,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { Brand } from "./brand";
import { TraditionalForm } from "./traditional-form";
import { SurveyReview } from "./survey-review";
import { censusSurveys } from "@/lib/survey/census";
import { tr } from "@/lib/survey/schema";
import {
  problems,
  progress,
  fieldFor,
  answerFor,
  targets,
  type Target,
} from "@/lib/engine/session";
import { exportJSON, exportCSV } from "@/lib/engine/export";
import { audioBuffer } from "@/lib/conversation/local-buffer";
import {
  startRealtime,
  type MicrophoneStartup,
} from "@/lib/conversation/realtime";
import type { Conversation } from "@/lib/conversation/state";
import type { Clip } from "@/lib/conversation/state";
import {
  transcriptClips,
  transcriptLocale,
} from "@/lib/conversation/transcript";
import { ConversationPoints } from "./conversation-points";
import { ConversationTranscript } from "./conversation-transcript";
import "./conversation-stage.css";
export function ConversationStage() {
  const [c, setC] = useState<Conversation | null>(null),
    [loaded, setLoaded] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [startup, setStartup] = useState<MicrophoneStartup | null>(null),
    [recording, setRecording] = useState(false),
    [connected, setConnected] = useState(false),
    [finishing, setFinishing] = useState(false),
    [partial, setPartial] = useState(""),
    [incoming, setIncoming] = useState<Clip[]>([]),
    [detected, setDetected] = useState("Auto"),
    [survey, setSurvey] = useState(censusSurveys[0].id),
    [locale, setLocale] = useState<"en-IN" | "hi-IN">("en-IN"),
    [confirmed, setConfirmed] = useState(false),
    [review, setReview] = useState(false);
  const focused = useRef(false);
  const current = useRef(c),
    starting = useRef<AbortController | null>(null),
    stop = useRef<(() => void) | null>(null),
    mounted = useRef(true);
  current.current = c;
  const hi = (c?.session.locale ?? locale) === "hi-IN",
    say = (en: string, hindi: string) => (hi ? hindi : en);
  const base = (id: string) => "/api/conversations/" + id;
  async function json(r: Response) {
    const body = await r.json();
    if (!r.ok) throw new Error(body.error ?? "Request failed");
    return body;
  }
  async function refresh(id: string) {
    const previousId = current.current?.id;
    const next = await json(await fetch(base(id)));
    if (
      mounted.current &&
      current.current?.id === previousId &&
      (!current.current || next.revision >= current.current.revision)
    ) {
      setC(next);
      current.current = next;
    }
    return next as Conversation;
  }
  async function action(
    action: string,
    extra: object = {},
    signal?: AbortSignal,
  ) {
    const saved = current.current;
    if (!saved) return false;
    setBusy(true);
    setError("");
    if (action !== "retryTranslation") setConfirmed(false);
    try {
      const next = await json(
        await fetch(base(saved.id), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action, revision: saved.revision, ...extra }),
          signal,
        }),
      );
      signal?.throwIfAborted();
      setC(next);
      current.current = next;
      return true;
    } catch (e) {
      if (signal) throw e;
      setError((e as Error).message);
      void refresh(saved.id).catch(() => {});
      return false;
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    mounted.current = true;
    const params = new URLSearchParams(location.search);
    setReview(location.pathname === "/review");
    if (params.get("survey")) setSurvey(params.get("survey")!);
    if (params.get("locale") === "hi-IN") setLocale("hi-IN");
    const id =
      params.get("conversation") ?? localStorage.getItem("conversation-id");
    if (id)
      refresh(id)
        .catch(() => localStorage.removeItem("conversation-id"))
        .finally(() => setLoaded(true));
    else setLoaded(true);
    const hidden = () => {
      if (document.hidden) {
        starting.current?.abort();
        stop.current?.();
        stop.current = null;
        setRecording(false);
      }
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      mounted.current = false;
      starting.current?.abort();
      stop.current?.();
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
  useEffect(() => {
    if (!c) return;
    const timer = setInterval(() => {
      if (!document.hidden) void refresh(c.id).catch(() => {});
    }, 2000);
    return () => clearInterval(timer);
  }, [c?.id]);
  useEffect(() => {
    if (!c || c.analysis?.status !== "done" || focused.current) return;
    const encoded = new URLSearchParams(location.search).get("editTarget");
    if (!encoded) return;
    try {
      const t = JSON.parse(encoded) as Target;
      const element = document.getElementById(
        `form-${t.groupId ?? "household"}-${t.recordId ?? "root"}-${t.fieldId}`,
      );
      if (element) {
        element.scrollIntoView({ block: "center" });
        element.focus();
        focused.current = true;
      }
    } catch {}
  }, [c?.id, c?.analysis?.status]);
  const stage = c?.analysis?.status;
  const processing = stage === "queued" || stage === "processing";
  const clips = transcriptClips(c?.clips ?? [], incoming);
  const captured = clips.map((clip) => clip.transcript).join("\n");
  const outputLocale = c ? transcriptLocale(c) : locale;
  const transcript = (
    <ConversationTranscript
      clips={clips}
      locale={outputLocale}
      partial={partial}
      busy={busy}
      onRetry={() => {
        void action("retryTranslation");
      }}
    />
  );
  async function create(signal: AbortSignal) {
    const next = await json(
      await fetch("/api/conversations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ surveyId: survey }),
        signal,
      }),
    );
    signal.throwIfAborted();
    localStorage.setItem("conversation-id", next.id);
    setC(next);
    current.current = next;
    return next as Conversation;
  }
  async function record() {
    if (starting.current) return;
    const request = new AbortController();
    starting.current = request;
    setError("");
    setBusy(true);
    try {
      const cleanup = await startRealtime(
        async (signal) => {
          const session = current.current ?? (await create(signal));
          if (session.state !== "ready") await action("resume", {}, signal);
          return session.id;
        },
        (event) => {
          if (!mounted.current) return;
          if (event.language_code || event.language)
            setDetected(String(event.language_code ?? event.language));
          if (event.event === "transcript.partial")
            setPartial(String(event.text ?? ""));
          if (event.event === "transcript.final") {
            setPartial("");
            if (event.segment) {
              const segment = event.segment as Clip;
              setIncoming((previous) => transcriptClips(previous, [segment]));
            }
          }
          if (event.event === "draft.updated" && current.current)
            void refresh(current.current.id);
          if (event.event === "error") {
            setError(String(event.message));
            stop.current?.();
            setRecording(false);
          }
          if (
            event.event === "session.end" ||
            event.event === "stream.closed"
          ) {
            setConnected(false);
            setRecording(false);
            if (current.current) void refresh(current.current.id);
          }
        },
        { signal: request.signal, onStartup: setStartup },
      );
      if (!mounted.current || request.signal.aborted) {
        cleanup();
        return;
      }
      stop.current = cleanup;
      setReview(false);
      setConnected(true);
      setRecording(true);
    } catch (e) {
      if (mounted.current && !request.signal.aborted) {
        setError((e as Error).message);
        setConnected(false);
      }
    } finally {
      starting.current = null;
      if (mounted.current) {
        setStartup(null);
        setBusy(false);
      }
    }
  }
  const startupMessage =
    startup &&
    {
      permission: say(
        "Allow microphone access in your browser",
        "ब्राउज़र में माइक्रोफ़ोन की अनुमति दें",
      ),
      audio: say("Starting microphone…", "माइक्रोफ़ोन शुरू हो रहा है…"),
      connection: say(
        "Connecting to live transcription…",
        "लाइव ट्रांसक्रिप्शन से जुड़ रहे हैं…",
      ),
    }[startup];
  const cancelStartup = (
    <button className="btn secondary" onClick={() => starting.current?.abort()}>
      {say("Cancel", "रद्द करें")}
    </button>
  );
  function pause() {
    stop.current?.();
    stop.current = null;
    setRecording(false);
  }
  async function finish() {
    if (!c) return;
    setFinishing(true);
    setError("");
    pause();
    try {
      let latest = await refresh(c.id);
      const deadline = Date.now() + 90000;
      while ((latest.streamingUntil ?? 0) > Date.now()) {
        if (Date.now() > deadline)
          throw new Error(
            "Final transcript is still pending. Retry Complete after processing finishes.",
          );
        await new Promise((r) => setTimeout(r, 400));
        latest = await refresh(c.id);
      }
      if ((await audioBuffer.all()).some((f) => f.id === c.id))
        throw new Error(
          "Some audio has not been stored yet. Recover the saved audio before completing.",
        );
      if (
        !latest.clips.some(
          (clip) =>
            clip.hash !== "structured-draft" && !!clip.transcript?.trim(),
        )
      )
        throw new Error("Record a conversation before building the draft.");
      await action("finish", {
        manifest: JSON.parse(
          localStorage.getItem(`audio-manifest-${c.id}`) ?? "{}",
        ),
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setFinishing(false);
    }
  }
  async function recover() {
    if (
      !c ||
      !confirm(
        "Replay saved audio through Sarvam? This consumes provider quota.",
      )
    )
      return;
    setBusy(true);
    try {
      for (const f of (await audioBuffer.all()).filter((f) => f.id === c.id)) {
        await json(
          await fetch(
            `${base(c.id)}/audio?epoch=${f.epoch}&sequence=${f.sequence}`,
            { method: "POST", body: f.audio },
          ),
        );
        await audioBuffer.remove(f.key);
      }
      const epochs = await json(await fetch(base(c.id) + "/audio"));
      const manifest = JSON.parse(
        localStorage.getItem(`audio-manifest-${c.id}`) ?? "{}",
      );
      for (const e of epochs)
        await json(
          await fetch(
            `${base(c.id)}/audio?epoch=${e.epoch}&recover=true&lastSequence=${manifest[e.epoch] ?? e.last_sequence}`,
            { method: "POST" },
          ),
        );
      setError(
        "Audio recovery queued. Wait for its transcript, then tap Complete.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function toReview() {
    if (!c) return;
    window.location.assign(`/review?conversation=${c.id}`);
  }
  function edit(target?: Target) {
    if (!c) return;
    window.location.assign(
      `/interview/conversation?conversation=${c.id}&editTarget=${encodeURIComponent(JSON.stringify(target ?? {}))}`,
    );
  }
  async function commit(
    target: Target,
    input: string,
    state: "captured" | "unknown" | "refused" = "captured",
  ) {
    const saved = current.current;
    if (!saved) return "No draft";
    const field = fieldFor(saved.session, target);
    if (!field) return "Unknown field";
    const ok = await action("answer", { target, value: input, state });
    return ok
      ? null
      : "Could not save this answer. See the message above and retry.";
  }
  function download(format: "json" | "csv") {
    if (!c) return;
    const blob = new Blob(
      [format === "json" ? exportJSON(c.session) : exportCSV(c.session)],
      { type: format === "json" ? "application/json" : "text/csv" },
    );
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = `interview.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }
  async function discardDraft() {
    const saved = current.current;
    if (
      !saved ||
      busy ||
      !confirm(
        say(
          "Delete this draft and its recordings and start over?",
          "यह मसौदा और इसकी रिकॉर्डिंग मिटाकर फिर से शुरू करें?",
        ),
      )
    )
      return;

    setBusy(true);
    setError("");
    const failure = say(
      "Could not delete the draft. Try again.",
      "मसौदा नहीं मिट सका। फिर से कोशिश करें।",
    );
    try {
      const response = await fetch(base(saved.id), { method: "DELETE" });
      if (!response.ok) throw new Error(failure);
      if (localStorage.getItem("conversation-id") === saved.id)
        localStorage.removeItem("conversation-id");
      localStorage.removeItem(`audio-manifest-${saved.id}`);
      const params = new URLSearchParams(location.search);
      const nextSurvey = params.get("survey") || saved.session.definition.id;
      params.set("survey", nextSurvey);
      params.delete("conversation");
      params.delete("editTarget");
      window.history.replaceState(
        null,
        "",
        `/interview/conversation?${params}`,
      );
      current.current = null;
      setC(null);
      setSurvey(nextSurvey);
      setReview(false);
      setConfirmed(false);
      setPartial("");
      setIncoming([]);
      setDetected("Auto");
      focused.current = false;
      if (window.indexedDB) {
        try {
          const frames = await audioBuffer.all();
          await Promise.all(
            frames
              .filter((frame) => frame.id === saved.id)
              .map((frame) => audioBuffer.remove(frame.key)),
          );
        } catch {
          setError(
            say(
              "The draft was deleted. Some recovery audio could not be cleared from this browser.",
              "मसौदा मिटा दिया गया। कुछ रिकवरी ऑडियो इस ब्राउज़र से नहीं मिट सका।",
            ),
          );
        }
      }
    } catch {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  const startOver = c && c.state !== "completed" && (
    <button
      type="button"
      className="btn secondary"
      disabled={busy || connected || !!startup || finishing}
      onClick={discardDraft}
    >
      <RotateCcw size={16} aria-hidden="true" />
      {say("Delete draft and start over", "मसौदा मिटाएँ और फिर शुरू करें")}
    </button>
  );
  const pending =
    c?.clips
      .flatMap((clip) => clip.proposals)
      .filter((p) => p.status === "pending") ?? [];
  if (!loaded)
    return (
      <main className="workspace" aria-busy="true">
        <p role="status">Opening your interview…</p>
      </main>
    );
  const header = (
    <header className="header">
      <Link href="/setup" className="brand">
        <Brand />
      </Link>
      <nav className="header-nav">
        <span className="research-label">
          {say("Conversation Interview", "बातचीत से इंटरव्यू")}
        </span>
      </nav>
      <span className="language-select">
        {say("Automatic language", "भाषा की स्वतः पहचान")} ·{" "}
        {detected === "Auto" ? "Hindi / English" : detected}
      </span>
    </header>
  );
  if (processing || finishing)
    return (
      <div className="app">
        {header}
        <main className="workspace conversation-processing">
          <span className="review-symbol">
            <Sparkles size={32} />
          </span>
          <h1>
            {finishing
              ? say("Saving the last words…", "आखिरी बातें सुरक्षित हो रही हैं…")
              : stage === "queued"
                ? say("Draft preparation queued", "मसौदा तैयार होने की कतार में है")
                : say(
                    "Preparing your interview form…",
                    "आपका फ़ॉर्म तैयार हो रहा है…",
                  )}
          </h1>
          <p role="status">
            {!finishing && stage === "queued"
              ? say(
                  "Your transcript is saved. You can wait for the worker to prepare the draft or enter the answers manually.",
                  "आपका ट्रांसक्रिप्ट सुरक्षित है। आप मसौदा तैयार होने का इंतज़ार कर सकते हैं या जवाब खुद भर सकते हैं।",
                )
              : say(
                  "Matching the completed conversation to the survey, checking data types and finding missing details.",
                  "बातचीत से जवाब मिलाए जा रहे हैं और बाकी जानकारी जाँची जा रही है।",
                )}
          </p>
          {(finishing || stage === "processing") && (
            <progress aria-label="Preparing structured draft" />
          )}
          {!finishing && stage === "queued" && (
            <button
              className="btn secondary"
              disabled={busy}
              onClick={() => void action("manualDraft")}
            >
              {say("Enter answers manually", "जवाब खुद भरें")}
            </button>
          )}
          {startOver}
          {error && <p role="alert">{error}</p>}
          <details open={!finishing && stage === "queued"}>
            <summary>View saved transcript</summary>
            {transcript}
          </details>
        </main>
      </div>
    );
  if (!c || stage !== "done" || c.state === "ready")
    return (
      <div
        className={`voice-stage voice-stage-assisted ${recording ? "mic-is-live" : ""}`}
        lang={c?.session.locale ?? locale}
      >
        <header className="voice-stage-header">
          <span className="brand voice-stage-brand">
            <Brand />
          </span>
          <span className="voice-stage-language">
            {say("Speech", "बोली")} · AUTO{" "}
            {detected !== "Auto" && `(${detected})`}
            {" · "}
            {say("Transcript", "ट्रांसक्रिप्ट")} ·{" "}
            {!clips.length && (!c || c.languageMode === "auto")
              ? say("Detecting…", "पहचान जारी…")
              : outputLocale === "hi-IN"
                ? "हिन्दी"
                : "English"}
          </span>
          <Link className="voice-exit" href="/setup">
            Exit
          </Link>
        </header>
        <div className="voice-stage-progress">
          <span>{say("Conversation", "बातचीत")}</span>
          <span>
            <ShieldCheck size={14} />{" "}
            {say("Audio saved for recovery", "ऑडियो सुरक्षित")}
          </span>
        </div>
        <div className="voice-stage-scroll">
          <div className="voice-stage-content conversation-capture">
            <div className="conversation-microphone-row">
              <div className={`voice-orb ${recording ? "orb-active" : ""}`}>
                <div className="orb-halo" />
                <div className="orb-core">
                  <Mic size={40} />
                </div>
              </div>
              <ConversationPoints
                definition={
                  c?.session.definition ??
                  censusSurveys.find((s) => s.id === survey) ??
                  censusSurveys[0]
                }
                locale={c?.session.locale ?? locale}
                session={c?.session}
              />
            </div>
            <p className="voice-stage-status" role="status">
              {recording
                ? say("Listening to your conversation", "आपकी बातचीत सुन रहे हैं")
                : (startupMessage ??
                  say("Ready when you are", "जब आप तैयार हों"))}
            </p>
            <h1>
              {say("Talk naturally. We’ll listen.", "सहज बातचीत करें। हम सुनेंगे।")}
            </h1>
            <p>
              {say(
                "Ask and answer your questions. Tap Complete when the whole conversation is finished.",
                "अपने सवाल और जवाब पूरे करें। बातचीत खत्म होने पर पूरा करें दबाएँ।",
              )}
            </p>
            {transcript}
            {error && (
              <div className="voice-conflict" role="alert">
                {error}
              </div>
            )}
            {stage === "failed" && (
              <div className="voice-conflict" role="alert">
                <p>
                  We couldn’t prepare the draft: {c?.analysis?.error}. Your
                  transcript is safe.
                </p>
                <button
                  className="btn secondary"
                  onClick={() => action("retryJobs")}
                >
                  Retry extraction
                </button>
                <button
                  className="btn text-btn"
                  onClick={() => action("manualDraft")}
                >
                  Enter missing answers manually
                </button>
              </div>
            )}
            <div className="button-row conversation-controls">
              {recording ? (
                <button className="btn secondary" onClick={pause}>
                  <Pause size={20} />
                  Pause
                </button>
              ) : startup ? (
                cancelStartup
              ) : (
                <button
                  className="voice-main-control"
                  aria-label="Start conversation microphone"
                  disabled={busy || connected}
                  onClick={record}
                >
                  <Mic size={26} />
                  <span>{captured ? "Resume" : "Start microphone"}</span>
                </button>
              )}
              <button
                className="btn primary"
                disabled={busy || !!startup || (!captured && !recording)}
                onClick={finish}
              >
                <Check size={24} />
                {say("Complete conversation", "बातचीत पूरी करें")}
              </button>
            </div>
            {startOver}
            <details className="conversation-recovery">
              <summary>Recording interrupted?</summary>
              <button
                className="btn secondary"
                disabled={connected || busy || !!startup}
                onClick={recover}
              >
                Recover saved audio
              </button>
              <button
                className="btn text-btn"
                disabled={connected || busy || !!startup}
                onClick={() => {
                  if (
                    confirm(
                      "Exclude missing audio and enter its answers manually?",
                    )
                  )
                    void action("excludeRecovery");
                }}
              >
                Resolve missing audio manually
              </button>
            </details>
          </div>
        </div>
      </div>
    );
  const warnings = [...(c.analysis?.warnings ?? [])];
  const legacyReasons = new Map<string, string>();
  const assumptions = c.analysis?.assumptions ?? [];
  if (assumptions.length) {
    // Older drafts saved the field label and explanation as a single string.
    const fields = targets(c.session).filter(
      (target) => answerFor(c.session, target)?.evidence?.source === "sarvam",
    );
    for (const note of assumptions) {
      const matches = fields.flatMap((target) => {
        const field = fieldFor(c.session, target);
        const label =
          field &&
          Object.values(field.label).find((value) =>
            note.startsWith(`${value}: `),
          );
        return label ? [{ target, reason: note.slice(label.length + 2) }] : [];
      });
      if (matches.length === 1)
        legacyReasons.set(JSON.stringify(matches[0].target), matches[0].reason);
      else if (matches.length > 1) warnings.push(note);
    }
  }
  const legacyInference = (target: Target) =>
    legacyReasons.get(JSON.stringify(target));
  const reviewNotes = warnings.length > 0 && (
    <ul className="conversation-review-notes">
      {warnings.map((warning) => (
        <li key={warning}>{warning}</li>
      ))}
    </ul>
  );
  return (
    <div className="app">
      {header}
      <main className="workspace">
        <div className="workspace-top">
          <div className="breadcrumb">
            <span>Enumeration</span>
            <ChevronRight size={13} />
            <strong>{tr(c.session.definition.title, c.session.locale)}</strong>
            <span className="session-id">
              #{c.id.slice(0, 6).toUpperCase()}
            </span>
          </div>
          <span className="save-state">
            <ShieldCheck size={14} />
            Saved securely
          </span>
        </div>
        {error && (
          <div className="inline-alert" role="alert">
            {error}
          </div>
        )}
        {(review || c.state === "completed") && reviewNotes}
        {pending.length > 0 && (
          <section className="review-issues">
            <h2>Confirm changes to existing answers</h2>
            {pending.map((item) => {
              const p = item.proposal,
                target: Target =
                  p.target.kind === "household"
                    ? { fieldId: p.fieldId }
                    : p.target.kind === "record"
                      ? {
                          groupId: p.target.groupId,
                          recordId: p.target.recordId,
                          fieldId: p.fieldId,
                        }
                      : { fieldId: p.fieldId };
              return (
                <div key={item.id}>
                  <p>
                    {fieldFor(c.session, target)?.label[c.session.locale] ??
                      p.fieldId}
                    : {String(p.value)}
                  </p>
                  <q>{p.evidence.map((e) => e.quote).join(" … ")}</q>
                  {item.inferenceReason && (
                    <small className="answer-inference">
                      <strong>{say("Inferred", "अनुमानित")}</strong>
                      {item.inferenceReason}
                    </small>
                  )}
                  <div className="button-row">
                    <button
                      className="btn secondary"
                      disabled={busy}
                      onClick={() =>
                        action("accept", { proposalId: item.id, target })
                      }
                    >
                      Use proposed value
                    </button>
                    <button
                      className="btn text-btn"
                      disabled={busy}
                      onClick={() => action("reject", { proposalId: item.id })}
                    >
                      Keep current answer
                    </button>
                  </div>
                </div>
              );
            })}
          </section>
        )}
        {review || c.state === "completed" ? (
          <SurveyReview
            session={c.session}
            legacyInference={legacyInference}
            confirmed={confirmed}
            onConfirmed={setConfirmed}
            blocked={busy || pending.length > 0}
            onEdit={edit}
            onComplete={() => action("complete", { reviewed: true })}
            onReopen={async () => {
              if (await action("reopen")) edit();
            }}
            onDownload={download}
            onStartOver={() => {
              if (
                confirm(
                  "Start a new interview? This record remains saved until expiry.",
                )
              ) {
                localStorage.removeItem("conversation-id");
                window.location.assign("/setup");
              }
            }}
          />
        ) : (
          <>
            <div className="conversation-draft-hero">
              <div>
                <span className="eyebrow">
                  {say("CONVERSATION DRAFT", "बातचीत का मसौदा")}
                </span>
                <h1>{say("Let’s fill in the gaps", "बाकी जानकारी पूरी करें")}</h1>
                <p>
                  {say(
                    "Review the answers below, fill in anything missing, or continue your conversation.",
                    "नीचे दिए जवाब जाँचें, बाकी जानकारी भरें या बातचीत जारी रखें।",
                  )}
                </p>
              </div>
              <div className="conversation-draft-summary">
                <div>
                  <strong>{progress(c.session).resolved}</strong>
                  <span>{say("answers captured", "जवाब दर्ज")}</span>
                </div>
                <div>
                  <strong>{problems(c.session).length}</strong>
                  <span>{say("need attention", "पर ध्यान दें")}</span>
                </div>
                {startup ? (
                  <>
                    <p role="status">{startupMessage}</p>
                    {cancelStartup}
                  </>
                ) : (
                  <button
                    className="btn secondary"
                    disabled={busy}
                    onClick={record}
                  >
                    <Mic size={18} /> {say("Record more", "और रिकॉर्ड करें")}
                  </button>
                )}
              </div>
            </div>
            <div className="conversation-draft-layout">
              <section className="review-issues conversation-missing">
                <h2>
                  {say(
                    "Still needed from the conversation",
                    "बातचीत में यह जानकारी बाकी है",
                  )}
                </h2>
                <p>
                  {say(
                    "Select a detail to jump to its field.",
                    "फ़ील्ड पर जाने के लिए जानकारी चुनें।",
                  )}
                </p>
                {reviewNotes}
                {problems(c.session)
                  .filter((issue) => issue.target)
                  .slice(0, 8)
                  .map((issue, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        const t = issue.target!;
                        const element = document.getElementById(
                          `form-${t.groupId ?? "household"}-${t.recordId ?? "root"}-${t.fieldId}`,
                        );
                        element?.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                        });
                        element?.focus();
                      }}
                    >
                      {fieldFor(c.session, issue.target!)?.question[
                        c.session.locale
                      ] ?? issue.message}
                      <ChevronRight size={15} />
                    </button>
                  ))}
              </section>
              <div className="conversation-draft-form" inert={busy}>
                <TraditionalForm
                  session={c.session}
                  legacyInference={legacyInference}
                  draftSaved
                  onCommit={commit}
                  onAdd={(groupId) => {
                    void action("addMember", { groupId });
                  }}
                  onRemove={(groupId, recordId) => {
                    void action("removeMember", { groupId, recordId });
                  }}
                  onReview={toReview}
                  beforeReview={startOver}
                />
              </div>
            </div>
          </>
        )}
        {review && startOver}
        <details className="conversation-transcript-details">
          <summary>Transcript and processing evidence</summary>
          {transcript}
        </details>
      </main>
    </div>
  );
}
