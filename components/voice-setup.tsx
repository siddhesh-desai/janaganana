"use client";
import { useEffect } from "react";
import { selectVoice, speechAvailable } from "@/lib/browser-tts";
import type { Locale } from "@/lib/survey/schema";

export function VoiceSetup({
  locale,
  onReady,
}: {
  locale: Locale;
  onReady: (ready: boolean) => void;
}) {
  useEffect(() => {
    onReady(false);
    if (!speechAvailable()) return;

    const synth = window.speechSynthesis;
    const check = () => {
      onReady(!!selectVoice(synth.getVoices(), locale));
    };
    synth.addEventListener("voiceschanged", check);
    check();
    const timeout = setTimeout(check, 2500);
    return () => {
      clearTimeout(timeout);
      synth.removeEventListener("voiceschanged", check);
    };
  }, [locale, onReady]);

  return null;
}
