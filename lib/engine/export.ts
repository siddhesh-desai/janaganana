import { targets, answerFor, type Session } from "./session";

export function exportJSON(session: Session): string {
  if (!session.completed)
    throw new Error("Confirm the record before exporting.");
  return JSON.stringify(
    {
      schemaVersion: "survey-response-v1",
      synthetic: true,
      survey: session.definition,
      sessionId: session.id,
      locale: session.locale,
      mode: session.mode,
      confirmed: true,
      revision: session.revision,
      createdAt: session.createdAt,
      responses: session.data,
      corrections: session.history.map((entry, i) => ({
        description: entry.description,
        before: entry.before,
        after: session.history[i + 1]?.before ?? session.data,
      })),
    },
    null,
    2,
  );
}
function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
// Generic long-form CSV: one row per answer, any survey shape, explicit missing/unknown states.
export function exportCSV(session: Session): string {
  if (!session.completed)
    throw new Error("Confirm the record before exporting.");
  const rows: unknown[][] = [
    [
      "session_id",
      "survey_id",
      "survey_version",
      "synthetic",
      "group_id",
      "record_id",
      "field_id",
      "value",
      "state",
      "source",
      "evidence",
      "derived_from",
      "as_of",
    ],
  ];
  for (const target of targets(session)) {
    const answer = answerFor(session, target)!;
    rows.push([
      session.id,
      session.definition.id,
      session.definition.version,
      true,
      target.groupId,
      target.recordId,
      target.fieldId,
      answer.value,
      answer.state,
      answer.derivedFrom ? "calculated" : answer.evidence?.source,
      answer.evidence?.quote,
      answer.derivedFrom?.fieldId,
      answer.derivedFrom?.asOf,
    ]);
  }
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
