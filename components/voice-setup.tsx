"use client";
import { useEffect, useRef, useState } from "react";
import { Volume2, RotateCcw } from "lucide-react";
import {
  browserSpeaker,
  selectVoice,
  speechAvailable,
} from "@/lib/browser-tts";
import { type Locale, tr, localized as t } from "@/lib/survey/schema";
import { languageNames } from "@/lib/i18n";
import type { QuestionSpeaker } from "@/lib/voice-interview";

const samples = t(
  "Hello. How many people live in this household?",
  "नमस्कार. तुमच्या घरात किती लोक राहतात?",
  "नमस्ते। आपके घर में कितने लोग रहते हैं?",
);
export function VoiceSetup({
  locale,
  onReady,
}: {
  locale: Locale;
  onReady: (ready: boolean) => void;
}) {
  const [voiceName, setVoiceName] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState("");
  const preview = useRef<QuestionSpeaker | undefined>(undefined);
  useEffect(() => {
    setTesting(false);
    setMessage("");
    setLoading(true);
    setVoiceName("");
    onReady(false);
    if (!speechAvailable()) {
      setLoading(false);
      return;
    }
    const synth = window.speechSynthesis;
    preview.current = browserSpeaker();
    const check = () => {
      const voice = selectVoice(synth.getVoices(), locale);
      setVoiceName(voice?.name ?? "");
      onReady(!!voice);
      if (voice) setLoading(false);
    };
    synth.addEventListener("voiceschanged", check);
    check();
    const timeout = setTimeout(() => {
      check();
      setLoading(false);
    }, 2500);
    return () => {
      clearTimeout(timeout);
      synth.removeEventListener("voiceschanged", check);
      preview.current?.cancel();
      preview.current = undefined;
    };
  }, [locale, refresh, onReady]);
  function test() {
    setMessage("");
    setTesting(true);
    preview.current?.speak(
      tr(samples, locale),
      locale,
      () => {
        setTesting(false);
        setMessage(
          "Voice sample finished. If you heard it clearly, you’re ready.",
        );
      },
      (reason) => {
        setTesting(false);
        setMessage(
          reason ??
            "Voice sample could not play. Check the system voice and audio output.",
        );
      },
    );
  }
  return (
    <div className="voice-setup" aria-label="Question voice check">
      <p role="status">
        {loading
          ? `Checking ${languageNames[locale]} question voice…`
          : voiceName
            ? `${languageNames[locale]} voice ready · ${voiceName}`
            : `${languageNames[locale]} question voice is unavailable in this browser.`}
      </p>
      <div className="button-row">
        <button
          type="button"
          className="btn secondary small"
          disabled={!voiceName || testing}
          onClick={test}
        >
          <Volume2 size={15} />
          {testing ? "Playing sample…" : "Test question voice"}
        </button>
        <button
          type="button"
          className="btn text-btn small"
          onClick={() => setRefresh((v) => v + 1)}
        >
          <RotateCcw size={14} />
          Refresh voices
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {!loading && !voiceName && (
        <details>
          <summary>Enable an English or Hindi voice</summary>
          <p>
            Download the selected language’s speech voice on the device, then
            choose Refresh voices. TTS availability depends on what this browser
            exposes.
          </p>
          <p>
            Mac: System Settings → Accessibility → Read &amp; Speak (or Spoken
            Content) → System voice → Manage voices. Download English or Hindi.
          </p>
          <p>
            Android: Settings → Accessibility → Text-to-speech output → Install
            voice data.
          </p>
          <p>
            <a
              href="https://support.apple.com/en-in/guide/mac-help/mchlp2290/mac"
              target="_blank"
              rel="noreferrer"
            >
              Mac voice setup
            </a>{" "}
            ·{" "}
            <a
              href="https://support.google.com/accessibility/android/answer/6006983"
              target="_blank"
              rel="noreferrer"
            >
              Android voice setup
            </a>
          </p>
          <p>Assisted voice and Form entry work without question audio.</p>
        </details>
      )}
    </div>
  );
}
