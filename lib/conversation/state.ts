import type { Session } from "../engine/session";
import type { ConversationProposal } from "./evidence";
export type Clip = {
  id: string;
  hash: string;
  status: "pending" | "processing" | "done" | "failed" | "excluded";
  transcript?: string;
  error?: string;
  proposals: {
    id: string;
    proposal: ConversationProposal;
    status: "pending" | "accepted" | "rejected";
  }[];
};
export type Conversation = {
  id: string;
  owner: string;
  streamingUntil?: number;
  streamingToken?: string;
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
