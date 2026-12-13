import { z } from "zod";

// Offsets use JavaScript UTF-16 code units and refer to immutable segment text.
export const transcriptSegmentSchema = z.strictObject({
  id: z.string().min(1),
  text: z.string().min(1).max(4000),
});
const evidenceSchema = z.strictObject({
  segmentId: z.string().min(1),
  start: z.number().int().nonnegative(),
  end: z.number().int().positive(),
  quote: z.string().min(1).max(4000),
});
export const conversationProposalSchema = z
  .strictObject({
    fieldId: z.string().min(1),
    target: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("household") }),
      z.strictObject({
        kind: z.literal("record"),
        groupId: z.string().min(1),
        recordId: z.string().min(1),
      }),
      z.strictObject({
        kind: z.literal("candidate"),
        groupId: z.string().min(1),
        candidateId: z.string().min(1),
      }),
    ]),
    state: z.enum(["captured", "unknown", "refused"]),
    value: z.union([z.string(), z.number()]).nullable(),
    classification: z.enum([
      "direct_assertion",
      "contextual_answer",
      "correction_candidate",
      "ambiguous_reference",
    ]),
    evidence: z.array(evidenceSchema).min(1).max(20),
  })
  .superRefine((proposal, ctx) => {
    if ((proposal.state === "captured") !== (proposal.value !== null))
      ctx.addIssue({
        code: "custom",
        message:
          "Captured proposals require a value; other states must not have one",
      });
  });

export type ConversationProposal = z.infer<typeof conversationProposalSchema>;
export type TranscriptSegment = z.infer<typeof transcriptSegmentSchema>;

/** Traceability is necessary but never sufficient to commit a model proposal. */
export function verifyEvidence(
  proposal: ConversationProposal,
  segments: TranscriptSegment[],
): boolean {
  const byId = new Map<string, string>();
  for (const segment of segments) {
    if (byId.has(segment.id)) return false;
    byId.set(segment.id, segment.text);
  }
  return proposal.evidence.every(({ segmentId, start, end, quote }) => {
    const text = byId.get(segmentId);
    return (
      text !== undefined &&
      end > start &&
      end <= text.length &&
      text.slice(start, end) === quote
    );
  });
}
