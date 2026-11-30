import { cleanSpeech, spokenInteger } from "./survey/spoken-numbers";

/** Recover a standalone digit when the browser ends without a final result. */
export function shortNumberTranscript(interim: string): string {
  const text = cleanSpeech(interim);
  if (!text || /\s/u.test(text)) return "";
  const value = spokenInteger(text);
  return value !== undefined && value >= 0 && value <= 9 ? interim.trim() : "";
}

export interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
export interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [index: number]: RecognitionResult };
}
export interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart?: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onspeechend?: (() => void) | null;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
export function speechConstructor(): (new () => Recognition) | undefined {
  const w = window as unknown as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}
