"use client";

import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Mic,
  Square,
  Check,
  CheckCheck,
  ChevronRight,
  ChevronDown,
  Plus,
  Undo2,
  Pencil,
  X,
  Download,
  ShieldCheck,
  Languages,
  FileCheck2,
  Users,
  Sparkles,
  Play,
  CircleHelp,
  Trash2,
  Volume2,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
  Keyboard,
  BookOpen,
} from "lucide-react";
import { householdSurvey } from "@/lib/survey/household";
import {
  tr,
  type Locale,
  type FieldDefinition,
  type SurveyDefinition,
} from "@/lib/survey/schema";
import {
  createSession,
  addRecord,
  removeRecord,
  prepareRepeatRecords,
  answerFor,
  fieldFor,
  applyTurn,
  undo,
  complete,
  reopen,
  progress,
  problems,
  targets,
  displayValue,
  newId,
  type Session,
  type Target,
  type Patch,
  type InputSource,
} from "@/lib/engine/session";
import { ruleProvider } from "@/lib/engine/extract";
import { exportJSON, exportCSV } from "@/lib/engine/export";
import { clearDraft, loadDraft, saveDraft } from "@/lib/storage";
import { copy, languageNames } from "@/lib/i18n";
import { speechConstructor, type Recognition } from "@/lib/voice";
import {
  browserSpeaker,
  VoiceInterview,
  type VoiceState,
} from "@/lib/voice-interview";
import { demoAnswers } from "@/fixtures/demo";
import { VoiceStage, type CapturedAnswer } from "./voice-stage";
import { editCapturedValue } from "@/lib/engine/edit-captured";
import { VoiceSetup } from "./voice-setup";
import { TraditionalForm } from "./traditional-form";
import {
  interviewModes,
  modeDetails,
  retryLead,
  type InterviewMode,
} from "@/lib/interview-mode";
import { supportedLocales } from "@/lib/supported-locales";
import { FeedbackAudio } from "@/lib/feedback-audio";
import {
  interviewCommand,
  retryPrompt,
  RetryBudget,
  spokenQuestion,
} from "@/lib/interview-dialogue";

import {
  useSurveyNavigation,
  phaseForPath,
  interviewPath,
  type Phase,
} from "@/lib/survey-navigation";
type PendingConflict = {
  patches: Patch[];
  transcript: string;
  source: InputSource;
  revision: number;
};
const sameTarget = (a: Target | null, b: Target) =>
  a?.groupId === b.groupId &&
  a?.recordId === b.recordId &&
  a?.fieldId === b.fieldId;
type PendingCapture = CapturedAnswer & {
  baseRevision: number;
  target: Target;
  after: Session;
  patches: Patch[];
};

export function SurveyApp({
  definition = householdSurvey,
}: {
  definition?: SurveyDefinition;
}) {
  const { path, navigate } = useSurveyNavigation();
  const phase = phaseForPath(path);
  const internalDestination = useRef<string | null>(null);
  const [locale, setLocale] = useState<Locale>("en-IN");
  const [mode, setMode] = useState<InterviewMode>("self");
  const [feedback] = useState(() => new FeedbackAudio());
  const [session, setSession] = useState<Session | null>(null);
  const [active, setActive] = useState<Target>({ fieldId: "memberCount" });
  const [loaded, setLoaded] = useState(false);
  const [guide, setGuide] = useState(false);
  const [replay, setReplay] = useState(false);
  const [text, setText] = useState("");
  const [interim, setInterim] = useState("");
  const [inputSource, setInputSource] = useState<InputSource>("dictation");
  const [notice, setNotice] = useState("");
  const [storageError, setStorageError] = useState("");
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [questionVoice, setQuestionVoice] = useState(true);
  const [handsFree, setHandsFree] = useState(false);
  const [voiceView, setVoiceView] = useState(false);
  const [pendingCapture, setPendingCapture] = useState<PendingCapture | null>(
    null,
  );
  const pendingCaptureRef = useRef<PendingCapture | null>(null);
  const currentSession = useRef(session);
  currentSession.current = session;
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const voiceInterview = useRef<VoiceInterview | null>(null);
  const automaticAnswer = useRef<(text: string) => Promise<boolean>>(
    async () => false,
  );
  const automaticRetry = useRef<() => void>(() => {});
  const retryBudget = useRef(new RetryBudget());
  const [retrySequence, setRetrySequence] = useState(0);
  const [retryPrefix, setRetryPrefix] = useState("");
  const [retryInputOnly, setRetryInputOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<PendingConflict | null>(null);
  const [editing, setEditing] = useState<Target | null>(null);
  const [editValue, setEditValue] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [evidence, setEvidence] = useState<Target | null>(null);
  const [resetAsked, setResetAsked] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const locked = useRef(false);
  const captureGeneration = useRef(0);
  const c = copy(locale);

  function go(to: string, replace = false) {
    if (phaseForPath(to) !== "interview") {
      captureGeneration.current++;
      pendingCaptureRef.current = null;
      setPendingCapture(null);
      setEditing(null);
      setConflict(null);
      pauseVoice();
      setVoiceView(false);
    }
    if (window.location.pathname !== to) internalDestination.current = to;
    navigate(to, replace);
  }
  function setPhase(next: Phase) {
    const saved = currentSession.current;
    if (next === "interview") {
      setVoiceView(!replay && saved?.mode !== "form");
      setHandsFree(false);
    }
    go(
      next === "setup"
        ? "/setup"
        : next === "review"
          ? saved?.completed
            ? "/complete"
            : "/review"
          : replay
            ? "/demo"
            : interviewPath(saved?.mode ?? mode),
    );
  }
  useEffect(() => {
    if (!loaded) return;
    // UI transitions prepared the session and audio state in the initiating gesture.
    if (internalDestination.current === path) {
      internalDestination.current = null;
      return;
    }
    internalDestination.current = null;
    // Direct visits, refresh and browser history never activate audio automatically.
    captureGeneration.current++;
    pauseVoice();
    cancelManualCapture();
    pendingCaptureRef.current = null;
    setPendingCapture(null);
    setEditing(null);
    setConflict(null);
    setEvidence(null);
    setResetAsked(false);
    setText("");
    setInterim("");
    setConfirmed(false);
    setRetryInputOnly(false);
    setRetryPrefix("");
    retryBudget.current.reset();
    const saved = currentSession.current;
    if (phase !== "setup" && !saved) {
      setNotice(
        "Start an interview first. There is no saved draft on this device.",
      );
      go("/setup", true);
      return;
    }
    if (saved && phase !== "setup") {
      setMode(saved.mode);
      setLocale(saved.locale);
      setQuestionVoice(saved.mode === "self");
      setReplay(path === "/demo");
      setGuide(path === "/demo");
      setActive(
        nextTarget(saved, { fieldId: saved.definition.fields[0]?.id ?? "" }),
      );
      if (saved.completed && path !== "/complete") {
        go("/complete", true);
        return;
      }
      if (!saved.completed && path === "/complete") {
        go("/review", true);
        return;
      }
      if (
        phase === "interview" &&
        path !== "/demo" &&
        path !== interviewPath(saved.mode)
      ) {
        navigate(interviewPath(saved.mode), true);
        return;
      }
    }
    setVoiceView(
      phase === "interview" && path !== "/demo" && saved?.mode !== "form",
    );
    // Path changes restore a page; ordinary answers keep their active turn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, path]);

  useEffect(() => {
    const title =
      path === "/complete"
        ? "Record submitted"
        : path === "/demo"
          ? "Sample replay"
          : phase === "setup"
            ? "Set up your interview"
            : phase === "review"
              ? "Review your answers"
              : "Interview";
    document.title = `${title} · VaaniSetu`;
  }, [path, phase]);

  useEffect(() => {
    setSupported(!!speechConstructor() && window.isSecureContext);
    const speaker = browserSpeaker();
    setTtsSupported(!!speaker);
    if (!speaker) setQuestionVoice(false);
    voiceInterview.current = new VoiceInterview(
      speaker,
      () => {
        const Constructor = speechConstructor();
        if (!Constructor || !window.isSecureContext)
          throw new Error("Speech unavailable");
        return new Constructor();
      },
      {
        state: (state) => {
          setVoiceState(state);
          setListening(state === "listening" || state === "hearing");
        },
        transcript: (final, interim) => {
          setText(final);
          setInterim(interim);
          setInputSource("browser");
        },
        answer: (answer) => {
          setInterim("");
          void automaticAnswer.current(answer).then((ok) => {
            if (!ok) setHandsFree(false);
          });
        },
        error: (message) => {
          feedback.play("error");
          setHandsFree(false);
          setInterim("");
          setNotice(message);
        },
        retry: () => {
          feedback.play("error");
          automaticRetry.current();
        },
        ready: () => feedback.play("ready"),
        speech: () => feedback.play("heard"),
      },
    );
    const onVisibility = () => {
      if (document.hidden) {
        setHandsFree(false);
        voiceInterview.current?.stop();
        recognition.current?.abort();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    try {
      const saved = loadDraft();
      if (saved) {
        setSession(saved);
        setLocale(saved.locale);
        setMode(saved.mode);
        setQuestionVoice(saved.mode === "self" && !!speaker);
      }
    } catch {
      setStorageError(
        "A saved draft could not be opened. Start a new interview or clear the saved session.",
      );
    }
    setLoaded(true);
    return () => {
      captureGeneration.current++;
      document.removeEventListener("visibilitychange", onVisibility);
      voiceInterview.current?.stop();
      recognition.current?.abort();
      feedback.close();
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  useEffect(() => {
    if (!loaded || !session) return;
    try {
      saveDraft(session);
      setStorageError("");
    } catch {
      setStorageError(
        "Your browser couldn’t save this draft. Keep this tab open until you export the record.",
      );
    }
  }, [loaded, session]);
  useEffect(() => {
    setConfirmed(false);
  }, [session?.revision]);

  const moveTo = (target: Target) => {
    if (listening || busy) return;
    setActive(target);
    setText("");
    setInterim("");
    setConflict(null);
    setEvidence(null);
    setNotice("");
    retryBudget.current.reset();
    setRetryPrefix("");
  };
  const start = (sample: boolean) => {
    recognition.current?.abort();
    feedback.unlock();
    const next = createSession(definition, locale, sample ? "form" : mode);
    setSession(next);
    currentSession.current = next;
    go(sample ? "/demo" : interviewPath(mode));
    setReplay(sample);
    setGuide(sample);
    setActive({ fieldId: definition.fields[0]?.id ?? "" });
    setNotice("");
    setText("");
    setConflict(null);
    retryBudget.current.reset();
    setRetryPrefix("");
    setRetryInputOnly(false);
    setQuestionVoice(mode === "self");
    setVoiceView(!sample && mode !== "form");
    setHandsFree(!sample && mode === "self");
  };
  function resumeSession() {
    if (!session) return;
    feedback.unlock();
    setMode(session.mode);
    setLocale(session.locale);
    setQuestionVoice(session.mode === "self");
    setActive(
      nextTarget(session, { fieldId: session.definition.fields[0]?.id ?? "" }),
    );
    setReplay(false);
    setNotice("");
    const ready =
      session.completed ||
      !targets(session).some((t) => answerFor(session, t)?.state === "missing");
    go(
      session.completed
        ? "/complete"
        : ready
          ? "/review"
          : interviewPath(session.mode),
    );
    setVoiceView(!ready && session.mode !== "form");
    setHandsFree(!ready && session.mode === "self");
  }
  function nextTarget(next: Session, current: Target): Target {
    const list = targets(next);
    const sameRecordMissing = list.find(
      (t) =>
        t.groupId === current.groupId &&
        t.recordId === current.recordId &&
        answerFor(next, t)?.state === "missing",
    );
    return (
      sameRecordMissing ??
      list.find((t) => answerFor(next, t)?.state === "missing") ??
      current
    );
  }
  async function processAnswer(
    raw: string,
    source: InputSource,
    automatic = false,
  ): Promise<boolean> {
    if (
      !session ||
      locked.current ||
      pendingCaptureRef.current ||
      (listening && !automatic) ||
      session.completed
    )
      return false;
    locked.current = true;
    setBusy(true);
    setConflict(null);
    const generation = captureGeneration.current;
    try {
      const command = interviewCommand(raw);
      if (command === "pause") {
        pauseVoice();
        setNotice("Interview paused. Your answers are safe.");
        return false;
      }
      if (command) {
        if (command === "retry") {
          retryCapture();
          return true;
        }
        return requestRetry(command === "options" ? "options" : "repeat");
      }
      const extracted = await ruleProvider.extract({
        session,
        active,
        transcript: raw,
      });
      if (generation !== captureGeneration.current) return false;
      if (!extracted.patches.length) {
        feedback.play("error");
        return requestRetry("unclear", extracted.clarification);
      }
      const result = applyTurn(session, {
        id: newId(),
        revision: session.revision,
        transcript: raw,
        source,
        patches: extracted.patches,
      });
      if (result.errors.length) {
        feedback.play("error");
        return requestRetry("invalid", result.errors.join(" "));
      }
      if (result.conflicts.length) {
        feedback.play("error");
        setConflict({
          patches: extracted.patches,
          transcript: raw,
          source,
          revision: session.revision,
        });
        setNotice(
          "This differs from an earlier answer. Review the proposed change below.",
        );
        return false;
      }
      const prepared = prepareRepeatRecords(result.session);
      if (voiceView && source === "browser") {
        stageCapture(prepared, raw, extracted.patches);
        return true;
      }
      acceptValidated(prepared, active);
      setText("");
      retryBudget.current.reset();
      setRetryPrefix("");
      setNotice(
        `${extracted.patches.length} ${extracted.patches.length === 1 ? "field updated" : "fields updated"}. ${problems(result.session).length === 0 ? c.allDone : "You’re making progress."}`,
      );
      return true;
    } catch {
      setNotice(
        "This answer couldn’t be processed. Your record is safe. Please retry or edit the field.",
      );
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    automaticAnswer.current = (raw) => processAnswer(raw, "browser", true);
    automaticRetry.current = () => {
      requestRetry("silence");
    };
  });
  useEffect(() => {
    if (
      !handsFree ||
      !session ||
      phase !== "interview" ||
      replay ||
      editing ||
      resetAsked ||
      conflict ||
      pendingCapture ||
      session.completed
    ) {
      voiceInterview.current?.stop();
      return;
    }
    const field = fieldFor(session, active);
    if (!field) {
      setHandsFree(false);
      return;
    }
    let context = "";
    if (active.groupId && active.recordId) {
      const group = session.definition.groups.find(
        (g) => g.id === active.groupId,
      )!;
      const records = session.data.groups[group.id];
      const index = records.findIndex((r) => r.id === active.recordId);
      context = `${records[index]?.answers[group.displayField]?.value ?? `${tr(group.singular, locale)} ${index + 1}`}. `;
    }
    const timer = setTimeout(() => {
      setText("");
      setInterim("");
      voiceInterview.current?.ask(
        retryInputOnly
          ? mode === "self"
            ? retryPrefix || tr(retryLead, locale)
            : ""
          : `${retryPrefix ? retryPrefix + " " : ""}${spokenQuestion(field, locale, context)}`,
        locale,
        true,
        mode === "self" && questionVoice,
      );
    }, 650);
    return () => {
      clearTimeout(timer);
      voiceInterview.current?.stop();
    };
    // A new revision/question starts the next turn; transcript/state updates never restart capture.
  }, [
    handsFree,
    phase,
    session?.revision,
    active,
    locale,
    replay,
    editing,
    resetAsked,
    conflict,
    retrySequence,
    pendingCapture?.id,
    questionVoice,
    retryInputOnly,
    mode,
  ]);

  function stageCapture(after: Session, transcript: string, patches: Patch[]) {
    if (!session) return;
    voiceInterview.current?.stop();
    cancelManualCapture();
    const capture: PendingCapture = {
      id: newId(),
      transcript,
      baseRevision: session.revision,
      target: active,
      after,
      patches,
      values: patches.map((patch) => {
        const field = fieldFor(after, patch.target)!;
        return {
          label: tr(field.label, locale),
          value: displayValue(field, answerFor(after, patch.target)!, locale),
          editable: field.type !== "select" && patch.state === "captured",
          inputType: field.type === "integer" ? "number" : "text",
          min: field.min,
          max: field.max,
        };
      }),
    };
    pendingCaptureRef.current = capture;
    setPendingCapture(capture);
    feedback.play("success");
    retryBudget.current.reset();
    setRetryPrefix("");
    setText("");
    setInterim("");
    setNotice(
      "Answer checked. Confirm now, or continue automatically in three seconds.",
    );
  }
  function confirmCapture() {
    const capture = pendingCaptureRef.current;
    if (!capture) return;
    pendingCaptureRef.current = null;
    setPendingCapture(null);
    if (currentSession.current?.revision !== capture.baseRevision) {
      pauseVoice();
      setNotice("The record changed. Please answer this question again.");
      return;
    }
    acceptValidated(capture.after, capture.target, false);
    setNotice("Answer accepted. Moving to the next question.");
  }
  function acceptValidated(after: Session, target: Target, cue = true) {
    if (cue) feedback.play("success");
    setRetryInputOnly(false);
    setRetryPrefix("");
    retryBudget.current.reset();
    if (mode === "assisted") setHandsFree(false);
    setSession(after);
    currentSession.current = after;
    setActive(nextTarget(after, target));
    if (
      voiceView &&
      !targets(after).some((t) => answerFor(after, t)?.state === "missing")
    ) {
      pauseVoice();
      setVoiceView(false);
      setPhase("review");
    }
  }
  function editPendingCapture(index: number, input: string): string | null {
    const capture = pendingCaptureRef.current;
    if (!capture || !capture.patches[index])
      return "This answer is no longer available. Please retry.";
    if (currentSession.current?.revision !== capture.baseRevision)
      return "The record changed. Please answer again.";
    const result = editCapturedValue(
      capture.after,
      capture.patches[index].target,
      input,
    );
    if (result.error) return result.error;
    pendingCaptureRef.current = { ...capture, after: result.session };
    confirmCapture();
    feedback.play("success");
    return null;
  }
  function retryCapture() {
    const capture = pendingCaptureRef.current;
    pendingCaptureRef.current = null;
    setPendingCapture(null);
    if (capture) setActive(capture.target);
    retryBudget.current.reset();
    setRetryInputOnly(true);
    setRetryPrefix(tr(retryLead, locale));
    setRetrySequence((value) => value + 1);
    setText("");
    setInterim("");
    setNotice(
      "Let’s answer this question again. The previous record has not changed.",
    );
    if (supported && (!questionVoice || ttsSupported)) setHandsFree(true);
  }
  function toggleHandsFree() {
    if (handsFree) {
      pauseVoice();
      setNotice("Paused. Resume whenever you’re ready.");
      return;
    }
    retryBudget.current.reset();
    setRetryPrefix("");
    setRetryInputOnly(false);
    feedback.unlock();
    setVoiceView(true);
    setHandsFree(true);
    setNotice("");
  }
  function exitVoiceView() {
    captureGeneration.current++;
    pauseVoice();
    confirmCapture();
    setVoiceView(false);
    setPhase("setup");
  }
  function resolveConflict(accept: boolean) {
    if (!session || !conflict) return;
    if (!accept) {
      setConflict(null);
      setNotice("Earlier answers kept. Resume when ready.");
      return;
    }
    const patches = conflict.patches.map((patch) => ({
      ...patch,
      correction: true,
    }));
    const result = applyTurn(session, {
      id: newId(),
      revision: conflict.revision,
      transcript: conflict.transcript,
      source: conflict.source,
      patches,
    });
    if (result.errors.length) {
      setConflict(null);
      setNotice(result.errors.join(" "));
      return;
    }
    setConflict(null);
    acceptValidated(prepareRepeatRecords(result.session), active);
    setText("");
    setNotice("Correction saved with its previous value.");
  }

  function requestRetry(
    reason: Parameters<typeof retryPrompt>[1],
    detail?: string,
  ): boolean {
    if (!session) return false;
    const prompt = retryPrompt(locale, reason);
    setInterim("");
    setNotice(`${prompt}${detail ? " " + detail : ""}`);
    if (handsFree) {
      if (
        !retryBudget.current.next(`${session.id}:${JSON.stringify(active)}`)
      ) {
        pauseVoice();
        setNotice(
          `${prompt} Hands-free mode paused after two retries. Select an option, edit the answer, or restart hands-free mode.`,
        );
        return false;
      }
      setRetryPrefix(prompt);
      setRetryInputOnly(reason !== "repeat" && reason !== "options");
      setRetrySequence((value) => value + 1);
      return true;
    }
    recognition.current?.abort();
    const field = fieldFor(session, active);
    if (field && questionVoice)
      voiceInterview.current?.ask(
        `${prompt} ${spokenQuestion(field, locale)}`,
        locale,
        false,
      );
    return false;
  }

  function pauseVoice() {
    setHandsFree(false);
    voiceInterview.current?.stop();
    setInterim("");
  }
  function assistedMicControl() {
    if (mode === "assisted" && listening && !pendingCapture) {
      voiceInterview.current?.finishAnswer();
      return;
    }
    toggleHandsFree();
  }
  function saveFormAnswer(
    target: Target,
    input: string,
    state: "captured" | "unknown" | "refused" = "captured",
  ): string | null {
    const before = currentSession.current;
    if (!before || before.completed) return "Reopen the record before editing.";
    const field = fieldFor(before, target);
    if (!field) return "Unknown field.";
    const value =
      state !== "captured"
        ? null
        : field.type === "integer"
          ? input.trim()
            ? Number(input)
            : NaN
          : input.trim();
    const quote =
      state !== "captured"
        ? state
        : (field.options.find((option) => option.value === value)?.label[
            locale
          ] ?? input.trim());
    const result = applyTurn(before, {
      id: newId(),
      revision: before.revision,
      transcript: quote,
      source: "manual",
      patches: [{ target, value, state, correction: true, quote }],
    });
    if (result.errors.length) {
      feedback.play("error");
      return result.errors.join(" ");
    }
    const next = prepareRepeatRecords(result.session);
    currentSession.current = next;
    setSession(next);
    feedback.play("success");
    return null;
  }
  function readQuestion() {
    if (!session) return;
    pauseVoice();
    recognition.current?.abort();
    const field = fieldFor(session, active);
    if (field)
      voiceInterview.current?.ask(spokenQuestion(field, locale), locale, false);
  }
  function cancelManualCapture() {
    const instance = recognition.current;
    recognition.current = null;
    if (instance) {
      instance.onresult = null;
      instance.onend = null;
      instance.onerror = null;
      instance.abort();
    }
    setListening(false);
  }
  function selectChoice(value: string) {
    if (
      !session ||
      locked.current ||
      pendingCaptureRef.current ||
      session.completed ||
      conflict
    )
      return;
    const field = fieldFor(session, active);
    const option = field?.options.find((option) => option.value === value);
    if (!field || !option) return;
    // Tapping a choice interrupts playback/capture before applying exactly one manual answer.
    voiceInterview.current?.stop();
    cancelManualCapture();
    const label = tr(option.label, locale);
    const result = applyTurn(session, {
      id: newId(),
      revision: session.revision,
      transcript: label,
      source: "manual",
      patches: [
        {
          target: active,
          value,
          state: "captured",
          correction: false,
          quote: label,
        },
      ],
    });
    if (result.conflicts.length) {
      setHandsFree(false);
      setConflict({
        patches: [
          {
            target: active,
            value,
            state: "captured",
            correction: false,
            quote: label,
          },
        ],
        transcript: label,
        source: "manual",
        revision: session.revision,
      });
      setNotice(
        "This differs from the earlier answer. Please confirm the change.",
      );
      return;
    }
    if (result.errors.length) {
      setHandsFree(false);
      setNotice(result.errors.join(" "));
      return;
    }
    retryBudget.current.reset();
    setRetryPrefix("");
    setText("");
    setInterim("");
    setInputSource("manual");
    acceptValidated(result.session, active);
    setNotice(`Selected: ${label}.`);
  }
  function toggleMic() {
    if (handsFree || voiceState === "speaking") {
      pauseVoice();
      return;
    }
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Constructor = speechConstructor();
    if (!Constructor || !window.isSecureContext) {
      setNotice(
        "Microphone recognition isn’t available here. Try Chrome on HTTPS or localhost, or use the answer box.",
      );
      return;
    }
    const instance = new Constructor();
    recognition.current = instance;
    instance.lang = locale;
    instance.interimResults = true;
    instance.continuous = false;
    let finalText = "";
    instance.onresult = (event) => {
      let preview = "";
      finalText = "";
      for (let i = 0; i < event.results.length; i++) {
        if (event.results[i].isFinal)
          finalText += (finalText ? " " : "") + event.results[i][0].transcript;
        else preview += event.results[i][0].transcript;
      }
      setInterim(preview);
      if (finalText) {
        setText(finalText);
        setInputSource("browser");
      }
    };
    instance.onerror = (event) => {
      setNotice(
        event.error === "not-allowed"
          ? "Microphone access was denied. Allow it in browser settings, or type/dictate your answer below."
          : `Speech recognition: ${event.error}. Your record is safe; retry or use the answer box.`,
      );
      setListening(false);
      setInterim("");
    };
    instance.onend = () => {
      setListening(false);
      setInterim("");
      if (finalText)
        setNotice(
          "Speech captured. Check the transcript, then use this answer.",
        );
    };
    try {
      setText("");
      setNotice("");
      instance.start();
      setListening(true);
    } catch {
      setNotice(
        "The microphone couldn’t start. Please retry or use the answer box.",
      );
      setListening(false);
    }
  }
  function newMember(groupId: string) {
    if (!session) return;
    const base = currentSession.current ?? session;
    const next = addRecord(base, groupId),
      record = next.data.groups[groupId].at(-1),
      group = next.definition.groups.find((g) => g.id === groupId)!;
    if (next === session || !record) {
      setNotice("This survey’s record limit has been reached.");
      return;
    }
    currentSession.current = next;
    setSession(next);
    moveTo({ groupId, recordId: record.id, fieldId: group.fields[0].id });
  }
  function beginEdit(target: Target) {
    if (!session || listening || busy) return;
    pauseVoice();
    setNotice("");
    setEditing(target);
    setEditValue(String(answerFor(session, target)?.value ?? ""));
  }
  function saveEdit(state: "captured" | "unknown" | "refused" = "captured") {
    if (!session || !editing) return;
    const field = fieldFor(session, editing)!;
    const value =
      state !== "captured"
        ? null
        : field.type === "integer"
          ? editValue.trim() === ""
            ? NaN
            : Number(editValue)
          : editValue.trim();
    const label =
      state === "captured"
        ? (field.options.find((o) => o.value === value)?.label[locale] ??
          String(value))
        : state;
    const result = applyTurn(session, {
      id: newId(),
      revision: session.revision,
      transcript: label,
      source: "manual",
      patches: [
        { target: editing, value, state, correction: true, quote: label },
      ],
    });
    if (result.errors.length) {
      setNotice(result.errors.join(" "));
      return;
    }
    setSession(prepareRepeatRecords(result.session));
    setEditing(null);
    setNotice(
      "Answer saved. The previous value remains in the change history.",
    );
  }
  function download(format: "json" | "csv") {
    if (!session) return;
    const blob = new Blob(
      [format === "json" ? exportJSON(session) : exportCSV(session)],
      {
        type:
          format === "json"
            ? "application/json;charset=utf-8"
            : "text/csv;charset=utf-8",
      },
    );
    const url = URL.createObjectURL(blob),
      anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `vaanisetu-${session.id.slice(0, 8)}.${format}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function reset() {
    captureGeneration.current++;
    pauseVoice();
    pendingCaptureRef.current = null;
    setPendingCapture(null);
    setVoiceView(false);
    recognition.current?.abort();
    try {
      clearDraft();
    } catch {
      setStorageError(
        "Saved data could not be cleared. Clear this site’s storage in your browser settings.",
      );
      return;
    }
    setSession(null);
    setPhase("setup");
    setText("");
    setNotice("");
    setResetAsked(false);
    setConflict(null);
    setEditing(null);
    setEvidence(null);
    setListening(false);
    setStorageError("");
    setConfirmed(false);
  }
  const stats = session ? progress(session) : { resolved: 0, total: 1 };
  const issues = session ? problems(session) : [];
  const activeField = session ? fieldFor(session, active) : undefined;
  const recordName = (groupId: string, recordId: string) => {
    const group = session!.definition.groups.find((g) => g.id === groupId)!;
    const list = session!.data.groups[groupId],
      index = list.findIndex((r) => r.id === recordId);
    return String(
      list[index]?.answers[group.displayField]?.value ??
        `${tr(group.singular, locale)} ${index + 1}`,
    );
  };
  function fieldRow(field: FieldDefinition, target: Target, compact = false) {
    const answer = answerFor(session!, target)!;
    return (
      <div
        key={field.id}
        className={`answer-row ${sameTarget(active, target) && phase === "interview" ? "selected" : ""} ${answer.state === "missing" ? "unanswered" : "answered"}`}
      >
        <button
          className="answer-content"
          disabled={listening || busy}
          onClick={() =>
            phase === "interview"
              ? moveTo(target)
              : setEvidence(sameTarget(evidence, target) ? null : target)
          }
        >
          <span className="answer-label">{tr(field.label, locale)}</span>
          <span className="answer-value">
            {answer.state === "missing"
              ? c.missing
              : displayValue(field, answer, locale)}
          </span>
        </button>
        {answer.state !== "missing" && (
          <Check size={15} className="answer-check" aria-label="Captured" />
        )}
        {!session!.completed && (
          <button
            className="icon-btn small"
            aria-label={`${c.edit}: ${tr(field.label, locale)}`}
            onClick={() => beginEdit(target)}
            disabled={listening || busy}
          >
            <Pencil size={14} />
          </button>
        )}
        {!compact && answer.evidence && (
          <button
            className="icon-btn small evidence-btn"
            aria-label={`${c.evidence}: ${tr(field.label, locale)}`}
            onClick={() =>
              setEvidence(sameTarget(evidence, target) ? null : target)
            }
          >
            <BookOpen size={14} />
          </button>
        )}
        {sameTarget(evidence, target) && answer.evidence && (
          <div className="evidence">
            <span>
              {answer.evidence.source} · {c.evidence}
            </span>
            <q>{answer.evidence.quote}</q>
          </div>
        )}
      </div>
    );
  }

  if (!loaded || (phase !== "setup" && !session)) {
    return (
      <main id="main" className="workspace" aria-busy="true">
        <p role="status">Opening your interview…</p>
      </main>
    );
  }

  return (
    <div className="app" lang={locale}>
      <div inert={voiceView}>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <header className="header">
          <a
            className="brand"
            href="/setup"
            aria-label="VaaniSetu home"
            onClick={(event) => {
              if (
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                event.button === 0
              ) {
                event.preventDefault();
                setPhase("setup");
              }
            }}
          >
            <span className="brand-mark">
              <AudioLines size={24} />
            </span>
            <span>
              vaani<span className="brand-light">setu</span>
              <span className="brand-period">.</span>
            </span>
          </a>
          <nav className="header-nav" aria-label="Main">
            <span className="research-label">
              A bridge between voices & records
            </span>
            <span className="prototype">Research prototype</span>
          </nav>
          <label className="language-select">
            <Languages size={17} />
            <span className="sr-only">{c.language}</span>
            <select
              value={locale}
              disabled={listening || busy || (!!session && phase !== "setup")}
              onChange={(e) => setLocale(e.target.value as Locale)}
            >
              {supportedLocales.map((key) => (
                <option key={key} value={key}>
                  {languageNames[key]}
                </option>
              ))}
            </select>
            <ChevronDown size={13} />
          </label>
        </header>

        {phase === "setup" ? (
          <main id="main" className="setup-main">
            <div className="setup-intro">
              <span className="eyebrow">
                <span className="tiny-wave">
                  <AudioLines size={15} />
                </span>{" "}
                INDIA SPEAKS. EVERY VOICE COUNTS.
              </span>
              <h1>
                Good conversations.
                <br />
                <span>Better records.</span>
              </h1>
              <p className="hero-description">
                Less typing. More listening.
                <br />
                Turn everyday conversations into clear, reviewable survey
                records—in the language that feels like home.
              </p>
              <div className="benefit-list">
                <span>
                  <Languages size={17} /> 2 interview languages
                </span>
                <span>
                  <ShieldCheck size={17} /> Every answer, traceable
                </span>
              </div>
              <div
                className="conversation-art"
                aria-label="Illustration of speech becoming a structured record"
              >
                <div className="art-quote">
                  <span className="art-avatar">
                    <Volume2 size={20} />
                  </span>
                  <div>
                    <span className="art-caption">
                      A CONVERSATION IN MARATHI
                    </span>
                    <p>
                      “माझं नाव रमेश पाटील,
                      <br />
                      वय बेचाळीस वर्षे…”
                    </p>
                  </div>
                  <span className="quote-decoration">”</span>
                </div>
                <div className="bridge-line">
                  <span />
                  <AudioLines size={22} />
                  <span />
                </div>
                <div className="art-record">
                  <div className="art-record-icon">
                    <FileCheck2 size={24} />
                  </div>
                  <div>
                    <strong>Ramesh Patil</strong>
                    <span>Age 42 · Ready to review</span>
                  </div>
                  <span className="art-check">
                    <Check size={18} />
                  </span>
                </div>
                <span className="art-note">
                  Illustration · fictional example
                </span>
              </div>
              <p className="design-credit">
                Thoughtfully built for fieldwork. Inspired by{" "}
                <a
                  href="https://www.ux4g.gov.in/"
                  target="_blank"
                  rel="noreferrer"
                >
                  UX4G
                </a>
                .
              </p>
            </div>
            <section className="setup-card" aria-labelledby="setup-title">
              <div className="setup-card-top">
                <span className="step-label">LET’S GET STARTED</span>
                <span className="pill soft">
                  <Sparkles size={13} /> Voice first
                </span>
              </div>
              <h2 id="setup-title">{c.welcome}</h2>
              <p>{c.setupHint}</p>
              <div className="survey-choice">
                <span className="choice-icon">
                  <Users size={22} />
                </span>
                <div>
                  <strong>{tr(definition.title, locale)}</strong>
                  <span>Census-inspired · Demo subset</span>
                </div>
                <CheckCircle2 size={20} />
              </div>
              <fieldset className="mode-options">
                <legend>How would you like to complete this survey?</legend>
                {interviewModes.map((value) => (
                  <label
                    className={mode === value ? "selected" : ""}
                    key={value}
                  >
                    <input
                      type="radio"
                      name="interview-mode"
                      value={value}
                      checked={mode === value}
                      onChange={() => setMode(value)}
                    />
                    <span className="mode-choice-icon">
                      {value === "self" ? (
                        <Volume2 size={19} />
                      ) : value === "assisted" ? (
                        <Mic size={19} />
                      ) : (
                        <FileCheck2 size={19} />
                      )}
                    </span>
                    <span>
                      <strong>{tr(modeDetails[value].title, locale)}</strong>
                      <small>
                        {tr(modeDetails[value].description, locale)}
                      </small>
                    </span>
                    <CheckCircle2 size={18} />
                  </label>
                ))}
              </fieldset>
              <fieldset className="language-options">
                <legend>{c.language}</legend>
                {supportedLocales.map((lang) => (
                  <label key={lang} className={locale === lang ? "chosen" : ""}>
                    <input
                      type="radio"
                      name="locale"
                      value={lang}
                      checked={locale === lang}
                      onChange={() => setLocale(lang)}
                    />
                    <strong>{languageNames[lang]}</strong>
                    <span>{lang === "hi-IN" ? "Hindi" : "English"}</span>
                  </label>
                ))}
              </fieldset>
              {mode === "self" && (
                <VoiceSetup locale={locale} onReady={setTtsSupported} />
              )}
              {mode !== "form" &&
                (!supported || (mode === "self" && !ttsSupported)) && (
                  <p className="mode-availability">
                    {mode === "self"
                      ? "Self voice needs speech recognition and question playback in this browser."
                      : "Voice capture is not available in this browser."}{" "}
                    You can always use Form entry.
                  </p>
                )}
              <div className="availability">
                <ShieldCheck size={17} />
                <span>{c.noKey}</span>
              </div>
              {notice && (
                <div className="inline-alert" role="status">
                  {notice}
                </div>
              )}
              {storageError && (
                <div className="inline-alert" role="alert">
                  {storageError}
                </div>
              )}
              <button
                className="btn primary full large"
                onClick={() => start(false)}
                disabled={
                  mode !== "form" &&
                  (!supported || (mode === "self" && !ttsSupported))
                }
              >
                {mode === "form" ? <FileCheck2 size={19} /> : <Mic size={19} />}
                {mode === "form" ? "Start form" : c.start}
              </button>
              {loaded && session && (
                <button
                  className="btn secondary full resume"
                  onClick={resumeSession}
                >
                  {c.resume} · {progress(session).resolved} answers saved
                </button>
              )}
              <button className="btn text-btn full" onClick={() => start(true)}>
                <Play size={15} />
                {c.sample}
                <span className="secondary-text">No microphone needed</span>
              </button>
              <p className="privacy-note">
                <ShieldCheck size={13} />
                {c.privacy}
              </p>
            </section>
            <div className="setup-bottom">
              <span>
                <Check size={15} /> Speak naturally
              </span>
              <span>
                <Check size={15} /> Review every detail
              </span>
              <span>
                <Check size={15} /> Leave with a usable record
              </span>
            </div>
          </main>
        ) : (
          session && (
            <main id="main" className="workspace">
              <div className="workspace-top">
                <div className="breadcrumb">
                  <span>Workspace</span>
                  <ChevronRight size={13} />
                  <strong>{tr(session.definition.title, locale)}</strong>
                  <span className="session-id">
                    #{session.id.slice(0, 6).toUpperCase()}
                  </span>
                </div>
                <button
                  className="btn text-btn clear-btn"
                  onClick={() => setResetAsked(true)}
                  disabled={listening || busy}
                >
                  <RotateCcw size={14} />
                  {c.clear}
                </button>
              </div>
              <div className="journey">
                <nav className="journey-steps" aria-label="Interview steps">
                  <button
                    type="button"
                    className="done"
                    onClick={() => setPhase("setup")}
                  >
                    <span>
                      <Check size={12} />
                    </span>
                    Set up
                  </button>
                  <i />
                  <button
                    type="button"
                    className={phase === "interview" ? "current" : "done"}
                    aria-current={phase === "interview" ? "step" : undefined}
                    disabled={session.completed}
                    onClick={() => setPhase("interview")}
                  >
                    <span>
                      {phase === "review" ? (
                        <Check size={12} />
                      ) : (
                        <AudioLines size={13} />
                      )}
                    </span>
                    {c.interview}
                  </button>
                  <i />
                  <button
                    type="button"
                    className={phase === "review" ? "current" : ""}
                    aria-current={phase === "review" ? "step" : undefined}
                    onClick={() => setPhase("review")}
                  >
                    <span>
                      <FileCheck2 size={13} />
                    </span>
                    {c.review}
                  </button>
                </nav>
                <span className="save-state">
                  <ShieldCheck size={13} />
                  {storageError ? "Draft not saved" : c.saved}
                </span>
              </div>
              {storageError && (
                <div className="inline-alert" role="alert">
                  {storageError}
                </div>
              )}
              {replay && (
                <div className="replay-banner">
                  <Play size={17} />
                  <span>
                    <strong>Sample replay</strong> · Synthetic transcript
                    examples. This is not live speech.
                  </span>
                </div>
              )}

              {phase === "interview" ? (
                mode === "form" && !replay ? (
                  <TraditionalForm
                    session={session}
                    onCommit={saveFormAnswer}
                    onAdd={newMember}
                    onRemove={(groupId, id) => {
                      const next = removeRecord(
                        currentSession.current ?? session,
                        groupId,
                        id,
                      );
                      currentSession.current = next;
                      setSession(next);
                    }}
                    onReview={() => {
                      setPhase("review");
                      setNotice("");
                    }}
                  />
                ) : (
                  <>
                    <div className="workspace-heading">
                      <div>
                        <span className="eyebrow">
                          ONE HOUSEHOLD. EVERY VOICE.
                        </span>
                        <h1>Make room for the conversation.</h1>
                        <p>
                          Ask a question. Capture the answer. We’ll keep the
                          details together.
                        </p>
                      </div>
                      <span className="pill lavender">
                        <AudioLines size={14} />
                        {replay ? c.sample : c.live}
                      </span>
                    </div>
                    <div className="workspace-grid">
                      <section
                        className="conversation-panel"
                        aria-label="Interview controls"
                      >
                        <div className="question-card">
                          <div className="question-card-head">
                            <span className="section-kicker">
                              <span className="question-icon">
                                <CircleHelp size={15} />
                              </span>
                              {c.next}
                            </span>
                            <span className="question-count">
                              {stats.resolved + 1 > stats.total
                                ? stats.total
                                : stats.resolved + 1}{" "}
                              / {stats.total}
                            </span>
                          </div>
                          <div className="active-person">
                            <span className="person-dot" />
                            {active.groupId && active.recordId
                              ? recordName(active.groupId, active.recordId)
                              : "Household details"}
                          </div>
                          <h2>
                            {activeField
                              ? tr(activeField.question, locale)
                              : issues.length === 0
                                ? c.allDone
                                : c.question}
                          </h2>
                          <p className="question-hint">
                            {issues.length === 0
                              ? "You can still correct an answer, or continue to review."
                              : "Speak a direct answer, or include several details with their labels."}
                          </p>
                          {activeField?.type === "select" && (
                            <fieldset className="spoken-choices">
                              <legend>
                                {tr(activeField.label, locale)} ·{" "}
                                {locale === "mr-IN"
                                  ? "पर्याय निवडा"
                                  : locale === "hi-IN"
                                    ? "विकल्प चुनें"
                                    : "Choose an answer"}
                              </legend>
                              <p>
                                {locale === "mr-IN"
                                  ? "पर्यायाचे नाव किंवा क्रमांक सांगा, किंवा खाली निवडा."
                                  : locale === "hi-IN"
                                    ? "विकल्प का नाम या नंबर कहें, या नीचे चुनें।"
                                    : "Say the option name or number, or tap a choice."}
                              </p>
                              <div className="choice-grid">
                                {activeField.options.map((option, index) => (
                                  <button
                                    key={option.value}
                                    type="button"
                                    aria-pressed={
                                      answerFor(session, active)?.value ===
                                      option.value
                                    }
                                    disabled={
                                      busy || !!conflict || session.completed
                                    }
                                    onClick={() => selectChoice(option.value)}
                                  >
                                    <span>{index + 1}</span>
                                    <strong>{tr(option.label, locale)}</strong>
                                    {answerFor(session, active)?.value ===
                                      option.value && <Check size={16} />}
                                  </button>
                                ))}
                              </div>
                            </fieldset>
                          )}
                          {!replay && (
                            <div className="hands-free-controls">
                              <div className="button-row">
                                <button
                                  className={`btn ${handsFree ? "secondary" : "primary"}`}
                                  disabled={
                                    !supported ||
                                    (questionVoice && !ttsSupported) ||
                                    busy ||
                                    (!!conflict && !handsFree) ||
                                    (listening && !handsFree) ||
                                    (!issues.length && !handsFree)
                                  }
                                  aria-pressed={handsFree}
                                  onClick={toggleHandsFree}
                                >
                                  {handsFree ? (
                                    <Square size={15} />
                                  ) : (
                                    <Volume2 size={17} />
                                  )}
                                  {handsFree
                                    ? "Pause hands-free"
                                    : "Start hands-free"}
                                </button>
                                <button
                                  className="btn text-btn"
                                  onClick={
                                    voiceState === "speaking"
                                      ? pauseVoice
                                      : readQuestion
                                  }
                                  disabled={
                                    !ttsSupported ||
                                    listening ||
                                    busy ||
                                    handsFree
                                  }
                                >
                                  <Volume2 size={15} />
                                  {voiceState === "speaking"
                                    ? "Stop playback"
                                    : "Read question"}
                                </button>
                                <label className="question-voice-setting">
                                  <input
                                    type="checkbox"
                                    checked={questionVoice}
                                    disabled={
                                      !ttsSupported ||
                                      listening ||
                                      busy ||
                                      handsFree
                                    }
                                    onChange={(event) =>
                                      setQuestionVoice(event.target.checked)
                                    }
                                  />
                                  <span>Read questions aloud</span>
                                </label>
                              </div>
                              <p role="status" aria-live="polite">
                                {voiceState === "speaking"
                                  ? "Reading the question… Your microphone is off."
                                  : handsFree && listening
                                    ? "Your turn. Answer naturally; a pause ends the turn automatically."
                                    : handsFree && busy
                                      ? "Saving your answer…"
                                      : handsFree
                                        ? "Preparing the next question…"
                                        : questionVoice
                                          ? "Reads each question, listens after playback, and saves your answer automatically."
                                          : "Question voice is off. Read and answer directly, or have an interviewer ask the on-screen question."}
                              </p>
                              {!ttsSupported && (
                                <p>
                                  Question playback is unavailable in this
                                  browser. Manual input still works.
                                </p>
                              )}
                            </div>
                          )}
                          <p className="voice-command-help">
                            {locale === "mr-IN"
                              ? "“पुन्हा विचारा”, “पर्याय सांगा” किंवा “थांबा” असे सांगू शकता."
                              : locale === "hi-IN"
                                ? "आप “फिर से पूछिए”, “विकल्प बताइए” या “रुको” कह सकते हैं।"
                                : "You can say “repeat the question”, “read the options”, “let me try again”, or “pause”."}
                          </p>
                          {issues.length === 0 && (
                            <div className="ready-card">
                              <CheckCheck size={22} />
                              <span>Every detail has a place.</span>
                              <button
                                className="btn primary"
                                onClick={() => {
                                  setPhase("review");
                                  setNotice("");
                                }}
                              >
                                Continue to review
                              </button>
                            </div>
                          )}
                          <div
                            className={`voice-zone ${listening ? "is-listening" : ""}`}
                          >
                            <div className="waveform" aria-hidden="true">
                              {Array.from({ length: 23 }, (_, i) => (
                                <i
                                  key={i}
                                  style={
                                    {
                                      "--bar": `${12 + ((i * 17 + 7) % 36)}px`,
                                      "--delay": `${i * 50}ms`,
                                    } as React.CSSProperties
                                  }
                                />
                              ))}
                            </div>
                            <button
                              className={`mic-button ${listening ? "recording" : ""}`}
                              onClick={toggleMic}
                              disabled={busy || replay || !supported}
                              aria-label={
                                handsFree
                                  ? "Pause hands-free microphone"
                                  : voiceState === "speaking"
                                    ? "Stop question playback"
                                    : listening
                                      ? c.stop
                                      : c.listen
                              }
                              aria-pressed={listening}
                            >
                              {listening ||
                              handsFree ||
                              voiceState === "speaking" ? (
                                <Square size={25} fill="currentColor" />
                              ) : (
                                <Mic size={30} />
                              )}
                            </button>
                            <strong>
                              {voiceState === "speaking"
                                ? "Reading the question…"
                                : listening
                                  ? c.listening
                                  : c.ready}
                            </strong>
                            <span>
                              {replay
                                ? "Use a labelled sample answer below"
                                : handsFree
                                  ? "Listening starts after the question. Tap to pause."
                                  : supported
                                    ? "Tap to speak. Tap again to finish."
                                    : "Use the answer box · speech unavailable in this browser"}
                            </span>
                          </div>
                          <div className="input-divider">
                            <span />
                            {c.transcript}
                            <span />
                          </div>
                          <label className="sr-only" htmlFor="answer-input">
                            {c.transcript}
                          </label>
                          <textarea
                            id="answer-input"
                            value={
                              listening && interim ? text + " " + interim : text
                            }
                            disabled={
                              listening ||
                              busy ||
                              handsFree ||
                              voiceState === "speaking"
                            }
                            maxLength={4000}
                            placeholder={
                              activeField?.placeholder ??
                              "Speak, dictate, or type a direct answer…"
                            }
                            onChange={(e) => {
                              setText(e.target.value);
                              setInputSource("dictation");
                            }}
                            onKeyDown={(e) => {
                              if (
                                (e.ctrlKey || e.metaKey) &&
                                e.key === "Enter"
                              ) {
                                e.preventDefault();
                                void processAnswer(
                                  text,
                                  replay ? "replay" : inputSource,
                                );
                              }
                            }}
                          />
                          <div className="answer-source">
                            Input source:{" "}
                            {replay || inputSource === "replay"
                              ? "Sample replay"
                              : inputSource === "browser"
                                ? "Browser microphone"
                                : inputSource === "manual"
                                  ? "Selected on screen"
                                  : "Dictation / typed text"}
                          </div>
                          <div className="answer-actions">
                            <span>
                              <Keyboard size={13} /> Ctrl / ⌘ + Enter
                            </span>
                            <button
                              className="btn primary"
                              disabled={
                                !text.trim() ||
                                listening ||
                                busy ||
                                handsFree ||
                                voiceState === "speaking"
                              }
                              onClick={() =>
                                void processAnswer(
                                  text,
                                  replay ? "replay" : inputSource,
                                )
                              }
                            >
                              {busy ? "Processing…" : c.process}
                              <Check size={16} />
                            </button>
                          </div>
                        </div>
                        <div
                          className="feedback"
                          role="status"
                          aria-live="polite"
                        >
                          {notice ? (
                            <>
                              <CheckCircle2 size={18} />
                              <span>{notice}</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck size={18} />
                              <span>
                                Nothing is guessed. You stay in control of every
                                answer.
                              </span>
                            </>
                          )}
                        </div>
                        {conflict && (
                          <div className="conflict-card" role="alert">
                            <h3>
                              <AlertCircle size={18} /> Let’s check this change
                            </h3>
                            {conflict.patches
                              .filter((p) => {
                                const a = answerFor(session, p.target);
                                return (
                                  a?.state !== "missing" && a?.value !== p.value
                                );
                              })
                              .map((p) => (
                                <p key={JSON.stringify(p.target)}>
                                  <strong>
                                    {tr(
                                      fieldFor(session, p.target)!.label,
                                      locale,
                                    )}
                                  </strong>
                                  :{" "}
                                  {String(answerFor(session, p.target)?.value)}{" "}
                                  <ChevronRight size={13} /> {String(p.value)}
                                </p>
                              ))}
                            <div className="button-row">
                              <button
                                className="btn primary"
                                onClick={() => resolveConflict(true)}
                              >
                                Confirm changes
                              </button>
                              <button
                                className="btn secondary"
                                onClick={() => resolveConflict(false)}
                              >
                                Keep earlier answers
                              </button>
                            </div>
                          </div>
                        )}
                        <button
                          className="guide-toggle"
                          aria-expanded={guide}
                          onClick={() => setGuide(!guide)}
                        >
                          <Sparkles size={16} />
                          {guide ? c.hideGuide : c.guided}
                          <ChevronDown size={15} />
                        </button>
                        {guide && (
                          <div className="guide-card">
                            <span className="section-kicker">
                              {c.exampleLabel}
                            </span>
                            <p>
                              Speak one of these examples, or adapt the names
                              and ages. Answer the household size first; member
                              slots appear automatically.
                            </p>
                            {demoAnswers[locale].map((answer, i) => (
                              <button
                                className="example-answer"
                                key={i}
                                disabled={listening || busy}
                                onClick={() => {
                                  setText(answer);
                                  setInputSource("replay");
                                  setNotice(
                                    "Sample text inserted. This answer will be labelled as sample replay.",
                                  );
                                }}
                              >
                                <span>{answer}</span>
                                <Play size={14} />
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="provider-strip">
                          <span>
                            <Mic size={13} />
                            {replay
                              ? c.sample
                              : supported
                                ? c.microphone
                                : c.text}
                          </span>
                          <span>
                            <ShieldCheck size={13} />
                            {c.local}
                          </span>
                        </div>
                      </section>
                      <aside
                        className="record-panel"
                        aria-label="Live survey record"
                      >
                        <div className="record-heading">
                          <div>
                            <span className="section-kicker">LIVE RECORD</span>
                            <h2>{c.record}</h2>
                          </div>
                          <div className="record-icon">
                            <FileCheck2 size={22} />
                          </div>
                        </div>
                        <div className="progress-card">
                          <div>
                            <span>{c.progress}</span>
                            <strong>
                              {stats.resolved}
                              <span> / {stats.total}</span>
                            </strong>
                          </div>
                          <progress
                            value={stats.resolved}
                            max={stats.total || 1}
                            aria-label={c.resolved}
                          />
                          <p>
                            {stats.resolved} {c.resolved} ·{" "}
                            {issues.length
                              ? `${issues.length} ${c.remaining}`
                              : "Ready to review"}
                          </p>
                        </div>
                        <div className="root-fields">
                          {session.definition.fields.map((field) =>
                            fieldRow(field, { fieldId: field.id }),
                          )}
                        </div>
                        {session.definition.groups.map((group) => (
                          <div className="member-group" key={group.id}>
                            <div className="group-heading">
                              <h3>
                                <Users size={16} />
                                {tr(group.label, locale)}
                              </h3>
                              <span>
                                {session.data.groups[group.id].length}
                              </span>
                            </div>
                            {session.data.groups[group.id].length === 0 && (
                              <div className="empty-members">
                                <span className="empty-icon">
                                  <Users size={24} />
                                </span>
                                <strong>Every member has a story.</strong>
                                <p>
                                  Capture the household size to create member
                                  slots, or add a member here.
                                </p>
                              </div>
                            )}
                            {session.data.groups[group.id].map(
                              (record, index) => (
                                <section
                                  className={`member-card ${active.recordId === record.id ? "active-member" : ""}`}
                                  key={record.id}
                                >
                                  <div className="member-title">
                                    <span
                                      className={`avatar avatar-${index % 3}`}
                                    >
                                      {String(
                                        record.answers[group.displayField]
                                          ?.value ?? index + 1,
                                      )
                                        .slice(0, 1)
                                        .toUpperCase()}
                                    </span>
                                    <strong>
                                      {recordName(group.id, record.id)}
                                    </strong>
                                    <button
                                      className="icon-btn small"
                                      aria-label={`${c.remove}: ${recordName(group.id, record.id)}`}
                                      disabled={listening || busy}
                                      onClick={() => {
                                        const next = removeRecord(
                                          session,
                                          group.id,
                                          record.id,
                                        );
                                        setSession(next);
                                        moveTo({
                                          fieldId:
                                            session.definition.fields[0]?.id ??
                                            "",
                                        });
                                      }}
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>
                                  {group.fields.map((field) =>
                                    fieldRow(field, {
                                      groupId: group.id,
                                      recordId: record.id,
                                      fieldId: field.id,
                                    }),
                                  )}
                                </section>
                              ),
                            )}
                            <button
                              className="add-member"
                              onClick={() => newMember(group.id)}
                              disabled={
                                listening ||
                                busy ||
                                session.data.groups[group.id].length >=
                                  group.maxRecords
                              }
                            >
                              <Plus size={17} />
                              {c.add}
                            </button>
                          </div>
                        ))}
                        <div className="record-footer">
                          <button
                            className="btn text-btn"
                            disabled={
                              !session.history.length || listening || busy
                            }
                            onClick={() => {
                              const next = undo(session);
                              setSession(next);
                              setActive({
                                fieldId: next.definition.fields[0]?.id ?? "",
                              });
                              setConflict(null);
                              setNotice("Last change undone.");
                            }}
                          >
                            <Undo2 size={15} />
                            {c.undo}
                          </button>
                          <button
                            className="btn primary"
                            disabled={listening || busy || !!conflict}
                            onClick={() => {
                              setPhase("review");
                              setNotice("");
                            }}
                          >
                            {c.preview}
                            <FileCheck2 size={16} />
                          </button>
                        </div>
                      </aside>
                    </div>
                  </>
                )
              ) : (
                <section className="review-page">
                  <div
                    className={`review-hero ${session.completed ? "success" : ""}`}
                  >
                    <span className="review-symbol">
                      {session.completed ? (
                        <CheckCheck size={34} />
                      ) : (
                        <FileCheck2 size={30} />
                      )}
                    </span>
                    <span className="eyebrow">
                      {session.completed
                        ? "CONFIRMED & READY"
                        : "THE FINAL LOOK"}
                    </span>
                    <h1>
                      {session.completed
                        ? c.complete
                        : "A little review. A lot of confidence."}
                    </h1>
                    <p>
                      {session.completed
                        ? "Your fictional interview is ready to take with you."
                        : c.reviewHint}
                    </p>
                  </div>
                  <div className="review-metrics">
                    <div>
                      <strong>
                        {stats.resolved}/{stats.total}
                      </strong>
                      <span>{c.resolved}</span>
                    </div>
                    <div>
                      <strong>
                        {session.definition.groups.reduce(
                          (sum, g) => sum + session.data.groups[g.id].length,
                          0,
                        )}
                      </strong>
                      <span>Member records</span>
                    </div>
                    <div>
                      <strong>{issues.length}</strong>
                      <span>{c.remaining}</span>
                    </div>
                  </div>
                  {!!issues.length && (
                    <div className="review-issues">
                      <h2>
                        <AlertCircle size={18} /> A few details still need you
                      </h2>
                      {issues.map((issue, i) => (
                        <button
                          key={i}
                          onClick={() => {
                            setPhase("interview");
                            setVoiceView(mode !== "form");
                            setHandsFree(false);
                            if (issue.target) moveTo(issue.target);
                          }}
                        >
                          {issue.message}
                          <ChevronRight size={15} />
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="review-record">
                    <h2>Household details</h2>
                    {session.definition.fields.map((f) =>
                      fieldRow(f, { fieldId: f.id }),
                    )}
                    {session.definition.groups.map((group) =>
                      session.data.groups[group.id].map((record) => (
                        <section className="review-member" key={record.id}>
                          <h3>
                            <Users size={18} />
                            {recordName(group.id, record.id)}
                          </h3>
                          <div className="review-fields">
                            {group.fields.map((f) =>
                              fieldRow(f, {
                                groupId: group.id,
                                recordId: record.id,
                                fieldId: f.id,
                              }),
                            )}
                          </div>
                        </section>
                      )),
                    )}
                  </div>
                  <details className="history">
                    <summary>
                      <Undo2 size={16} />
                      Change history <span>{session.history.length} steps</span>
                    </summary>
                    {session.history.map((entry, index) => {
                      const after =
                        session.history[index + 1]?.before ?? session.data;
                      return (
                        <div className="history-entry" key={index}>
                          <strong>{entry.description}</strong>
                          {targets({ ...session, data: after }).map(
                            (target) => {
                              const previous = answerFor(
                                  { ...session, data: entry.before },
                                  target,
                                ),
                                next = answerFor(
                                  { ...session, data: after },
                                  target,
                                );
                              return previous &&
                                next &&
                                previous.state !== "missing" &&
                                (previous.value !== next.value ||
                                  previous.state !== next.state) ? (
                                <p key={JSON.stringify(target)}>
                                  {target.groupId && target.recordId
                                    ? `${recordName(target.groupId, target.recordId)} · `
                                    : ""}
                                  {target.fieldId}:{" "}
                                  <del>
                                    {String(previous.value ?? previous.state)}
                                  </del>{" "}
                                  →{" "}
                                  <strong>
                                    {String(next.value ?? next.state)}
                                  </strong>
                                </p>
                              ) : null;
                            },
                          )}
                        </div>
                      );
                    })}
                  </details>
                  {notice && (
                    <div className="inline-alert" role="status">
                      {notice}
                    </div>
                  )}
                  {session.completed ? (
                    <div className="export-card">
                      <div>
                        <CheckCircle2 size={22} />
                        <div>
                          <h2>{c.completed}</h2>
                          <p>
                            JSON includes the survey definition, evidence, and
                            change history. CSV contains one row per answer.
                          </p>
                        </div>
                      </div>
                      <div className="button-row">
                        <button
                          className="btn primary"
                          onClick={() => download("json")}
                        >
                          <Download size={17} />
                          JSON
                        </button>
                        <button
                          className="btn secondary"
                          onClick={() => download("csv")}
                        >
                          <Download size={17} />
                          CSV
                        </button>
                      </div>
                      <button
                        className="btn text-btn"
                        onClick={() => {
                          const next = reopen(session);
                          currentSession.current = next;
                          setSession(next);
                          setVoiceView(mode !== "form");
                          setHandsFree(false);
                          setPhase("interview");
                        }}
                      >
                        {c.reopen}
                      </button>
                      <button
                        className="btn text-btn"
                        onClick={() => setResetAsked(true)}
                      >
                        {c.startOver}
                      </button>
                    </div>
                  ) : (
                    <div className="confirmation-card">
                      <label className="check-label">
                        <input
                          type="checkbox"
                          checked={confirmed}
                          disabled={!!issues.length}
                          onChange={(e) => setConfirmed(e.target.checked)}
                        />
                        <span>{c.confirmation}</span>
                      </label>
                      <div className="button-row">
                        <button
                          className="btn secondary"
                          onClick={() => {
                            setPhase("interview");
                            setVoiceView(mode !== "form");
                            setHandsFree(false);
                            setNotice("");
                          }}
                        >
                          {c.back}
                        </button>
                        <button
                          className="btn primary"
                          disabled={!!issues.length || !confirmed}
                          onClick={() => {
                            const next = complete(session);
                            setSession(next);
                            if (next.completed) {
                              currentSession.current = next;
                              feedback.play("success");
                              go("/complete");
                            }
                          }}
                        >
                          <CheckCheck size={18} />
                          Submit record
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}
              {phase === "interview" && mode !== "form" && (
                <div className="mobile-action-bar">
                  <span>
                    <strong>
                      {stats.resolved}/{stats.total}
                    </strong>{" "}
                    {c.resolved}
                  </span>
                  <button
                    className="btn primary"
                    disabled={listening || busy || !!conflict}
                    onClick={() => {
                      setPhase("review");
                      setNotice("");
                    }}
                  >
                    <FileCheck2 size={16} />
                    Review your answers
                  </button>
                </div>
              )}
              <footer className="workspace-footer">
                <span>
                  <ShieldCheck size={14} />
                  {c.warning}
                </span>
                <span>Voice to clarity. One answer at a time.</span>
              </footer>
            </main>
          )
        )}
      </div>
      {voiceView && session && phase === "interview" && (
        <VoiceStage
          locale={locale}
          mode={mode}
          question={activeField ? tr(activeField.question, locale) : c.question}
          context={
            active.groupId && active.recordId
              ? recordName(active.groupId, active.recordId)
              : tr(session.definition.title, locale)
          }
          field={activeField}
          state={voiceState}
          running={handsFree}
          busy={busy}
          supported={supported && (!questionVoice || ttsSupported)}
          questionVoice={questionVoice}
          ttsSupported={ttsSupported}
          onQuestionVoice={setQuestionVoice}
          transcript={text}
          interim={interim}
          notice={notice}
          captured={pendingCapture}
          progress={stats}
          conflict={!!conflict}
          onExit={exitVoiceView}
          onToggle={assistedMicControl}
          onConfirm={confirmCapture}
          onEditCapture={editPendingCapture}
          onRetry={retryCapture}
          onChoice={selectChoice}
          onSubmit={(raw) => {
            void processAnswer(raw, "dictation", true);
          }}
          onAcceptConflict={() => resolveConflict(true)}
          onKeepConflict={() => resolveConflict(false)}
        />
      )}

      {editing && session && (
        <div className="modal-backdrop" onClick={() => setEditing(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditing(null);
              if (e.key === "Tab") {
                const controls = e.currentTarget.querySelectorAll<HTMLElement>(
                  "button:not(:disabled), input, select",
                );
                const first = controls[0],
                  last = controls[controls.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                  e.preventDefault();
                  last?.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                  e.preventDefault();
                  first?.focus();
                }
              }
            }}
          >
            <div className="modal-head">
              <h2 id="edit-title">
                {c.edit}: {tr(fieldFor(session, editing)!.label, locale)}
              </h2>
              <button
                className="icon-btn"
                aria-label={c.cancel}
                onClick={() => setEditing(null)}
              >
                <X size={20} />
              </button>
            </div>
            <p>Changes are saved with their source and previous value.</p>
            <label className="edit-label">
              {tr(fieldFor(session, editing)!.question, locale)}
              {fieldFor(session, editing)!.type === "select" ? (
                <select
                  autoFocus
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                >
                  <option value="">Choose an answer</option>
                  {fieldFor(session, editing)!.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {tr(o.label, locale)}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  autoFocus
                  type={
                    fieldFor(session, editing)!.type === "integer"
                      ? "number"
                      : "text"
                  }
                  value={editValue}
                  min={fieldFor(session, editing)!.min}
                  max={fieldFor(session, editing)!.max}
                  maxLength={200}
                  onChange={(e) => setEditValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveEdit();
                  }}
                />
              )}
            </label>
            {notice && (
              <p role="status" className="modal-notice">
                {notice}
              </p>
            )}
            <div className="button-row">
              <button
                className="btn secondary"
                onClick={() => setEditing(null)}
              >
                {c.cancel}
              </button>
              <button className="btn primary" onClick={() => saveEdit()}>
                {c.save}
              </button>
            </div>
            {fieldFor(session, editing)!.allowUnknown && (
              <div className="button-row unknown-actions">
                <button
                  className="btn text-btn"
                  onClick={() => saveEdit("unknown")}
                >
                  {c.unknown}
                </button>
                <button
                  className="btn text-btn"
                  onClick={() => saveEdit("refused")}
                >
                  {c.declined}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
      {resetAsked && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="reset-title"
            onKeyDown={(e) => {
              if (e.key === "Escape") setResetAsked(false);
              if (e.key === "Tab") {
                const buttons =
                  e.currentTarget.querySelectorAll<HTMLButtonElement>("button");
                if (e.shiftKey && document.activeElement === buttons[0]) {
                  e.preventDefault();
                  buttons[1].focus();
                } else if (
                  !e.shiftKey &&
                  document.activeElement === buttons[1]
                ) {
                  e.preventDefault();
                  buttons[0].focus();
                }
              }
            }}
          >
            <h2 id="reset-title">Clear this interview?</h2>
            <p>
              This removes the draft and its history from this browser. Download
              a confirmed record first if you want to keep it.
            </p>
            <div className="button-row">
              <button
                autoFocus
                className="btn secondary"
                onClick={() => setResetAsked(false)}
              >
                {c.cancel}
              </button>
              <button className="btn danger" onClick={reset}>
                <Trash2 size={16} />
                {c.clear}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
