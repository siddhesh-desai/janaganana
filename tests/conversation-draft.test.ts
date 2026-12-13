import { expect, it } from "vitest";
import { createSession, answerFor } from "../lib/engine/session";
import { censusSurveys, houselistingSurvey } from "../lib/survey/census";
import { applySafeDraft } from "../lib/conversation/apply-draft";
import type { Conversation } from "../lib/conversation/state";
function fixture() {
  const session = createSession(
    censusSurveys.find((s) => s.fields.some((f) => f.id === "memberCount"))!,
    "en-IN",
    "conversation",
  );
  const transcript = "There are three people in our household.";
  const c: Conversation = {
    id: session.id,
    owner: "test",
    revision: 0,
    session,
    state: "ready",
    createdAt: Date.now(),
    audit: [],
    clips: [
      {
        id: "clip",
        hash: "test",
        status: "done",
        transcript,
        proposals: [
          {
            id: "count",
            status: "pending",
            proposal: {
              fieldId: "memberCount",
              target: { kind: "household" },
              state: "captured",
              value: 3,
              classification: "direct_assertion",
              evidence: [
                {
                  segmentId: "clip-0",
                  start: 0,
                  end: transcript.length,
                  quote: transcript,
                },
              ],
            },
          },
        ],
      },
    ],
  };
  return c;
}
it("fills explicit household count, allocates members and does not repeat the capture", () => {
  const c = fixture();
  expect(applySafeDraft(c)).toBe(1);
  expect(answerFor(c.session, { fieldId: "memberCount" })?.value).toBe(3);
  expect(Object.values(c.session.data.groups)[0]).toHaveLength(3);
  expect(applySafeDraft(c)).toBe(0);
});
it("normalizes spoken identifiers in conversation draft proposals", () => {
  const c = fixture();
  c.session = createSession(houselistingSurvey, "en-IN", "conversation");
  const transcript = "Thirty four";
  c.clips[0].transcript = transcript;
  Object.assign(c.clips[0].proposals[0].proposal, {
    fieldId: "hlo1",
    value: transcript,
    evidence: [
      {
        segmentId: "clip-0",
        start: 0,
        end: transcript.length,
        quote: transcript,
      },
    ],
  });
  expect(applySafeDraft(c)).toBe(1);
  expect(answerFor(c.session, { fieldId: "hlo1" })?.value).toBe("34");
  expect(answerFor(c.session, { fieldId: "hlo1" })?.evidence?.quote).toBe(
    transcript,
  );
});
it("holds competing values, member identity and existing-value corrections for review", () => {
  const c = fixture();
  c.clips[0].proposals.push({
    ...structuredClone(c.clips[0].proposals[0]),
    id: "conflict",
    proposal: { ...c.clips[0].proposals[0].proposal, value: 4 },
  });
  expect(applySafeDraft(c)).toBe(0);
  c.clips[0].proposals.pop();
  applySafeDraft(c);
  const item = c.clips[0].proposals[0];
  item.status = "pending";
  item.proposal.value = 4;
  expect(applySafeDraft(c)).toBe(0);
  item.proposal.target = {
    kind: "candidate",
    groupId: c.session.definition.groups[0].id,
    candidateId: "person",
  };
  expect(applySafeDraft(c)).toBe(0);
});
it("rejects unsupported evidence and questions even when the model labels them assertions", () => {
  const c = fixture();
  c.clips[0].proposals[0].proposal.evidence[0].quote = "Unsupported quote";
  expect(applySafeDraft(c)).toBe(0);
});
