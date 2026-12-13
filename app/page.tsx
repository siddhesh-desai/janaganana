import type { Metadata } from "next";
import Link from "next/link";
import {
  AudioLines,
  Check,
  ClipboardCheck,
  FileDown,
  House,
  Languages,
  Mic,
  Play,
} from "lucide-react";
import { CensusJourney } from "@/components/census-journey";
import { Brand } from "@/components/brand";
import {
  ImpactCalculator,
  ModePreview,
} from "@/components/landing-interactions";
import { landingLocale, landingText } from "@/lib/landing-i18n";
import s from "./landing.module.css";

function CommunityIllustration() {
  return (
    <svg
      viewBox="0 0 640 220"
      fill="none"
      aria-hidden="true"
      className={s.community}
    >
      <path
        d="M0 187C92 146 157 198 252 178s161-25 252-6 106-2 136-12v60H0Z"
        fill="#e8eee7"
      />
      <circle cx="501" cy="65" r="36" fill="#f5d5a9" />
      <g stroke="#9bb0a6" strokeWidth="2">
        <path d="M42 177V98m-28 23 28-29 29 29M27 178v-58h30v58M91 178v-47h84v47m-91-47 49-32 49 32M111 177v-29h18v29m19-30h13v13h-13M433 179v-66h79v66m-89-66 50-37 49 37M451 179v-37h20v37m18-40h12v15h-12" />
        <path d="M552 177v-62m0 19-19-14m19 1 21-17" />
        <path d="M531 111c-19-31 32-53 48-20s-12 46-28 35" fill="#cbdcc9" />
      </g>
      <g>
        <path d="M224 183v-41c0-18 15-29 32-29s34 12 34 29v41" fill="#c8793e" />
        <path
          d="m235 179-5 35m48-35 5 35"
          stroke="#173b65"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <circle cx="256" cy="89" r="23" fill="#c7926e" />
        <path d="M233 87c-4-35 47-37 47 0l-10-15-34 8" fill="#283e4e" />
        <path
          d="m239 136 26 21 40-17"
          stroke="#c7926e"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path d="M330 183v-42c0-20 13-31 31-31s34 13 34 31v42" fill="#173b65" />
        <path
          d="m344 180-4 34m39-34 5 34"
          stroke="#283e4e"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <circle cx="361" cy="85" r="23" fill="#c7926e" />
        <path
          d="M338 87c-9-34 26-43 41-24 12 7 10 26 9 36l-12-16-5-13-29 10"
          fill="#283e4e"
        />
        <path
          d="m344 136-25 20-17-16"
          stroke="#c7926e"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <rect
          x="297"
          y="113"
          width="20"
          height="32"
          rx="4"
          fill="#f6f8fa"
          stroke="#173b65"
          strokeWidth="3"
        />
        <path d="M304 119h6" stroke="#173b65" strokeWidth="2" />
      </g>
      <path
        d="M196 215h212"
        stroke="#9bb0a6"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

type Props = { searchParams: Promise<{ lang?: string | string[] }> };

export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const locale = landingLocale((await searchParams).lang);
  return {
    title:
      locale === "hi"
        ? "जनगणना · हर परिवार। हर आवाज़। गिनती में शामिल।"
        : "Janaganana · Every household. Every voice. Counted.",
    description:
      locale === "hi"
        ? "बोले गए जवाबों से परिवार सर्वेक्षण की जानकारी दर्ज करें। हिंदी और अंग्रेज़ी में साक्षात्कार, मदद से गणना और भारत भर में संभावित समय की बचत जानें।"
        : "Turn spoken answers into reviewed household survey records. Explore English and Hindi voice interviews, assisted enumeration, and Janaganana’s potential impact across India.",
  };
}

export default async function Page({ searchParams }: Props) {
  const locale = landingLocale((await searchParams).lang);
  const t = landingText(locale);
  return (
    <div className={s.landing} lang={locale === "hi" ? "hi-IN" : "en-IN"}>
      <a className={s.skip} href="#main">
        {" "}
        {t("Skip to content")}{" "}
      </a>
      <header className={s.header}>
        <div className={s.nav}>
          <Link
            href={locale === "hi" ? "/?lang=hi" : "/"}
            className={s.brand}
            aria-label={t("Janaganana home")}
          >
            <Brand />
          </Link>
          <nav aria-label={t("Main navigation")}>
            <a href="#how-it-works"> {t("Census 2027")} </a>
            <a href="#ways-to-count"> {t("Ways to count")} </a>
            <a href="#impact"> {t("The impact")} </a>
          </nav>
          <div className={s.navActions}>
            <nav
              className={s.languageSwitch}
              aria-label="Page language / पृष्ठ की भाषा"
            >
              <Languages size={16} aria-hidden="true" />
              <Link
                href="/?lang=en"
                lang="en"
                aria-current={locale === "en" ? "page" : undefined}
              >
                English
              </Link>
              <Link
                href="/?lang=hi"
                lang="hi"
                aria-current={locale === "hi" ? "page" : undefined}
              >
                हिंदी
              </Link>
            </nav>
            <Link href="/setup" className={s.navCta}>
              {t("Start a survey")}
            </Link>
          </div>
        </div>
      </header>
      <main id="main">
        <section
          className={`${s.container} ${s.hero}`}
          aria-labelledby="hero-title"
        >
          <div className={s.heroCopy}>
            <span className={s.eyebrow}>
              <span /> {t("VOICE-FIRST ENUMERATION FOR INDIA")}{" "}
            </span>
            <h1 id="hero-title">
              {" "}
              {t("Every household.")} <br /> {t("Every voice.")} <br />
              <em> {t("Counted.")} </em>
            </h1>
            <p>
              {" "}
              {t(
                "A conversation is all it takes to begin. Turn spoken answers into structured household records, in English or Hindi.",
              )}{" "}
            </p>
            <div className={s.actions}>
              <Link href="/setup" className={s.primary}>
                <Mic size={19} /> {t("Start a survey")}{" "}
              </Link>
              <a href="#how-it-works" className={s.secondary}>
                <Play size={16} /> {t("Explore the census journey")}{" "}
              </a>
            </div>
            <div className={s.heroNotes}>
              <span>
                <Check size={16} /> {t("No account needed")}{" "}
              </span>
              <span>
                <Languages size={17} /> {t("English & हिंदी")}{" "}
              </span>
            </div>
          </div>
          <div className={s.heroVisual}>
            <div className={s.visualCaption}>
              <AudioLines size={17} /> {t("LESS TYPING. MORE LISTENING.")}{" "}
            </div>
            <div className={s.conversation}>
              <div className={s.conversationTop}>
                <span>
                  <span className={s.miniMark}>
                    <Mic size={16} />
                  </span>{" "}
                  {t("A household conversation")}{" "}
                </span>
                <span>{locale === "hi" ? "हिंदी" : "English"}</span>
              </div>
              <div className={s.question}>
                <span> {t("JANAGANANA ASKS")} </span>
                <p>{t("How many people are in your household?")}</p>
              </div>
              <div className={s.answer}>
                <AudioLines size={25} />
                <p>{t("There are four people in our household.")}</p>
              </div>
              <div className={s.connector}>
                <span />
                <span> {t("Speech becomes a structured answer")} </span>
                <span />
              </div>
              <div className={s.captured}>
                <span className={s.capturedIcon}>
                  <House size={21} />
                </span>
                <div>
                  <small> {t("HOUSEHOLD MEMBERS")} </small>
                  <strong> {t("4 people")} </strong>
                </div>
                <span className={s.checkBadge}>
                  <Check size={17} /> {t("Captured")}{" "}
                </span>
              </div>
              <div className={s.previewNote}>
                {" "}
                {t(
                  "Illustrative preview · Review answers before submitting",
                )}{" "}
              </div>
            </div>
            <CommunityIllustration />
            <div className={s.communityLabel}>
              {" "}
              {t("Built around people. Designed for the field.")}{" "}
            </div>
          </div>
        </section>
        <div className={s.trustStrip}>
          <div className={s.container}>
            <span>
              <House /> {t("Household surveys")}{" "}
            </span>
            <span>
              <Languages /> {t("Two languages, one workflow")}{" "}
            </span>
            <span>
              <ClipboardCheck /> {t("Human-reviewed records")}{" "}
            </span>
            <span>
              <FileDown /> {t("JSON & CSV exports")}{" "}
            </span>
          </div>
        </div>
        <Link href="/conversation">
          Try Conversation Interview (live transcript)
        </Link>
        <CensusJourney locale={locale} />
        <section id="ways-to-count" className={s.modesSection}>
          <div className={s.container}>
            <div className={s.sectionHeading}>
              <div>
                <span className={s.eyebrow}>
                  {t("SAME SURVEYS. THREE HUMAN FLOWS.")}
                </span>
                <h2>{t("See who speaks. Choose your way.")}</h2>
              </div>
            </div>
            <ModePreview locale={locale} />
          </div>
        </section>
        <section id="impact" className={`${s.container} ${s.section}`}>
          <div className={s.sectionHeading}>
            <div>
              <span className={s.eyebrow}>
                {t("MINUTES PER HOME. POSSIBILITY AT SCALE.")}
              </span>
              <h2>{t("A different task. A different saving.")}</h2>
            </div>
            <p>
              {t(
                "Explore each phase or a future verification visit. Estimates, ready for a pilot.",
              )}
            </p>
          </div>
          <ImpactCalculator locale={locale} />
        </section>
        <section className={s.finalCta}>
          <div className={s.container}>
            <span className={s.eyebrow}>
              {" "}
              {t("INDIA HAS A BILLION VOICES.")}{" "}
            </span>
            <h2> {t("Make room for every one.")} </h2>
            <p> {t("A more natural way to begin a household survey.")} </p>
            <Link href="/setup" className={s.lightButton}>
              <Mic size={19} /> {t("Start your first survey")}{" "}
            </Link>
          </div>
        </section>
      </main>
      <footer className={`${s.container} ${s.footer}`}>
        <div>
          <Link
            href={locale === "hi" ? "/?lang=hi" : "/"}
            className={s.brand}
            aria-label={t("Janaganana home")}
          >
            <Brand />
          </Link>
          <p> {t("People first. Voice forward.")} </p>
        </div>
        <div>
          <a
            href="https://hackos.scaler.com/wispr/"
            target="_blank"
            rel="noreferrer"
          >
            {" "}
            {t("Built for Scaler × Wispr Flow")}{" "}
          </a>
          <span> {t("India Runs on Voice · Hackathon project")} </span>
          <a href="#impact"> {t("Explore the impact assumptions")} </a>
        </div>
      </footer>
    </div>
  );
}
