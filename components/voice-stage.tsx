"use client";

import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Check,
  CheckCheck,
  Keyboard,
  Mic,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { Brand } from "./brand";
import { copy } from "@/lib/i18n";
import { ConfirmationTimer } from "@/lib/confirmation-timer";
import { tr, type FieldDefinition, type Locale } from "@/lib/survey/schema";
import type { VoiceState } from "@/lib/voice-interview";
import { modeDetails, type InterviewMode } from "@/lib/interview-mode";

export type CapturedAnswer = {
  id: string;
  transcript: string;
  values: {
    label: string;
    value: string;
    editable?: boolean;
    inputType?: "text" | "number" | "date";
    min?: number;
    max?: number;
  }[];
};
type Props = {
  locale: Locale;
  mode?: InterviewMode;
  question: string;
  context: string;
  field?: FieldDefinition;
  state: VoiceState;
  running: boolean;
  busy: boolean;
  supported: boolean;
  transcript: string;
  interim: string;
  notice: string;
  captured: CapturedAnswer | null;
  progress: { resolved: number; total: number };
  conflict: boolean;
  onExit: () => void;
  onToggle: () => void;
  onConfirm: () => void;
  onEditCapture: (index: number, input: string) => string | null;
  onRetry: () => void;
  onChoice: (value: string) => void;
  onAnswerStatus: (state: "unknown" | "refused") => void;
  onSubmit: (text: string) => void;
  onAcceptConflict: () => void;
  onKeepConflict: () => void;
  questionVoice: boolean;
  ttsSupported: boolean;
  onQuestionVoice: (enabled: boolean) => void;
};
const strings = {
  "en-IN": {
    title: "Voice interview",
    close: "Back to setup",
    starting: "Opening the microphone…",
    paused: "Interview paused",
    speaking: "Reading the question",
    listening: "Recording answer",
    processing: "Checking your answer",
    captured: "Answer recorded",
    ready: "Ready for your answer",
    options: "Say an option, or tap to choose",
    confirm: "Confirm & next",
    retry: "Try again",
    pause: "Pause",
    resume: "Resume",
    start: "Start voice",
    keyboard: "Type an answer",
    send: "Use answer",
    hint: "Speak naturally. A short pause finishes your answer.",
    countdown: "Continuing in",
    seconds: "s",
    timerPaused: "Countdown paused. Confirm when you’re ready.",
    validated: "Answer checked",
    conflicts: "This answer differs from the record.",
    keep: "Keep earlier answer",
    accept: "Use new answer",
    status: "fields resolved",
    retryHelp: "Say “repeat the question” or “pause” whenever you need.",
    auto: "Advances automatically unless you choose Try again.",
  },
  "mr-IN": {
    title: "आवाजातून मुलाखत",
    close: "सुरुवातीला परत",
    starting: "माइक सुरू होत आहे…",
    paused: "वेळ घ्या",
    speaking: "प्रश्न वाचत आहे",
    listening: "ऐकत आहे",
    processing: "उत्तर तपासत आहे",
    captured: "उत्तर मिळाले",
    ready: "एका वेळी एक प्रश्न",
    options: "पर्याय सांगा किंवा निवडा",
    confirm: "निश्चित करा आणि पुढे",
    retry: "पुन्हा उत्तर द्या",
    pause: "थांबवा",
    resume: "पुढे सुरू करा",
    start: "आवाज सुरू करा",
    keyboard: "उत्तर लिहा",
    send: "उत्तर वापरा",
    hint: "सहज बोला. थोडे थांबल्यावर उत्तर पूर्ण होईल.",
    countdown: "पुढील प्रश्न",
    seconds: "सेकंदात",
    timerPaused: "वेळ थांबवली आहे. तयार झाल्यावर निश्चित करा.",
    validated: "उत्तर तपासले",
    conflicts: "हे उत्तर आधीच्या नोंदीपेक्षा वेगळे आहे.",
    keep: "आधीचे उत्तर ठेवा",
    accept: "नवीन उत्तर वापरा",
    status: "उत्तरे पूर्ण",
    retryHelp: "गरज पडल्यास “पुन्हा विचारा” किंवा “थांबा” म्हणा.",
    auto: "पुन्हा उत्तर देण्याचा पर्याय न निवडल्यास पुढे जाईल.",
  },
  "hi-IN": {
    title: "आवाज़ से साक्षात्कार",
    close: "शुरुआत पर लौटें",
    starting: "माइक शुरू हो रहा है…",
    paused: "अपना समय लें",
    speaking: "सवाल पढ़ रहे हैं",
    listening: "सुन रहे हैं",
    processing: "जवाब जांच रहे हैं",
    captured: "जवाब मिल गया",
    ready: "एक बार में एक सवाल",
    options: "विकल्प कहें या चुनें",
    confirm: "पुष्टि करें और आगे",
    retry: "फिर से जवाब दें",
    pause: "रोकें",
    resume: "जारी रखें",
    start: "आवाज़ शुरू करें",
    keyboard: "जवाब लिखें",
    send: "जवाब उपयोग करें",
    hint: "आराम से बोलें। थोड़ा रुकने पर जवाब पूरा होगा।",
    countdown: "अगला सवाल",
    seconds: "सेकंड में",
    timerPaused: "टाइमर रुका है। तैयार होने पर पुष्टि करें।",
    validated: "जवाब जांचा गया",
    conflicts: "यह जवाब पिछले रिकॉर्ड से अलग है।",
    keep: "पिछला जवाब रखें",
    accept: "नया जवाब उपयोग करें",
    status: "उत्तर पूरे",
    retryHelp: "ज़रूरत पर “फिर से पूछिए” या “रुको” कहें।",
    auto: "फिर से जवाब देने का विकल्प न चुनने पर आगे बढ़ेगा।",
  },
};

export function VoiceStage(props: Props) {
  const { locale, state, running, captured } = props;
  const c = strings[locale];
  const assisted = props.mode === "assisted",
    micOn = state === "listening" || state === "hearing",
    hearing = state === "hearing";
  const [seconds, setSeconds] = useState(2);
  const [autoProgress, setAutoProgress] = useState(0);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const [editingValue, setEditingValue] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [editError, setEditError] = useState("");
  const editActive = useRef(false);
  const editInput = useRef<HTMLInputElement>(null);
  const typedInput = useRef<HTMLInputElement>(null);
  const confirmationTimer = useRef(new ConfirmationTimer());
  const confirming = running && editingValue === null;
  const editCopy =
    locale === "mr-IN"
      ? {
          edit: "बदला",
          save: "जतन करा आणि पुढे",
          cancel: "रद्द करा",
          hint: "शब्दलेखन बदलण्यासाठी उत्तरावर टॅप करा.",
          paused: "उत्तर बदलताना स्वयंचलित निश्चिती थांबवली आहे.",
        }
      : locale === "hi-IN"
        ? {
            edit: "बदलें",
            save: "सहेजें और आगे",
            cancel: "रद्द करें",
            hint: "वर्तनी सुधारने के लिए जवाब पर टैप करें।",
            paused: "जवाब बदलते समय स्वतः पुष्टि रुकी है।",
          }
        : {
            edit: "Edit",
            save: "Save & next",
            cancel: "Cancel",
            hint: "Tap a captured answer to fix its spelling or value.",
            paused: "Auto-confirm paused while you edit.",
          };
  const root = useRef<HTMLElement>(null);
  const confirm = useRef(props.onConfirm);
  confirm.current = props.onConfirm;
  const exit = useRef(props.onExit);
  exit.current = props.onExit;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    root.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  useEffect(() => {
    setSeconds(2);
    setAutoProgress(0);
    editActive.current = false;
    setEditingValue(null);
    setEditError("");
  }, [captured?.id]);
  useEffect(() => {
    if (!captured || !running || editingValue !== null) return;
    const timer = confirmationTimer.current;
    timer.start(
      setSeconds,
      () => {
        if (!document.hidden && !editActive.current) confirm.current();
      },
      setAutoProgress,
    );
    return () => timer.cancel();
  }, [captured?.id, running, editingValue]);
  useEffect(() => {
    setDraft("");
    setTyping(false);
  }, [props.question, captured?.id]);
  useEffect(() => {
    if (editingValue !== null) {
      editInput.current?.focus();
      editInput.current?.select();
    }
  }, [editingValue]);
  useEffect(() => {
    if (typing && !captured) typedInput.current?.focus();
  }, [typing, captured?.id]);
  function beginEdit(index: number) {
    if (!captured?.values[index].editable) return;
    confirmationTimer.current.cancel();
    editActive.current = true;
    setEditingValue(index);
    setEditDraft(captured.values[index].value);
    setEditError("");
  }
  function cancelEdit() {
    editActive.current = false;
    setEditingValue(null);
    setEditError("");
  }
  function saveEdit() {
    if (editingValue === null) return;
    const error = props.onEditCapture(editingValue, editDraft);
    if (error) {
      setEditError(error);
      return;
    }
    cancelEdit();
  }
  const mode = captured
    ? "captured"
    : state === "speaking"
      ? "speaking"
      : state === "starting"
        ? "starting"
        : micOn
          ? "listening"
          : props.busy
            ? "processing"
            : running
              ? "ready"
              : "paused";
  const status = hearing
    ? locale === "mr-IN"
      ? "तुमचे उत्तर ऐकू येत आहे"
      : locale === "hi-IN"
        ? "आपका जवाब सुनाई दे रहा है"
        : "I can hear your answer"
    : c[mode];
  return (
    <section
      className={`voice-stage voice-stage-${mode} ${micOn ? "mic-is-live" : ""} ${hearing ? "voice-is-hearing" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-stage-title"
      tabIndex={-1}
      ref={root}
      lang={locale}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          if (editingValue !== null) cancelEdit();
          else exit.current();
        }
        if (event.key === "Tab") {
          const elements = root.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled), input, textarea",
          );
          if (!elements?.length) return;
          const first = elements[0],
            last = elements[elements.length - 1];
          if (
            event.shiftKey &&
            (document.activeElement === first ||
              document.activeElement === root.current)
          ) {
            event.preventDefault();
            last.focus();
          } else if (
            !event.shiftKey &&
            (document.activeElement === last ||
              document.activeElement === root.current)
          ) {
            event.preventDefault();
            first.focus();
          }
        }
      }}
    >
      <header className="voice-stage-header">
        <span className="brand voice-stage-brand" aria-label="Janaganana">
          <Brand />
        </span>
        <span className="voice-stage-language">
          {locale === "mr-IN"
            ? "मराठी"
            : locale === "hi-IN"
              ? "हिन्दी"
              : "English"}
        </span>
        <button
          className="voice-exit"
          onClick={props.onExit}
          aria-label={c.close}
        >
          <X size={21} />
        </button>
      </header>
      <div className="voice-stage-progress">
        <span>
          {props.progress.resolved} / {props.progress.total} {c.status}
        </span>
        <progress
          max={props.progress.total || 1}
          value={props.progress.resolved}
          aria-label={c.status}
        />
      </div>
      <div className="voice-stage-scroll">
        <div className="voice-stage-content">
          <div
            className={`voice-orb ${state === "speaking" || micOn ? "orb-active" : ""}`}
            aria-hidden="true"
          >
            <div className="orb-halo" />
            <div className="orb-core">
              {captured ? <Check size={40} /> : <AudioLines size={43} />}
            </div>
            <div className="orb-satellite" />
          </div>
          <p className="voice-stage-status" role="status" aria-live="polite">
            {status}
          </p>
          {micOn && (
            <span className="voice-mic-state">
              <Mic size={13} />
              {hearing ? "Hearing speech" : "Microphone on"}
            </span>
          )}
          <p className="voice-stage-person">{props.context || c.title}</p>
          <h1 id="voice-stage-title">{props.question}</h1>
          {!captured && (
            <div className="voice-flow-description">
              <span>{tr(modeDetails[props.mode ?? "self"].title, locale)}</span>
              {assisted && (
                <p>
                  Read the question, or ask it aloud. Tap the microphone when
                  the respondent is ready. Tap again to finish.
                </p>
              )}
            </div>
          )}
          {captured ? (
            <div className="voice-capture-card">
              <div className="voice-capture-label">
                <CheckCheck size={16} />
                {c.validated}
              </div>
              {captured.values.length === 1 && captured.values[0].editable ? (
                <button
                  type="button"
                  className="voice-transcript-edit"
                  aria-label={`${editCopy.edit} captured answer`}
                  onClick={() => beginEdit(0)}
                >
                  <q className="voice-captured-transcript">
                    {captured.transcript}
                  </q>
                  <Pencil size={15} />
                </button>
              ) : (
                <q className="voice-captured-transcript">
                  {captured.transcript}
                </q>
              )}
              <div className="voice-captured-values">
                {captured.values.map((answer, index) => (
                  <div key={index}>
                    {answer.editable ? (
                      <button
                        type="button"
                        className="captured-value-edit"
                        onClick={() => beginEdit(index)}
                        aria-label={`${editCopy.edit} ${answer.label}`}
                      >
                        <span>{answer.label}</span>
                        <strong>{answer.value}</strong>
                        <Pencil size={13} />
                      </button>
                    ) : (
                      <>
                        <span>{answer.label}</span>
                        <strong>{answer.value}</strong>
                      </>
                    )}
                  </div>
                ))}
              </div>
              {editingValue === null ? (
                <p className="captured-edit-hint">
                  {captured.values.some((answer) => answer.editable)
                    ? editCopy.hint
                    : ""}
                </p>
              ) : (
                <form
                  className="captured-inline-edit"
                  onSubmit={(event) => {
                    event.preventDefault();
                    saveEdit();
                  }}
                >
                  <label htmlFor="captured-edit-input">
                    {editCopy.edit} {captured.values[editingValue].label}
                  </label>
                  <input
                    id="captured-edit-input"
                    ref={editInput}
                    type={captured.values[editingValue].inputType ?? "text"}
                    value={editDraft}
                    maxLength={200}
                    min={captured.values[editingValue].min}
                    max={captured.values[editingValue].max}
                    step={
                      captured.values[editingValue].inputType === "number"
                        ? 1
                        : undefined
                    }
                    onChange={(event) => setEditDraft(event.target.value)}
                    aria-invalid={!!editError}
                    aria-describedby={
                      editError ? "captured-edit-error" : undefined
                    }
                  />
                  {editError && (
                    <p id="captured-edit-error" role="alert">
                      {editError}
                    </p>
                  )}
                  <p>{editCopy.paused}</p>
                </form>
              )}
            </div>
          ) : (
            <>
              {props.field?.type === "select" && !props.conflict && (
                <div className="voice-option-area">
                  <p>{c.options}</p>
                  <div className="voice-option-pills">
                    {props.field.options.map((option) => (
                      <button
                        key={option.value}
                        disabled={props.busy}
                        onClick={() => props.onChoice(option.value)}
                      >
                        {tr(option.label, locale)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {(props.transcript || props.interim) && (
                <p className="voice-live-transcript">
                  “{props.transcript} <span>{props.interim}</span>”
                </p>
              )}
              {props.conflict && (
                <div className="voice-conflict">
                  <strong>{c.conflicts}</strong>
                  <p>{props.notice}</p>
                  <div className="button-row">
                    <button
                      className="btn primary"
                      onClick={props.onAcceptConflict}
                    >
                      {c.accept}
                    </button>
                    <button
                      className="btn secondary"
                      onClick={props.onKeepConflict}
                    >
                      {c.keep}
                    </button>
                  </div>
                </div>
              )}
              {!props.conflict && props.notice && (
                <p className="voice-stage-notice" role="status">
                  {props.notice}
                </p>
              )}
              {typing && (
                <form
                  className="voice-type-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    props.onSubmit(draft);
                  }}
                >
                  <label className="sr-only" htmlFor="voice-stage-answer">
                    {c.keyboard}
                  </label>
                  <input
                    id="voice-stage-answer"
                    ref={typedInput}
                    autoFocus
                    maxLength={4000}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder={c.keyboard}
                  />
                  <button
                    className="btn primary"
                    disabled={!draft.trim() || props.busy}
                  >
                    {c.send}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
      <footer className="voice-stage-footer">
        <p>
          {captured
            ? editingValue !== null
              ? editCopy.paused
              : running
                ? c.auto
                : c.timerPaused
            : running
              ? c.hint
              : assisted
                ? "Tap the mic to start an answer. You control each recording."
                : c.retryHelp}
        </p>
        {captured ? (
          <div className="voice-pending-footer">
            <div
              className={`auto-confirm-progress ${confirming ? "" : "is-paused"}`}
            >
              <div>
                <span>
                  {locale === "mr-IN"
                    ? "स्वयंचलित उत्तर निश्चिती"
                    : locale === "hi-IN"
                      ? "जवाब की स्वतः पुष्टि"
                      : "Auto-confirm answer"}
                </span>
                <span>
                  {confirming
                    ? `${seconds}${locale === "en-IN" ? "s" : " " + c.seconds}`
                    : c.pause}
                </span>
              </div>
              <progress
                max={100}
                value={autoProgress * 100}
                aria-label={
                  locale === "mr-IN"
                    ? "स्वयंचलित उत्तर निश्चिती"
                    : locale === "hi-IN"
                      ? "जवाब की स्वतः पुष्टि"
                      : "Auto-confirm answer"
                }
                aria-valuetext={
                  confirming
                    ? `${seconds} ${c.seconds}`
                    : editingValue !== null
                      ? editCopy.paused
                      : c.timerPaused
                }
              />
            </div>
            <div className="voice-confirm-actions">
              <button
                className="btn primary"
                disabled={
                  props.busy || (editingValue !== null && !editDraft.trim())
                }
                onClick={editingValue !== null ? saveEdit : props.onConfirm}
              >
                <CheckCheck size={18} />
                {editingValue !== null ? editCopy.save : c.confirm}
              </button>
              <button
                className="btn secondary"
                onClick={editingValue !== null ? cancelEdit : props.onRetry}
              >
                <RotateCcw size={16} />
                {editingValue !== null ? editCopy.cancel : c.retry}
              </button>
              <button
                className="voice-tool"
                onClick={props.onToggle}
                disabled={props.busy || (!props.supported && !running)}
                aria-label={running ? c.pause : c.resume}
              >
                {running ? <Pause size={20} /> : <Play size={20} />}
              </button>
            </div>
          </div>
        ) : (
          <div className="voice-stage-controls">
            <button
              className="voice-tool"
              disabled={props.busy || !!captured || props.conflict}
              onClick={() => {
                if (running) props.onToggle();
                setTyping((value) => !value);
              }}
              aria-label={c.keyboard}
            >
              <Keyboard size={22} />
            </button>
            <button
              className={`voice-main-control ${running ? "is-running" : ""} ${micOn ? "mic-is-live" : ""}`}
              onClick={props.onToggle}
              disabled={
                props.busy || props.conflict || (!props.supported && !running)
              }
              aria-label={
                assisted
                  ? micOn
                    ? "Finish answer"
                    : running
                      ? "Cancel microphone"
                      : "Start answer"
                  : running
                    ? c.pause
                    : c.resume
              }
            >
              {assisted ? (
                micOn ? (
                  <Square size={24} fill="currentColor" />
                ) : (
                  <Mic size={25} />
                )
              ) : running ? (
                <Pause size={25} fill="currentColor" />
              ) : (
                <Play size={25} fill="currentColor" />
              )}
            </button>
            <button
              className="voice-tool"
              disabled={props.busy || !!captured || props.conflict}
              onClick={props.onRetry}
              aria-label={c.retry}
            >
              <RotateCcw size={21} />
            </button>
          </div>
        )}
        {!captured && !props.conflict && props.field?.allowUnknown && (
          <div
            className="voice-answer-status"
            role="group"
            aria-label={tr(props.field.label, locale)}
          >
            <button
              type="button"
              disabled={props.busy}
              onClick={() => props.onAnswerStatus("unknown")}
            >
              {copy(locale).unknown}
            </button>
            <button
              type="button"
              disabled={props.busy}
              onClick={() => props.onAnswerStatus("refused")}
            >
              {copy(locale).declined}
            </button>
          </div>
        )}
      </footer>
    </section>
  );
}
