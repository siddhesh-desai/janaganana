import type { Session } from "../engine/session";
import type { ConversationProposal } from "./evidence";
export type TranscriptLocale = "en-IN" | "hi-IN";
export type Clip = {
  id: string;
  hash: string;
  status: "pending" | "processing" | "done" | "failed" | "excluded";
  transcript?: string;
  language?: string;
  translation?: {
    locale: TranscriptLocale;
    status: "pending" | "done" | "failed";
    text?: string;
  };
  error?: string;
  proposals: {
    id: string;
    proposal: ConversationProposal;
    status: "pending" | "accepted" | "rejected";
    inferenceReason?: string;
  }[];
};
export type Conversation = {
  id: string;
  owner: string;
  transcriptLocale?: TranscriptLocale;
  languageMode?: "auto";
  streamingUntil?: number;
  analysis?: {
    status: "queued" | "processing" | "done" | "failed";
    clipIds: string[];
    warnings: string[];
    assumptions: string[];
    error?: string;
  };
  revision: number;
  session: Session;
  state: "ready" | "finalizing" | "completed";
  clips: Clip[];
  createdAt: number;
  audit: { at: number; action: string }[];
};
