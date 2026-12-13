import { randomUUID } from "node:crypto";
import {
  addRecord,
  answerFor,
  fieldFor,
  applyTurn,
  prepareRepeatRecords,
  type Target,
} from "../engine/session";
import { isQuestionSkipped } from "../survey/census-rules";
import type { Conversation, Clip } from "./state";
import type { InterviewOutput } from "../server/providers/interview";
/** Apply a typed, evidenced draft. Existing answers and ambiguous identities remain reviewable conflicts. */
export function populateInterview(
  c: Conversation,
  output: InterviewOutput,
  clipIds: string[],
) {
  const sources = c.clips.filter(
    (clip) => clipIds.includes(clip.id) && clip.status !== "excluded",
  );
  const transcript = sources.map((clip) => clip.transcript ?? "").join("\n");
  const warnings: string[] = [],
    assumptions: string[] = [];
  const generated: Clip = {
    id: randomUUID(),
    hash: "structured-draft",
    status: "done",
    transcript: "",
    proposals: [],
  };
  const evidence = output.evidence;
  if (output.rosterComplete && output.household.memberCount === null) {
    const group = c.session.definition.groups[0];
    const rows = group ? (output.groups[group.id] ?? []) : [];
    const quotes = rows.flatMap(
      (row) =>
        evidence.find(
          (e) =>
            e.entityId === row.entityId &&
            e.groupId === group.id &&
            e.fieldId === group.displayField,
        )?.quotes ?? [],
    );
    if (rows.length && quotes.length >= rows.length) {
      output.household.memberCount = rows.length;
      evidence.push({
        fieldId: "memberCount",
        entityId: null,
        groupId: null,
        quotes,
        inferred: true,
        reason:
          "Count derived from the stated complete household roster; verify during review",
      });
    }
  }
  const apply = (
    target: Target,
    value: unknown,
    entityId: string | null,
    groupId: string | null,
  ) => {
    if (value === null || value === undefined) return;
    const ev = evidence.find(
      (e) =>
        e.entityId === entityId &&
        e.groupId === groupId &&
        e.fieldId === target.fieldId,
    );
    if (
      !ev ||
      !ev.quotes.length ||
      ev.quotes.some((q) => !q.trim() || !transcript.includes(q))
    ) {
      warnings.push(
        `${fieldFor(c.session, target)?.label[output.language] ?? target.fieldId}: supporting transcript evidence is missing`,
      );
      return;
    }
    const quote = ev.quotes.join("\n");
    if (quote.length > 4000) {
      warnings.push(
        `${target.fieldId}: source evidence exceeds the turn limit`,
      );
      return;
    }
    if (ev.inferred)
      assumptions.push(
        `${fieldFor(c.session, target)?.label[output.language] ?? target.fieldId}: ${ev.reason ?? "Inferred from interview; verify before submission"}`,
      );
    if (isQuestionSkipped(c.session, target)) return;
    const current = answerFor(c.session, target);
    if (current?.state === "captured" && current.value === value) return;
    const patch = {
      target,
      value: value as string | number,
      state: "captured" as const,
      correction: false,
      quote,
    };
    const result = applyTurn(c.session, {
      id: randomUUID(),
      revision: c.session.revision,
      source: "sarvam",
      transcript: quote,
      patches: [patch],
    });
    if (result.errors.length) {
      warnings.push(...result.errors);
      return;
    }
    if (result.conflicts.length) {
      generated.proposals.push({
        id: randomUUID(),
        status: "pending",
        proposal: {
          fieldId: target.fieldId,
          target: target.groupId
            ? {
                kind: "record",
                groupId: target.groupId,
                recordId: target.recordId!,
              }
            : { kind: "household" },
          value: patch.value,
          state: "captured",
          classification: "correction_candidate",
          evidence: ev.quotes.map((q) => {
            const clip = sources.find((s) => s.transcript?.includes(q))!;
            const start = clip.transcript!.indexOf(q);
            return {
              segmentId: clip.id,
              start,
              end: start + q.length,
              quote: q,
            };
          }),
        },
      });
      return;
    }
    c.session = prepareRepeatRecords(result.session);
  };
  // Supersede only unresolved machine proposals, preserving prior dispositions in the audit history.
  for (const clip of c.clips)
    for (const p of clip.proposals)
      if (p.status === "pending") p.status = "rejected";
  for (const field of c.session.definition.fields)
    apply({ fieldId: field.id }, output.household[field.id], null, null);
  for (const group of c.session.definition.groups) {
    const rows = output.groups[group.id] ?? [];
    const used = new Set<string>();
    if (rows.length > group.maxRecords)
      throw new Error("Model roster exceeds the survey limit");
    const entityIds = new Set<string>();
    for (const row of rows) {
      if (entityIds.has(row.entityId))
        throw new Error("Duplicate model person identifier");
      entityIds.add(row.entityId);
      const name = row.answers[group.displayField];
      const records = c.session.data.groups[group.id];
      const matches = records.filter(
        (r) =>
          typeof name === "string" &&
          String(r.answers[group.displayField]?.value ?? "")
            .trim()
            .toLocaleLowerCase() === name.trim().toLocaleLowerCase() &&
          !used.has(r.id),
      );
      let record =
        matches.length === 1
          ? matches[0]
          : records.find(
              (r) =>
                !used.has(r.id) &&
                r.answers[group.displayField]?.state === "missing" &&
                Object.values(r.answers).every(
                  (a) =>
                    a.state === "missing" ||
                    (!a.evidence && a.state === "captured"),
                ),
            );
      if (!record && matches.length === 0) {
        const next = addRecord(c.session, group.id);
        if (next === c.session) {
          warnings.push(
            `${group.id}: household count/member identity needs reconciliation`,
          );
          continue;
        }
        c.session = next;
        record = c.session.data.groups[group.id].find(
          (r) => !records.some((old) => old.id === r.id),
        );
      }
      if (!record || matches.length > 1) {
        warnings.push(
          `${group.id}: ambiguous person identity; enter these answers manually`,
        );
        continue;
      }
      used.add(record.id);
      for (const field of group.fields)
        apply(
          { groupId: group.id, recordId: record.id, fieldId: field.id },
          row.answers[field.id],
          row.entityId,
          group.id,
        );
    }
    if (
      rows.length &&
      output.household.memberCount === null &&
      !output.rosterComplete
    )
      warnings.push(
        "Confirm total household size: the people described may be a partial roster.",
      );
  }
  if (generated.proposals.length) c.clips.push(generated);
  // The model detects spoken language; the enumerator chooses the UI/transcript language.
  c.session.locale = c.transcriptLocale ?? c.session.locale;
  c.analysis = {
    status: "done",
    clipIds,
    warnings: [...new Set(warnings)],
    assumptions: [...new Set(assumptions)],
  };
  c.audit.push({
    at: Date.now(),
    action:
      "Structured interview draft populated; explicit final review required",
  });
  return c;
}
