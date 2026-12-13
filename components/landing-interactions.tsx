"use client";
import { useState } from "react";
import Link from "next/link";
import {
  AudioLines,
  Check,
  ClipboardList,
  ClipboardCheck,
  Clock3,
  ChevronRight,
  Keyboard,
  MessageCircle,
  MousePointer2,
  Mic,
  Smartphone,
  UserRound,
  Users,
  Volume2,
} from "lucide-react";
import { landingText, type LandingLocale } from "@/lib/landing-i18n";
import s from "@/app/landing.module.css";

const modes = [
  {
    title: "Conversation Interview",
    Icon: MessageCircle,
    audience: "FOR THE ENUMERATOR + RESPONDENT",
    heading: "Talk naturally. We’ll listen.",
    description:
      "Cover the survey points in a shared conversation. Read the transcript in your selected language, then review the prepared form.",
    points: [
      "Survey points beside the microphone",
      "Transcript in English or Hindi",
      "Review the prepared form",
    ],
    question: "Tell me about your household.",
    answer: "There are four of us. We live in a rented house.",
    status: "Conversation captured · Review before submitting",
  },
  {
    title: "Self voice",
    Icon: UserRound,
    audience: "FOR THE RESPONDENT",
    heading: "A survey that asks. You answer.",
    description:
      "Hear a question, speak your answer, and check the captured value. The next question follows automatically after the confirmation window.",
    points: [
      "Questions read aloud",
      "Editable spoken-answer preview",
      "Pause whenever you need",
    ],
    question: "How many people live in your household?",
    answer: "Four people live in our household.",
    status: "Question read aloud · Spoken answer captured",
  },
  {
    title: "Assisted voice",
    Icon: Users,
    audience: "FOR THE ENUMERATOR + RESPONDENT",
    heading: "A conversation, with a helping hand.",
    description:
      "Read the question to the respondent, then start the microphone for their answer. Move through the interview together, one question at a time.",
    points: [
      "Questions stay on screen",
      "Microphone started by you",
      "No read-aloud voice needed",
    ],
    question: "Ask: How many people live in this household?",
    answer: "There are four of us.",
    status: "Enumerator starts the mic · Respondent answers",
  },
  {
    title: "Form entry",
    Icon: Keyboard,
    audience: "WITH WISPR FLOW · OR YOUR KEYBOARD",
    heading: "Speak into the form. Or type.",
    description:
      "Use the installed Wispr Flow app or keyboard to dictate into text fields. You can also type and select answers.",
    points: [
      "Type or select answers",
      "Wispr Flow dictation for text fields",
      "Shared review and export",
    ],
    question: "Household details",
    answer: "4",
    status: "Typed entry · Saved to the browser draft",
  },
];

function ModeFlowDiagram({
  selected,
  locale,
}: {
  selected: number;
  locale: LandingLocale;
}) {
  const t = landingText(locale);
  const flows = [
    {
      description:
        "Talk together. Read the transcript and review the prepared form.",
      steps: [
        { Icon: Users, Activity: MessageCircle, label: "Talk together" },
        { Icon: Smartphone, Activity: Mic, label: "Read transcript" },
        { Icon: ClipboardCheck, Activity: Check, label: "Review record" },
      ],
    },
    {
      description: "The phone asks aloud. You speak directly into the phone.",
      steps: [
        { Icon: Smartphone, Activity: Volume2, label: "Phone asks" },
        { Icon: UserRound, Activity: Mic, label: "You speak" },
        { Icon: Smartphone, Activity: Check, label: "Phone records" },
      ],
    },
    {
      description:
        "A helper asks the question. You speak your answer into the phone.",
      steps: [
        { Icon: UserRound, Activity: MessageCircle, label: "Helper asks" },
        { Icon: UserRound, Activity: Mic, label: "You speak" },
        { Icon: Smartphone, Activity: Check, label: "Phone records" },
      ],
    },
    {
      description:
        "Choose a text field, dictate with Wispr Flow or type, then review.",
      steps: [
        { Icon: UserRound, Activity: MousePointer2, label: "Choose a field" },
        { Icon: AudioLines, Activity: Keyboard, label: "Flow or type" },
        { Icon: ClipboardCheck, Activity: Check, label: "Review record" },
      ],
    },
  ];
  const flow = flows[selected];
  return (
    <figure className={s.flowDiagram}>
      <ol className={s.flowActors} aria-label={t("Who does what")}>
        {flow.steps.map(({ Icon, Activity, label }, index) => (
          <li key={label}>
            <div
              className={`${s.flowActor} ${index === 1 ? s.flowSpeaker : ""}`}
            >
              <Icon size={34} strokeWidth={1.5} aria-hidden="true" />
              <span className={s.flowActivity}>
                <Activity size={17} aria-hidden="true" />
              </span>
            </div>
            <span className={s.flowRole}>{t(label)}</span>
            {index < 2 && (
              <ChevronRight
                className={s.flowConnector}
                size={20}
                aria-hidden="true"
              />
            )}
          </li>
        ))}
      </ol>
      <figcaption>{t(flow.description)}</figcaption>
    </figure>
  );
}

export function ModePreview({ locale = "en" }: { locale?: LandingLocale }) {
  const t = landingText(locale);
  const [selected, setSelected] = useState(0);
  const [phase, setPhase] = useState(1);
  const mode = modes[selected];
  return (
    <div className={s.modeExplorer}>
      <div
        className={s.modeTabs}
        role="group"
        aria-label={t("Explore interview modes")}
      >
        {modes.map(({ title, Icon }, i) => (
          <button
            key={t(title)}
            type="button"
            aria-pressed={selected === i}
            onClick={() => setSelected(i)}
          >
            <Icon size={20} />
            {t(title)}
          </button>
        ))}
      </div>
      <div className={s.modePanel}>
        <div className={s.modeCopy}>
          <span className={s.eyebrow}>{t(mode.audience)}</span>
          <h3>{t(mode.heading)}</h3>
          <div
            className={s.phaseSwitch}
            role="group"
            aria-label={t("Preview census phase")}
          >
            {["Phase 1", "Phase 2"].map((label, index) => (
              <button
                type="button"
                key={label}
                aria-pressed={phase === index}
                onClick={() => setPhase(index)}
              >
                {t(label)}
              </button>
            ))}
          </div>
          <p className={s.phaseFit}>
            {t(
              phase === 0
                ? "Home, household and amenities."
                : "Each member’s details, one person at a time.",
            )}
          </p>
          <div className={s.phaseChecklist}>
            <span>
              <Check size={15} />
              {t("Review before confirming")}
            </span>
            <span>
              <Check size={15} />
              {t("English & हिंदी")}
            </span>
          </div>
          <Link href="/setup" className={s.textLink}>
            {" "}
            {t("Choose your mode in setup")}{" "}
          </Link>
        </div>
        <div
          className={s.modeDemo}
          aria-label={`${t(mode.title)} · ${t("illustrative preview")}`}
        >
          <div className={s.demoTop}>
            <span>
              <mode.Icon size={17} /> {t(mode.title)}
            </span>
            <span> {t("ILLUSTRATIVE PREVIEW")} </span>
          </div>
          <div className={s.demoBody}>
            <ModeFlowDiagram selected={selected} locale={locale} />
            <h4>
              {t(phase === 1 ? "What is this member’s name?" : mode.question)}
            </h4>
            {mode.title === "Form entry" ? (
              <div className={s.fakeInput}>
                <span>
                  {" "}
                  {t(phase === 1 ? "Member name" : "Household members")}{" "}
                </span>
                <strong>{t(phase === 1 ? "Sunita Patil" : mode.answer)}</strong>
              </div>
            ) : (
              <div className={s.demoAnswer}>
                <AudioLines size={20} />“
                {t(phase === 1 ? "Sunita Patil" : mode.answer)}”
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const HOUSEHOLDS_2011 = 249_501_663;
const indian = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const compact = (n: number, t: (text: string) => string) =>
  n >= 10_000_000
    ? `${(n / 10_000_000).toFixed(2)} ${t("crore")}`
    : n >= 100_000
      ? `${(n / 100_000).toFixed(2)} ${t("lakh")}`
      : indian.format(n);

const impactScenarios = [
  {
    title: "Phase 1",
    task: "Home & amenities interview",
    manual: 20,
    voice: 14,
    budget:
      "Phase 1: 6 min conversation + 4 min review + entry (10 min manual / 4 min voice).",
  },
  {
    title: "Phase 2",
    task: "Three-member household interview",
    manual: 30,
    voice: 21,
    budget:
      "Phase 2: illustrative three-member household; 9 min conversation + 6 min review + entry (15 min manual / 6 min voice).",
  },
  {
    title: "Visit",
    task: "Future draft verification visit",
    manual: 12,
    voice: 8,
    budget:
      "Visit: future shared-draft scenario; 4 min checks + reconciliation (8 min manual / 4 min with a prepared draft). Travel is unchanged.",
  },
];

export function ImpactCalculator({
  locale = "en",
}: {
  locale?: LandingLocale;
}) {
  const t = landingText(locale);
  const [scenario, setScenario] = useState(1);
  const [manual, setManual] = useState(impactScenarios[1].manual);
  const [voice, setVoice] = useState(impactScenarios[1].voice);
  const [coverage, setCoverage] = useState(100);
  const current = impactScenarios[scenario];
  const saved = manual - voice;
  const households = Math.round((HOUSEHOLDS_2011 * coverage) / 100);
  const hours = (households * saved) / 60;
  function chooseScenario(index: number) {
    setScenario(index);
    setManual(impactScenarios[index].manual);
    setVoice(impactScenarios[index].voice);
  }
  return (
    <div className={s.impact}>
      <div className={s.impactControls}>
        <span className={s.estimateTag}>
          <Clock3 size={15} />
          {t("PLANNING ESTIMATES · NOT MEASURED")}
        </span>
        <div
          className={s.phaseSwitch}
          role="group"
          aria-label={t("Impact activity")}
        >
          {impactScenarios.map(({ title }, index) => (
            <button
              key={title}
              type="button"
              aria-pressed={scenario === index}
              onClick={() => chooseScenario(index)}
            >
              {t(title)}
            </button>
          ))}
        </div>
        <h3>{t(current.task)}</h3>
        <div className={s.timeComparison}>
          <span>
            {t("Manual")}{" "}
            <strong>
              {manual} {t("min")}
            </strong>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
          <span>
            {t(scenario === 2 ? "With draft" : "Voice")}{" "}
            <strong>
              {voice} {t("min")}
            </strong>
          </span>
        </div>
        <label htmlFor="coverage">
          {t("Households reached")} <strong>{coverage}%</strong>
        </label>
        <input
          id="coverage"
          type="range"
          min="1"
          max="100"
          value={coverage}
          onChange={(e) => setCoverage(Number(e.target.value))}
        />
        <div
          className={s.coveragePresets}
          role="group"
          aria-label={t("Coverage scenarios")}
        >
          {[10, 100].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={coverage === n}
              onClick={() => setCoverage(n)}
            >
              {t(n === 10 ? "10% rollout" : "All India")}
            </button>
          ))}
        </div>
        <details className={s.timingAdjust}>
          <summary>{t("Adjust interview times")}</summary>
          <div>
            <label htmlFor="manual-time">
              {t("Manual")}
              <strong>
                {manual} {t("min")}
              </strong>
            </label>
            <input
              id="manual-time"
              type="range"
              min="1"
              max="120"
              value={manual}
              onChange={(e) => setManual(Number(e.target.value))}
            />
            <label htmlFor="voice-time">
              {t(scenario === 2 ? "With draft" : "Voice")}
              <strong>
                {voice} {t("min")}
              </strong>
            </label>
            <input
              id="voice-time"
              type="range"
              min="1"
              max="120"
              value={voice}
              onChange={(e) => setVoice(Number(e.target.value))}
            />
          </div>
        </details>
      </div>
      <div className={s.impactResults} aria-live="polite" aria-atomic="true">
        <div className={s.savingHeadline}>
          <span>
            {t(current.title)} · {t("PER HOUSEHOLD")}
          </span>
          <strong>
            {Math.abs(saved)}
            <small>
              {" "}
              {t("min")} {t(saved < 0 ? "extra" : "saved")}
            </small>
          </strong>
          <p>
            {t(
              scenario === 2
                ? "Future verification scenario · Visit still happens"
                : "Interview + review · One phase only",
            )}
          </p>
        </div>
        <div className={s.resultGrid}>
          <div>
            <strong>{compact(households, t)}</strong>
            <span>{t("households reached")}</span>
          </div>
          <div>
            <strong>{compact(Math.abs(hours), t)}</strong>
            <span>
              {t("session hours")} {t(saved < 0 ? "added" : "saved")}
            </span>
          </div>
        </div>
        <p className={s.impactFormula}>
          {indian.format(households)} × {Math.abs(saved)} {t("min ÷ 60 =")}{" "}
          {indian.format(Math.abs(hours))} {t("hours")}{" "}
          {t(saved < 0 ? "added" : "saved")}
        </p>
        <span className={s.noVisits}>
          <Users size={15} />
          {t("No visits assumed avoided")}
        </span>
      </div>
      <details className={s.methodology}>
        <summary>{t("Assumptions, sources & how to validate")}</summary>
        <div>
          <p>
            {t(
              "Historical scale: 24.95 crore households in Census 2011, not a current population forecast.",
            )}{" "}
            <a
              href="https://mospi.gov.in/sites/default/files/reports_and_publication/statistical_publication/EnviStats/Statement_No_5.01_18.pdf"
              target="_blank"
              rel="noreferrer"
            >
              {t("MoSPI · Household baseline")}
            </a>
          </p>
          <p>
            <strong>{t("Unvalidated timing budgets")}</strong>
          </p>
          <ul className={s.budgetList}>
            {impactScenarios.map((item) => (
              <li key={item.title}>{t(item.budget)}</li>
            ))}
          </ul>
          <p>
            {t(
              "Savings = reached households × (manual minutes − assisted minutes) ÷ 60. Each tab models one comparable activity; do not add the tabs or apply the phase timings to individual people. Actual times vary with household size, mode, device and language.",
            )}
          </p>
          <p>
            {t(
              "Session hours mean elapsed interview time, not staff hours or cash savings. For self voice, this is household preparation time; for assisted/form entry, it is interview time. The visit scenario requires a future secure draft handoff. No official submission, SE ID generation or cross-device visit workflow is connected today.",
            )}
          </p>
          <p>
            {t(
              "Travel, training, setup, connectivity failures and rollout overhead are excluded. Validate all timings and record quality with matched manual/voice pilot sessions, including retries and corrections. Savings may be zero or negative.",
            )}
          </p>
        </div>
      </details>
    </div>
  );
}
