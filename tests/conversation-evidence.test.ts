import { describe, expect, it } from "vitest";
import {
  conversationProposalSchema,
  verifyEvidence,
} from "../lib/conversation/evidence";

const segment = { id: "segment-1", text: "मेरी पत्नी सुनीता ३८ वर्ष की है।" };
const quote = "सुनीता ३८";
const start = segment.text.indexOf(quote);
const proposal = {
  fieldId: "age",
  target: { kind: "candidate", groupId: "members", candidateId: "candidate-1" },
  state: "captured",
  value: 38,
  classification: "direct_assertion",
  evidence: [
    { segmentId: segment.id, start, end: start + quote.length, quote },
  ],
};

describe("conversation evidence", () => {
  it("verifies exact source offsets in Hindi", () => {
    expect(
      verifyEvidence(conversationProposalSchema.parse(proposal), [segment]),
    ).toBe(true);
  });
  it("rejects changed text, offsets and duplicate segment IDs", () => {
    const parsed = conversationProposalSchema.parse(proposal);
    expect(
      verifyEvidence(parsed, [
        { ...segment, text: segment.text.replace("३८", "३९") },
      ]),
    ).toBe(false);
    expect(
      verifyEvidence(
        { ...parsed, evidence: [{ ...parsed.evidence[0], end: start + 1 }] },
        [segment],
      ),
    ).toBe(false);
    expect(verifyEvidence(parsed, [segment, segment])).toBe(false);
  });
  it("rejects unsupported operations and inconsistent states", () => {
    expect(
      conversationProposalSchema.safeParse({ ...proposal, correction: true })
        .success,
    ).toBe(false);
    expect(
      conversationProposalSchema.safeParse({ ...proposal, state: "unknown" })
        .success,
    ).toBe(false);
  });
});
