import { z } from "zod";
import { interviewModes, type InterviewMode } from "../interview-mode";
import { isValidDate, notApplicable, parseFieldInput } from "../survey/input";
import { todayISO } from "../survey/spoken-date";
import { derivedAge } from "../survey/census-derived";
import {
  canMarkNotApplicable,
  censusValueError,
  isQuestionSkipped,
} from "../survey/census-rules";
import {
  surveySchema,
  tr,
  type FieldDefinition,
  type Locale,
  type SurveyDefinition,
} from "../survey/schema";

const answerSchema = z.object({
  value: z.union([z.string(), z.number(), z.null()]),
  state: z.enum(["missing", "captured", "unknown", "refused"]),
  derivedFrom: z.object({ fieldId: z.string(), asOf: z.string() }).optional(),
  evidence: z
    .object({
      quote: z.string(),
      source: z.enum(["browser", "dictation", "manual", "replay", "sarvam"]),
      turnId: z.string(),
      inferenceReason: z.string().optional(),
    })
    .optional(),
});
const recordSchema = z.object({
  id: z.string(),
  answers: z.record(z.string(), answerSchema),
});
const dataSchema = z.object({
  answers: z.record(z.string(), answerSchema),
  groups: z.record(z.string(), z.array(recordSchema)),
});
const targetSchema = z.object({
  groupId: z.string().optional(),
  recordId: z.string().optional(),
  fieldId: z.string(),
});
const patchSchema = z.object({
  target: targetSchema,
  value: z.union([z.string(), z.number(), z.null()]),
  state: z.enum(["captured", "unknown", "refused"]),
  correction: z.boolean(),
  quote: z.string().min(1).max(4000).optional(),
  inferenceReason: z.string().optional(),
});
export const sessionSchema = z.object({
  mode: z.enum(interviewModes).default("self"),
  id: z.string(),
  definition: surveySchema,
  locale: z.enum(["en-IN", "mr-IN", "hi-IN"]),
  data: dataSchema,
  revision: z.number().int().nonnegative(),
  completed: z.boolean(),
  processedTurns: z.array(z.string()).max(1000),
  history: z
    .array(z.object({ before: dataSchema, description: z.string() }))
    .max(100),
  createdAt: z.string(),
});
export type Answer = z.infer<typeof answerSchema>;
export type Target = z.infer<typeof targetSchema>;
export type Patch = z.infer<typeof patchSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type InputSource = NonNullable<Answer["evidence"]>["source"];
export type Turn = {
  id: string;
  revision: number;
  transcript: string;
  source: InputSource;
  patches: Patch[];
};
export type Problem = { message: string; target?: Target };
export const newId = () => globalThis.crypto.randomUUID();
const blank = (fields: FieldDefinition[]) =>
  Object.fromEntries(
    fields.map((f) => [f.id, { value: null, state: "missing" as const }]),
  );
export function createSession(
  definition: SurveyDefinition,
  locale: Locale,
  mode: InterviewMode = "self",
): Session {
  return {
    mode,
    id: newId(),
    definition: surveySchema.parse(definition),
    locale,
    data: {
      answers: blank(definition.fields),
      groups: Object.fromEntries(definition.groups.map((g) => [g.id, []])),
    },
    revision: 0,
    completed: false,
    processedTurns: [],
    history: [],
    createdAt: new Date().toISOString(),
  };
}
export function fieldFor(session: Session, target: Target) {
  return target.groupId
    ? session.definition.groups
        .find((g) => g.id === target.groupId)
        ?.fields.find((f) => f.id === target.fieldId)
    : session.definition.fields.find((f) => f.id === target.fieldId);
}
export function answersFor(session: Session, target: Target) {
  if (!target.groupId && !target.recordId) return session.data.answers;
  return session.data.groups[target.groupId ?? ""]?.find(
    (r) => r.id === target.recordId,
  )?.answers;
}
/** Controls and spoken options use the same applicability rules as validation. */
export function entryFieldFor(session: Session, target: Target) {
  const field = fieldFor(session, target);
  if (
    !field ||
    !field.allowNotApplicable ||
    canMarkNotApplicable(session, target, field)
  )
    return field;
  return {
    ...field,
    allowNotApplicable: false,
    options: field.options.filter((option) => option.value !== notApplicable),
  };
}
export function answerError(
  session: Session,
  target: Target,
  value: string | number | null,
  state: Patch["state"],
) {
  const field = fieldFor(session, target);
  if (!field) return "Unknown field.";
  const calculated = derivedAge(session, target);
  if (calculated && (state !== "captured" || value !== calculated.value))
    return "Age is calculated from date of birth. Correct the date of birth to change it.";
  return (
    validValue(field, value, state) ??
    (state === "captured"
      ? censusValueError(session, target, field, value)
      : null)
  );
}
export function answerFor(
  session: Session,
  target: Target,
): Answer | undefined {
  return answersFor(session, target)?.[target.fieldId];
}
export function targets(session: Session): Target[] {
  return [
    ...session.definition.fields.map((f) => ({ fieldId: f.id })),
    ...session.definition.groups.flatMap((g) =>
      session.data.groups[g.id].flatMap((r) =>
        g.fields.map((f) => ({ groupId: g.id, recordId: r.id, fieldId: f.id })),
      ),
    ),
  ];
}
export function validValue(
  field: FieldDefinition,
  value: string | number | null,
  state: Patch["state"],
): string | null {
  if (state !== "captured")
    return field.allowUnknown && value === null
      ? null
      : "This answer needs a known value.";
  if (field.allowNotApplicable && value === notApplicable) return null;
  if (
    field.type === "date" &&
    (typeof value !== "string" || !isValidDate(value) || value > todayISO())
  )
    return "Say a complete date, such as 15 August 1990 or 15/08/1990. Use a real date no later than today.";
  if (
    field.format === "mobile" &&
    (typeof value !== "string" || !/^\d{10}$/.test(value))
  )
    return "Enter a 10-digit mobile number.";
  if (
    field.format === "aadhaar" &&
    (typeof value !== "string" || !/^\d{12}$/.test(value))
  )
    return "Enter a 12-digit Aadhaar number.";
  if (field.type === "integer") {
    if (typeof value !== "number" || !Number.isSafeInteger(value))
      return "Use a whole number.";
    if (
      (field.min !== undefined && value < field.min) ||
      (field.max !== undefined && value > field.max)
    )
      return `Use a value between ${field.min ?? "−∞"} and ${field.max ?? "∞"}.`;
  } else if (typeof value !== "string" || !value.trim() || value.length > 200)
    return "Enter an answer between 1 and 200 characters.";
  if (field.type === "select" && !field.options.some((o) => o.value === value))
    return "Choose one of the available answers.";
  return null;
}
function remember(session: Session, description: string): Session {
  return {
    ...structuredClone(session),
    revision: session.revision + 1,
    history: [
      ...session.history.slice(-99),
      { before: structuredClone(session.data), description },
    ],
  };
}
export function addRecord(session: Session, groupId: string): Session {
  const group = session.definition.groups.find((g) => g.id === groupId);
  if (
    session.completed ||
    !group ||
    session.data.groups[groupId].length >= group.maxRecords
  )
    return session;
  const next = remember(session, "Added a record");
  next.data.groups[groupId].push({ id: newId(), answers: blank(group.fields) });
  return next;
}
export function removeRecord(
  session: Session,
  groupId: string,
  recordId: string,
): Session {
  if (
    session.completed ||
    !session.data.groups[groupId]?.some((r) => r.id === recordId)
  )
    return session;
  const next = remember(session, "Removed a record");
  next.data.groups[groupId] = next.data.groups[groupId].filter(
    (r) => r.id !== recordId,
  );
  return next;
}
// Allocate empty slots only from an explicit count. No demographic answers are inferred.
export function prepareRepeatRecords(session: Session): Session {
  let next = session;
  for (const constraint of session.definition.constraints) {
    if (constraint.type !== "countEquals") continue;
    const count = session.data.answers[constraint.fieldId]?.value;
    const group = session.definition.groups.find(
      (g) => g.id === constraint.groupId,
    )!;
    if (typeof count !== "number" || count > group.maxRecords) continue;
    while (next.data.groups[group.id].length < count)
      next = addRecord(next, group.id);
  }
  return next;
}
/** Derived skips have no respondent evidence and are cleared when scope changes. */
export function reconcileApplicability(session: Session): Session {
  const next = structuredClone(session);
  for (const target of targets(next)) {
    const answer = answerFor(next, target)!;
    const calculated = derivedAge(next, target);
    if (calculated) {
      answersFor(next, target)![target.fieldId] = {
        value: calculated.value,
        state: "captured",
        derivedFrom: { fieldId: calculated.fieldId, asOf: calculated.asOf },
      };
      continue;
    }
    if (answer.derivedFrom) {
      answersFor(next, target)![target.fieldId] = {
        value: null,
        state: "missing",
      };
      continue;
    }
    if (isQuestionSkipped(next, target)) {
      answersFor(next, target)![target.fieldId] = {
        value: notApplicable,
        state: "captured",
      };
    } else if (answer.value === notApplicable && !answer.evidence) {
      answersFor(next, target)![target.fieldId] = {
        value: null,
        state: "missing",
      };
    }
  }
  return next;
}
export function applyTurn(
  session: Session,
  turn: Turn,
): { session: Session; errors: string[]; conflicts: Patch[] } {
  const unchanged = (errors: string[] = [], conflicts: Patch[] = []) => ({
    session,
    errors,
    conflicts,
  });
  if (session.completed)
    return unchanged(["Reopen the record before editing."]);
  if (session.processedTurns.includes(turn.id)) return unchanged();
  if (turn.revision !== session.revision)
    return unchanged(["The record changed. Review and try this answer again."]);
  if (!turn.transcript.trim() || turn.transcript.length > 4000)
    return unchanged(["Keep each answer between 1 and 4,000 characters."]);
  if (session.processedTurns.length >= 1000)
    return unchanged([
      "This demo session has reached its turn limit. Start a new interview.",
    ]);
  const parsed = z.array(patchSchema).max(100).safeParse(turn.patches);
  if (!parsed.success)
    return unchanged(["Invalid extraction response. No answers changed."]);
  const conflicts: Patch[] = [],
    seen = new Set<string>();
  for (const patch of parsed.data) {
    const field = fieldFor(session, patch.target),
      current = answerFor(session, patch.target);
    if (!field || !current)
      return unchanged(["The answer refers to an unknown field or member."]);
    if (!patch.quote || !turn.transcript.includes(patch.quote))
      return unchanged([
        "The answer is missing exact source evidence. No answers changed.",
      ]);
    const key = JSON.stringify(patch.target);
    if (seen.has(key))
      return unchanged([
        "Several values were proposed for the same field. Please clarify.",
      ]);
    seen.add(key);
    if (
      patch.state === "captured" &&
      field.format === "identifier" &&
      typeof patch.value === "string"
    )
      patch.value = parseFieldInput(field, patch.value);
    const error = answerError(session, patch.target, patch.value, patch.state);
    if (error)
      return unchanged([`${tr(field.label, session.locale)}: ${error}`]);
    if (
      current.state !== "missing" &&
      (current.value !== patch.value || current.state !== patch.state) &&
      !patch.correction
    )
      conflicts.push(patch);
  }
  if (conflicts.length) return unchanged([], conflicts);
  if (!parsed.data.length)
    return unchanged([
      "I couldn’t map that answer safely. Try a shorter answer or edit the field.",
    ]);
  const next = remember(
    session,
    `${turn.source === "replay" ? "Sample replay: " : ""}${parsed.data.some((p) => p.correction) ? "Corrected" : "Captured"} ${parsed.data.length} field${parsed.data.length === 1 ? "" : "s"}`,
  );
  for (const patch of parsed.data) {
    answersFor(next, patch.target)![patch.target.fieldId] = {
      value: patch.value,
      state: patch.state,
      evidence: {
        quote: patch.quote!,
        source: turn.source,
        turnId: turn.id,
        ...(patch.inferenceReason && {
          inferenceReason: patch.inferenceReason,
        }),
      },
    };
  }
  next.processedTurns.push(turn.id);
  return { session: reconcileApplicability(next), errors: [], conflicts: [] };
}
export function undo(session: Session): Session {
  const last = session.history.at(-1);
  if (!last || session.completed) return session;
  return {
    ...session,
    data: structuredClone(last.before),
    history: session.history.slice(0, -1),
    revision: session.revision + 1,
  };
}
export function problems(session: Session): Problem[] {
  const issues: Problem[] = [];
  for (const target of targets(session)) {
    if (isQuestionSkipped(session, target)) continue;
    const field = fieldFor(session, target)!,
      answer = answerFor(session, target)!;
    if (field.required && answer.state === "missing")
      issues.push({
        target,
        message: `${tr(field.label, session.locale)} is still needed.`,
      });
    if (answer.state !== "missing") {
      const error = answerError(session, target, answer.value, answer.state);
      if (error) issues.push({ target, message: error });
    }
  }
  for (const c of session.definition.constraints) {
    const records = session.data.groups[c.groupId];
    const valid =
      c.type === "countEquals"
        ? session.data.answers[c.fieldId]?.value === records.length
        : records.filter((r) => r.answers[c.fieldId]?.value === c.value)
            .length === 1;
    if (!valid) issues.push({ message: tr(c.message, session.locale) });
  }
  return issues;
}
export function progress(session: Session) {
  const required = targets(session).filter(
    (t) => fieldFor(session, t)!.required && !isQuestionSkipped(session, t),
  );
  return {
    total: required.length,
    resolved: required.filter((t) => {
      const answer = answerFor(session, t)!;
      return (
        answer.state !== "missing" &&
        !answerError(session, t, answer.value, answer.state)
      );
    }).length,
  };
}
export function complete(session: Session): Session {
  return problems(session).length
    ? session
    : { ...session, completed: true, revision: session.revision + 1 };
}
export function reopen(session: Session): Session {
  return { ...session, completed: false, revision: session.revision + 1 };
}
export function displayValue(
  field: FieldDefinition,
  answer: Answer,
  locale: Locale,
): string {
  if (answer.state === "missing") return "Not answered";
  if (answer.state === "unknown") return "Unknown";
  if (answer.state === "refused") return "Declined";
  return (
    field.options.find((o) => o.value === answer.value)?.label[locale] ??
    String(answer.value)
  );
}
