import { applyTurn, answerFor, prepareRepeatRecords } from "../engine/session";
import { isQuestionVisible } from "../survey/census-rules";
import { verifyEvidence } from "./evidence";
import type { Conversation } from "./state";
/** Populate only empty, applicable household fields. Identity and corrections stay pending. */
export function applySafeDraft(conversation: Conversation) {
  if (conversation.session.completed) return 0;
  const pending = conversation.clips
    .filter((c) => c.status !== "excluded")
    .flatMap((clip) =>
      clip.proposals
        .filter((p) => p.status === "pending")
        .map((item) => ({ clip, item })),
    );
  let applied = 0;
  for (const { clip, item } of pending) {
    const p = item.proposal;
    if (
      p.target.kind !== "household" ||
      p.state !== "captured" ||
      p.classification !== "direct_assertion"
    )
      continue;
    const target = { fieldId: p.fieldId };
    if (
      answerFor(conversation.session, target)?.state !== "missing" ||
      !isQuestionVisible(conversation.session, target)
    )
      continue;
    const competing = pending.filter(
      (x) =>
        x.item.proposal.target.kind === "household" &&
        x.item.proposal.fieldId === p.fieldId,
    );
    if (
      new Set(
        competing.map((x) =>
          JSON.stringify([x.item.proposal.state, x.item.proposal.value]),
        ),
      ).size > 1
    )
      continue;
    const segments =
      clip.transcript
        ?.match(/[\s\S]{1,4000}/g)
        ?.map((text, i) => ({ id: clip.id + "-" + i, text })) ?? [];
    if (
      !verifyEvidence(p, segments) ||
      p.evidence.some((e) => /[?？]/.test(e.quote))
    )
      continue;
    const quote = p.evidence.map((e) => e.quote).join("\n");
    if (quote.length > 4000) continue;
    const result = applyTurn(conversation.session, {
      id: item.id,
      revision: conversation.session.revision,
      source: "sarvam",
      transcript: quote,
      patches: [
        { target, value: p.value, state: p.state, correction: false, quote },
      ],
    });
    if (result.errors.length || result.conflicts.length) continue;
    conversation.session = prepareRepeatRecords(result.session);
    item.status = "accepted";
    applied++;
  }
  if (applied)
    conversation.audit.push({
      at: Date.now(),
      action: `Populated ${applied} empty household draft fields from supported transcript evidence; final review required`,
    });
  return applied;
}
