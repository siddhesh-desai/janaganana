"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AudioLines,
  Check,
  ChevronLeft,
  ClipboardList,
  House,
  Keyboard,
  Languages,
  Smartphone,
  UserRound,
  Users,
  Volume2,
} from "lucide-react";
import { Brand } from "./brand";
import { VoiceSetup } from "./voice-setup";
import { SurveyQuestions } from "./survey-questions";
import {
  modeDetails,
  interviewModes,
  type InterviewMode,
} from "@/lib/interview-mode";
import { tr, type Locale, type SurveyDefinition } from "@/lib/survey/schema";
import s from "./setup-wizard.module.css";

type Props = {
  locale: Locale;
  onLocale: (locale: Locale) => void;
  definitions: SurveyDefinition[];
  definition: SurveyDefinition;
  onSurvey: (id: string) => void;
  mode: InterviewMode;
  onMode: (mode: InterviewMode) => void;
  supported: boolean;
  ttsSupported: boolean;
  onVoiceReady: (ready: boolean) => void;
  onStart: () => void;
  onResume: () => void;
  resumeLabel?: string;
  notice: string;
  storageError: string;
};

function OptionArt({ kind }: { kind: string }) {
  if (kind === "en-IN" || kind === "hi-IN")
    return (
      <div className={s.languageArt} aria-hidden="true">
        <span>{kind === "hi-IN" ? "अ" : "Aa"}</span>
        <Volume2 size={18} />
      </div>
    );
  if (kind === "self" || kind === "assisted" || kind === "conversation")
    return (
      <div className={s.voiceArt} aria-hidden="true">
        {kind === "self" ? (
          <UserRound size={34} strokeWidth={1.5} />
        ) : (
          <Users size={39} strokeWidth={1.5} />
        )}
        <span>
          <AudioLines size={20} />
        </span>
        <Smartphone size={32} strokeWidth={1.5} />
      </div>
    );
  const Icon =
    kind === "form" ? Keyboard : kind === "population" ? Users : House;
  return (
    <div className={s.optionArt} aria-hidden="true">
      <Icon size={47} strokeWidth={1.5} />
      <span>
        {kind === "form" ? (
          <AudioLines size={19} />
        ) : (
          <ClipboardList size={18} />
        )}
      </span>
    </div>
  );
}

export function SetupWizard(props: Props) {
  const {
    locale,
    onLocale,
    definitions,
    definition,
    onSurvey,
    mode,
    onMode,
    supported,
    ttsSupported,
    onVoiceReady,
    onStart,
    onResume,
    resumeLabel,
    notice,
    storageError,
  } = props;
  const [cloudReady, setCloudReady] = useState(false);
  useEffect(() => {
    fetch("/api/conversations")
      .then((r) => r.json())
      .then((c) =>
        setCloudReady(
          c.enabled &&
            !!navigator.mediaDevices?.getUserMedia &&
            !!window.AudioWorkletNode &&
            !!window.indexedDB,
        ),
      )
      .catch(() => {});
  }, []);
  const [page, setPage] = useState(0);
  const step = [1, 2, 0][page];
  const heading = useRef<HTMLHeadingElement>(null);
  const say = (en: string, hi: string) => (locale === "hi-IN" ? hi : en);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  const steps = [
    say("Language", "भाषा"),
    say("Survey", "सर्वेक्षण"),
    say("Entry mode", "भरने का तरीका"),
  ];
  const titles = [
    say("Which language feels like home?", "किस भाषा में बात करना चाहेंगे?"),
    say("What would you like to count?", "किस सर्वेक्षण से शुरुआत करें?"),
    say("How would you like to answer?", "जवाब कैसे देना चाहेंगे?"),
  ];
  const hints = [
    say(
      "Choose the language for your questions and answers.",
      "सवाल और जवाब के लिए अपनी भाषा चुनें।",
    ),
    say(
      "Choose one questionnaire. We’ll guide you through it.",
      "एक प्रश्नावली चुनें। हम हर सवाल में आपका साथ देंगे।",
    ),
    say(
      "Choose a voice interview, a shared conversation, or form entry.",
      "आवाज़ से जवाब दें, साथ बातचीत करें या फ़ॉर्म भरें।",
    ),
  ];
  const blocked =
    mode === "conversation"
      ? !cloudReady
      : mode !== "form" && (!supported || (mode === "self" && !ttsSupported));
  const StepIcon = step === 0 ? Languages : step === 1 ? House : AudioLines;
  return (
    <div className={s.wizard}>
      {mode === "self" && <VoiceSetup locale={locale} onReady={onVoiceReady} />}
      <header className={s.header}>
        <Link
          href="/"
          className={s.brand}
          aria-label={say("Janaganana home", "जनगणना का मुख्य पृष्ठ")}
        >
          <Brand />
        </Link>
        <span className={s.setupLabel}>
          {say("A conversation starts here", "एक बातचीत की शुरुआत यहाँ से")}
        </span>
      </header>
      <main id="main" className={s.main}>
        <ol
          className={s.progress}
          aria-label={say("Setup progress", "तैयारी की प्रगति")}
        >
          {[
            steps[1],
            steps[2],
            ...(mode === "conversation" ? [] : [steps[0]]),
          ].map((label, index) => (
            <li
              key={index}
              aria-current={page === index ? "step" : undefined}
              className={index <= page ? s.reached : ""}
            >
              <span>
                {index < page ? (
                  <Check size={13} aria-hidden="true" />
                ) : (
                  index + 1
                )}
              </span>
              {label}
            </li>
          ))}
        </ol>
        <div className={s.question} key={step}>
          <span className={s.questionIcon}>
            <StepIcon size={25} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <h1 ref={heading} tabIndex={-1}>
            {titles[step]}
          </h1>
          <p>{hints[step]}</p>
        </div>
        {step === 0 && (
          <fieldset
            className={s.options}
            aria-label={say("Interview language", "साक्षात्कार की भाषा")}
          >
            <legend className="sr-only">{titles[0]}</legend>
            {["en-IN", "hi-IN"].map((value) => (
              <label
                key={value}
                className={`${s.option} ${locale === value ? s.selected : ""}`}
              >
                <input
                  type="radio"
                  name="locale"
                  value={value}
                  checked={locale === value}
                  onChange={() => onLocale(value as Locale)}
                />
                <OptionArt kind={value} />
                <span className={s.optionCopy}>
                  <strong lang={value}>
                    {value === "hi-IN" ? "हिंदी" : "English"}
                  </strong>
                  <span>
                    {value === "hi-IN"
                      ? "हिंदी में सुनें और जवाब दें"
                      : "Listen and answer in English"}
                  </span>
                </span>
                <span className={s.choiceCheck}>
                  <Check size={16} />
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {step === 0 && blocked && (
          <p className={s.availability} role="status">
            {say(
              "Voice is unavailable for this browser or language. Go back to choose Assisted voice or Form entry.",
              "इस ब्राउज़र या भाषा में आवाज़ उपलब्ध नहीं है। वापस जाकर मदद के साथ आवाज़ या फ़ॉर्म भरें चुनें।",
            )}
          </p>
        )}
        {step === 1 && (
          <>
            <fieldset
              className={s.options}
              aria-label="Select a Janaganana survey"
            >
              <legend className="sr-only">{titles[1]}</legend>
              {definitions.map((survey) => (
                <label
                  key={survey.id}
                  className={`${s.option} ${definition.id === survey.id ? s.selected : ""}`}
                >
                  <input
                    type="radio"
                    name="survey"
                    value={survey.id}
                    checked={definition.id === survey.id}
                    onChange={() => onSurvey(survey.id)}
                  />
                  <OptionArt
                    kind={survey.groups.length ? "population" : "housing"}
                  />
                  <span className={s.optionCopy}>
                    <strong>{tr(survey.title, locale)}</strong>
                    <span>{tr(survey.description, locale)}</span>
                  </span>
                  <span className={s.choiceCheck}>
                    <Check size={16} />
                  </span>
                </label>
              ))}
            </fieldset>
            <div className={s.surveyDetails}>
              <SurveyQuestions definition={definition} locale={locale} />
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <div className={s.modeLayout}>
              <fieldset
                className={`${s.options} ${s.fourOptions}`}
                aria-label="Select an entry method"
              >
                <legend className="sr-only">{titles[2]}</legend>
                {interviewModes.map((value) => (
                  <label
                    key={value}
                    className={`${s.option} ${mode === value ? s.selected : ""}`}
                  >
                    <input
                      type="radio"
                      name="interview-mode"
                      value={value}
                      checked={mode === value}
                      onChange={() => onMode(value)}
                    />
                    <OptionArt kind={value} />
                    <span className={s.optionCopy}>
                      <strong>{tr(modeDetails[value].title, locale)}</strong>
                      <span>{tr(modeDetails[value].description, locale)}</span>
                    </span>
                    <span className={s.choiceCheck}>
                      <Check size={16} />
                    </span>
                    {value === "form" && (
                      <small className={s.flowBadge}>
                        Wispr Flow + {say("keyboard", "कीबोर्ड")}
                      </small>
                    )}
                  </label>
                ))}
              </fieldset>
              <button
                type="button"
                className={`${s.continue} ${s.sideStart}`}
                disabled={mode === "conversation" && blocked}
                onClick={() =>
                  mode === "conversation" ? onStart() : setPage(2)
                }
              >
                {mode === "conversation"
                  ? say("Start interview", "साक्षात्कार शुरू करें")
                  : say("Continue", "आगे बढ़ें")}
              </button>
            </div>
            {mode === "conversation" && blocked && (
              <p className={s.availability} role="status">
                {say(
                  mode === "conversation"
                    ? "Conversation needs configured streaming, database and audio storage services."
                    : mode === "self"
                      ? "Self voice needs browser speech recognition and a voice for this language. Choose Assisted voice or Form entry if unavailable."
                      : "Browser voice capture is unavailable. Choose Form entry to continue.",
                  mode === "conversation"
                    ? "बातचीत के लिए माइक्रोफ़ोन, स्टोरेज और क्लाउड सेवाएँ तैयार होनी चाहिए।"
                    : mode === "self"
                      ? "खुद बोलने के लिए ब्राउज़र में आवाज़ पहचान और इस भाषा की आवाज़ चाहिए। उपलब्ध न हो तो मदद लेकर बोलें या फ़ॉर्म भरें चुनें।"
                      : "ब्राउज़र में आवाज़ पहचान उपलब्ध नहीं है। जारी रखने के लिए फ़ॉर्म भरें चुनें।",
                )}
              </p>
            )}
          </>
        )}
        {notice && (
          <p className={s.notice} role="status">
            {notice}
          </p>
        )}
        {storageError && (
          <p className={s.notice} role="alert">
            {storageError}
          </p>
        )}
      </main>
      <footer className={s.footer}>
        <div className={s.footerRow}>
          {page > 0 ? (
            <button
              type="button"
              className={s.back}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft size={18} />
              {say("Back", "वापस")}
            </button>
          ) : (
            <Link href="/" className={s.back}>
              <ChevronLeft size={18} />
              {say("Home", "मुख्य पृष्ठ")}
            </Link>
          )}
          <span className={s.selectionSummary}>
            {steps[step]} · {page + 1} / {mode === "conversation" ? 2 : 3}
          </span>
          {page !== 1 && (
            <button
              type="button"
              className={s.continue}
              disabled={page === 2 && blocked}
              onClick={() => (page === 0 ? setPage(1) : onStart())}
            >
              {page === 0
                ? say("Continue", "आगे बढ़ें")
                : mode === "form"
                  ? say("Start form", "फ़ॉर्म शुरू करें")
                  : say("Start interview", "साक्षात्कार शुरू करें")}
            </button>
          )}
        </div>
        {resumeLabel && (
          <button type="button" className={s.resume} onClick={onResume}>
            {resumeLabel}
          </button>
        )}
      </footer>
    </div>
  );
}
