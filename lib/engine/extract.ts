import type { FieldDefinition } from "../survey/schema";
import {
  choiceInput,
  isNotApplicable,
  notApplicable,
  parseFieldInput,
} from "../survey/input";
import { fieldFor, type Patch, type Session, type Target } from "./session";
import { interviewCommand, numberedChoice } from "../interview-dialogue";

// Provider boundary: future AI adapters propose the same patches and never mutate a session.
export interface ExtractionProvider {
  id: string;
  extract(input: ExtractionInput): ExtractionResult | Promise<ExtractionResult>;
}
export type ExtractionInput = {
  session: Session;
  active: Target;
  transcript: string;
};
export type ExtractionResult = { patches: Patch[]; clarification?: string };
const numberWords: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  शून्य: 0,
  एक: 1,
  दोन: 2,
  दो: 2,
  तीन: 3,
  तिघे: 3,
  चार: 4,
  पाच: 5,
  पांच: 5,
  सहा: 6,
  छह: 6,
  सात: 7,
  आठ: 8,
  नऊ: 9,
  नौ: 9,
  दहा: 10,
  दस: 10,
  बारा: 12,
  बारह: 12,
  वीस: 20,
  बीस: 20,
  तीस: 30,
  चाळीस: 40,
  चालीस: 40,
  बेचाळीस: 42,
  बयालीस: 42,
  अडतीस: 38,
  अड़तीस: 38,
  एकोणचाळीस: 39,
  उनतालीस: 39,
};
export const normalise = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[०-९]/g, (c) => String("०१२३४५६७८९".indexOf(c)));
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function includesWord(text: string, word: string) {
  return new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped(normalise(word))}(?![\\p{L}\\p{N}])`,
    "u",
  ).test(text);
}
function numbers(s: string): number[] {
  const text = normalise(s);
  const tokens = text.match(/-?\d+|[\p{L}\p{M}]+/gu) ?? [];
  const result: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (/^-?\d+$/.test(token)) result.push(Number(token));
    else if (token in numberWords) {
      let value = numberWords[token];
      if (
        value >= 20 &&
        value % 10 === 0 &&
        (numberWords[tokens[i + 1]] ?? 0) > 0 &&
        numberWords[tokens[i + 1]] < 10
      )
        value += numberWords[tokens[++i]];
      result.push(value);
    }
  }
  return result;
}
function fieldValue(
  field: FieldDefinition,
  raw: string,
  active: boolean,
): string | number | undefined {
  const text = normalise(raw).trim();
  if (field.officialNumber && !active) return undefined;
  if (active && field.allowNotApplicable && isNotApplicable(raw))
    return notApplicable;
  // Normalize the active structured answer and language-list formatting.
  if (
    field.type === "date" ||
    field.format ||
    field.id === "pe14" ||
    (field.officialNumber && field.type === "integer")
  )
    return active ? parseFieldInput(field, raw) : undefined;
  if (field.officialNumber && field.type === "text")
    return active && raw.trim().length <= 200 ? raw.trim() : undefined;
  if (field.type === "select") {
    const direct = active ? choiceInput(field, raw) : undefined;
    if (direct !== undefined) return direct;
    // Check only the clause for this field: another field may legitimately say “not applicable”.
    const clauses = raw
      .split(/[,;.!।\n]/)
      .map((clause) => clause.trim())
      .filter(Boolean);
    const explicitChoices = clauses
      .map((clause) => choiceInput(field, clause))
      .filter((value) => value !== undefined);
    if (new Set(explicitChoices).size > 1) return undefined;
    const relevant =
      clauses.find((clause) =>
        field.options.some((option) =>
          [
            option.value.replaceAll("_", " "),
            ...Object.values(option.label),
            ...option.aliases,
          ].some((alias) => includesWord(normalise(clause), alias)),
        ),
      ) ?? raw;
    if (/\b(?:not|isn't|don't|doesn't|no)\b|नहीं|नही/u.test(normalise(relevant)))
      return choiceInput(field, relevant);
    const numbered = active ? numberedChoice(field, raw) : undefined;
    if (numbered) return numbered;
    const options = field.options
      .map((o) => ({
        option: o,
        matches: [
          o.value.replaceAll("_", " "),
          ...Object.values(o.label),
          ...o.aliases,
        ]
          .map(normalise)
          .filter((a) => includesWord(text, a)),
      }))
      .filter((o) => o.matches.length);
    // Prefer a longer phrase (higher secondary) over its substring (secondary).
    const matches = options.filter(
      (a) =>
        !options.some(
          (b) =>
            a !== b &&
            a.matches.every((x) =>
              b.matches.some((y) => y.includes(x) && y !== x),
            ),
        ),
    );
    return matches.length === 1 ? matches[0].option.value : undefined;
  }
  const hint = [...field.hints]
    .sort((a, b) => b.length - a.length)
    .find((h) => includesWord(text, h));
  if (field.type === "integer") {
    const direct = active ? parseFieldInput(field, raw) : undefined;
    if (typeof direct === "number") return direct;
    if (/\d[.,]\d|\b(?:point|decimal)\b/u.test(text)) return undefined;
    if (!active && !hint) return undefined;
    let candidates = numbers(text);
    if (hint) {
      const index = text.indexOf(normalise(hint));
      const after = numbers(
        text.slice(index + hint.length).split(/[,;.!।]/)[0],
      );
      const before = numbers(
        text
          .slice(0, index)
          .split(/[,;.!।]/)
          .at(-1) ?? "",
      );
      candidates =
        after.length === 1 ? after : before.length === 1 ? before : candidates;
    }
    return candidates.length === 1 ? candidates[0] : undefined;
  }
  if (hint) {
    const offset = normalise(raw).indexOf(normalise(hint));
    const value = raw
      .slice(offset + hint.length)
      .replace(/^\s*(?:is\b|आहे|है|[:：])?\s*/u, "")
      .split(/[,;.!।\n]/)[0]
      .trim()
      .replace(/\s+(?:आहे|है)$/u, "");
    if (value && !numbers(value).length) return value;
  }
  if (
    active &&
    !/[,;.!।\n]/.test(raw) &&
    !numbers(raw).length &&
    raw.trim().length <= 200
  )
    return raw.trim();
  return undefined;
}
export const ruleProvider: ExtractionProvider = {
  id: "local-rules-v1",
  extract({ session, active, transcript }) {
    const raw = transcript.trim(),
      text = normalise(raw);
    if (!raw || raw.length > 4000)
      return {
        patches: [],
        clarification: "Use a short answer, up to 4,000 characters.",
      };
    if (interviewCommand(raw))
      return {
        patches: [],
        clarification: "Please answer again, or select an option on screen.",
      };
    if (
      /ignore (?:all |previous |the )*instructions|system prompt|set all|सर्व.*भरा/i.test(
        raw,
      )
    )
      return {
        patches: [],
        clarification: "Please provide survey answers only.",
      };
    let target = active;
    if (active.groupId) {
      const group = session.definition.groups.find(
        (g) => g.id === active.groupId,
      )!;
      const records = session.data.groups[group.id];
      const displayField = group.fields.find(
        (f) => f.id === group.displayField,
      )!;
      const introducingName =
        active.fieldId === group.displayField &&
        displayField.hints.some((h) => includesWord(text, h));
      const named = introducingName
        ? []
        : records.filter((r) => {
            const name = r.answers[group.displayField]?.value;
            return (
              typeof name === "string" &&
              name.trim().length > 1 &&
              text.includes(normalise(name))
            );
          });
      if (named.length > 1)
        return {
          patches: [],
          clarification:
            "More than one member matches that name. Select the intended member.",
        };
      if (named.length === 1) target = { ...active, recordId: named[0].id };
      else if (
        /\b(he|she|her|his|their|him)\b|तिचं|त्याचं|उसकी|उसका/u.test(text) &&
        records.length > 1
      )
        return {
          patches: [],
          clarification:
            "Please use the member’s name or select their field and give a direct answer.",
        };
    }
    const activeField = fieldFor(session, target);
    if (!activeField)
      return { patches: [], clarification: "Select a question first." };
    const unknown = /^(?:unknown|don.t know|माहीत नाही|पता नहीं)[.!।]?$/iu.test(
      raw,
    );
    const refused =
      /^(?:refused|decline|prefer not to say|सांगायचे नाही|नहीं बताना)[.!।]?$/iu.test(
        raw,
      );
    if (unknown || refused)
      return {
        patches: [
          {
            target,
            value: null,
            state: unknown ? "unknown" : "refused",
            correction: false,
            quote: raw,
          },
        ],
      };
    const correction =
      /\b(no|actually|correct|correction|change|instead)\b|नाही|दुरुस्ती|नहीं|सुधार/u.test(
        text,
      );
    const fields = target.groupId
      ? session.definition.groups.find((g) => g.id === target.groupId)!.fields
      : session.definition.fields;
    const patches: Patch[] = [];
    for (const field of fields) {
      const isActive = field.id === target.fieldId;
      const value = fieldValue(field, raw, isActive);
      if (value !== undefined) {
        const fieldTarget = { ...target, fieldId: field.id };
        // Explicit correction only affects a single identified field; otherwise ask to resolve a conflict.
        const clauses = raw
          .split(/[,;.!।\n]/)
          .map((s) => s.trim())
          .filter(Boolean);
        const quote =
          field.type === "date" || field.format
            ? raw
            : (clauses.find((clause) =>
                field.hints.some((h) => includesWord(normalise(clause), h)),
              ) ??
              clauses.find(
                (clause) =>
                  field.type === "select" &&
                  field.options
                    .find((o) => o.value === value)
                    ?.aliases.some((a) => includesWord(normalise(clause), a)),
              ) ??
              (clauses.length === 1 ? clauses[0] : raw));
        patches.push({
          target: fieldTarget,
          value,
          state: "captured",
          correction:
            correction &&
            (isActive || field.hints.some((h) => includesWord(text, h))),
          quote,
        });
      }
    }
    // Avoid treating an entire multi-field sentence as an active free-text value.
    if (
      patches.length > 1 &&
      activeField.type === "text" &&
      !activeField.hints.some((h) => includesWord(text, h))
    ) {
      const index = patches.findIndex(
        (p) => p.target.fieldId === activeField.id,
      );
      if (index >= 0) patches.splice(index, 1);
    }
    return {
      patches,
      clarification: patches.length
        ? undefined
        : "Try a direct answer to this question. You can also edit any field below.",
    };
  },
};
