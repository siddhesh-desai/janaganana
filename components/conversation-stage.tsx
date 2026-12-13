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
  type Target,
} from "@/lib/engine/session";
import { exportJSON, exportCSV } from "@/lib/engine/export";
import { audioBuffer } from "@/lib/conversation/local-buffer";
import { startRealtime } from "@/lib/conversation/realtime";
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
    const next = await json(await fetch(base(id)));
    if (
      mounted.current &&
      (!current.current || next.revision >= current.current.revision)
    ) {
      setC(next);
      current.current = next;
    }
    return next as Conversation;
  }
  async function action(action: string, extra: object = {}) {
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
        }),
      );
      setC(next);
      current.current = next;
      return true;
    } catch (e) {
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
        stop.current?.();
        stop.current = null;
        setRecording(false);
      }
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      mounted.current = false;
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
  async function create() {
    setBusy(true);
    try {
      const next = await json(
        await fetch("/api/conversations", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            surveyId: survey,
          }),
        }),
      );
      localStorage.setItem("conversation-id", next.id);
      setC(next);
      current.current = next;
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function record() {
    if (!current.current && !(await create())) return;
    if (!current.current) return;
    setError("");
    setBusy(true);
    try {
      if (current.current.state !== "ready" && !(await action("resume")))
        return;
      setReview(false);
      setBusy(true);
      const cleanup = await startRealtime(current.current.id, (event) => {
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
        if (event.event === "session.end" || event.event === "stream.closed") {
          setConnected(false);
          setRecording(false);
          if (current.current) void refresh(current.current.id);
        }
      });
      if (!mounted.current) {
        cleanup();
        return;
      }
      stop.current = cleanup;
      setConnected(true);
      setRecording(true);
    } catch (e) {
      setError((e as Error).message);
      setConnected(false);
    } finally {
      setBusy(false);
    }
  }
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
              : say(
                  "Preparing your interview form…",
                  "आपका फ़ॉर्म तैयार हो रहा है…",
                )}
          </h1>
          <p role="status">
            {say(
              "Matching the completed conversation to the survey, checking data types and finding missing details.",
              "बातचीत से जवाब मिलाए जा रहे हैं और बाकी जानकारी जाँची जा रही है।",
            )}
          </p>
          <progress aria-label="Preparing structured draft" />
          <details>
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
                : say("Ready when you are", "जब आप तैयार हों")}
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
                disabled={busy || (!captured && !recording)}
                onClick={finish}
              >
                <Check size={24} />
                {say("Complete conversation", "बातचीत पूरी करें")}
              </button>
            </div>
            <details className="conversation-recovery">
              <summary>Recording interrupted?</summary>
              <button
                className="btn secondary"
                disabled={connected || busy}
                onClick={recover}
              >
                Recover saved audio
              </button>
              <button
                className="btn text-btn"
                disabled={connected || busy}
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
  const assumptions = c.analysis?.assumptions ?? [],
    warnings = c.analysis?.warnings ?? [];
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
        {(assumptions.length > 0 || warnings.length > 0) && (
          <details className="conversation-assumptions" open>
            <summary>
              {say(
                "Check inferred and missing details",
                "अनुमान और बाकी जानकारी जाँचें",
              )}
            </summary>
            {assumptions.map((x, i) => (
              <p key={"a" + i}>Inferred · {x}</p>
            ))}
            {warnings.map((x, i) => (
              <p key={"w" + i}>{x}</p>
            ))}
          </details>
        )}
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
                <button
                  className="btn secondary"
                  disabled={busy}
                  onClick={record}
                >
                  <Mic size={18} /> {say("Record more", "और रिकॉर्ड करें")}
                </button>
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
                  draftSaved
                  onCommit={commit}
                  onAdd={(groupId) => {
                    void action("addMember", { groupId });
                  }}
                  onRemove={(groupId, recordId) => {
                    void action("removeMember", { groupId, recordId });
                  }}
                  onReview={toReview}
                />
              </div>
            </div>
          </>
        )}
        <details className="conversation-transcript-details">
          <summary>Transcript and processing evidence</summary>
          {transcript}
        </details>
      </main>
    </div>
  );
}
