import {
  Check,
  ChevronRight,
  House,
  IdCard,
  Smartphone,
  UserRound,
  Users,
} from "lucide-react";
import { landingText, type LandingLocale } from "@/lib/landing-i18n";
import s from "@/app/landing.module.css";

export function CensusJourney({ locale }: { locale: LandingLocale }) {
  const t = landingText(locale);
  return (
    <section id="how-it-works" className={`${s.container} ${s.censusSection}`}>
      <div className={s.sectionHeading}>
        <div>
          <span className={s.eyebrow}>
            {t("CENSUS 2027 · THE OPPORTUNITY")}
          </span>
          <h2>{t("Two phases. One voice-first approach.")}</h2>
        </div>
      </div>
      <div className={s.censusCards}>
        <article className={s.censusCard}>
          <div className={s.phaseIcon}>
            <House size={27} />
          </div>
          <div>
            <span className={s.eyebrow}>{t("PHASE 1 · HOME & HOUSEHOLD")}</span>
            <h3>{t("Houselisting & Housing Census")}</h3>
            <p>{t("Apr–Sep 2026 · Main window completed")}</p>
            <div className={s.censusTags}>
              <span>{t("33 notified items")}</span>
              <span>{t("Home · Amenities · Assets")}</span>
            </div>
          </div>
        </article>
        <article className={`${s.censusCard} ${s.nextPhase}`}>
          <div className={s.phaseIcon}>
            <Users size={27} />
          </div>
          <div>
            <span className={s.eyebrow}>{t("PHASE 2 · EVERY PERSON")}</span>
            <h3>{t("Population Enumeration")}</h3>
            <p>{t("25 Jan–28 Feb 2027 · Main visit window")}</p>
            <div className={s.censusTags}>
              <span>{t("40 notified questions")}</span>
              <span>{t("People · Education · Work")}</span>
            </div>
          </div>
        </article>
      </div>
      <div className={s.visitJourney}>
        <div className={s.visitIntro}>
          <strong>{t("Self-enumeration still includes a visit.")}</strong>
          <span>{t("The official census journey")}</span>
        </div>
        <ol>
          {[
            { Icon: Smartphone, label: "Self-enumerate online" },
            { Icon: IdCard, label: "Share official SE ID" },
            { Icon: UserRound, label: "Enumerator visits" },
          ].map(({ Icon, label }, index) => (
            <li key={label}>
              <Icon size={23} aria-hidden="true" />
              <span>{t(label)}</span>
              {index < 2 && (
                <ChevronRight
                  size={17}
                  className={s.visitArrow}
                  aria-hidden="true"
                />
              )}
            </li>
          ))}
        </ol>
      </div>
      <span className={s.prototypeNote}>
        <Check size={14} />
        {t(
          "Try both phase questionnaires today · Records stay in this browser",
        )}
      </span>
    </section>
  );
}
