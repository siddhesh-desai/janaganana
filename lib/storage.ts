import { supportedLocale } from "./supported-locales";
import {
  sessionSchema,
  reconcileApplicability,
  fieldFor,
  answerFor,
  targets,
  validValue,
  problems,
  type Session,
} from "./engine/session";
const KEY = "janaganana.draft.v1";
export function saveDraft(session: Session) {
  localStorage.setItem(KEY, JSON.stringify(session));
}
export function loadDraft(): Session | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  const session = sessionSchema.parse(JSON.parse(raw));
  const groupIds = session.definition.groups.map((g) => g.id);
  if (
    Object.keys(session.data.groups).some((id) => !groupIds.includes(id)) ||
    groupIds.some((id) => !session.data.groups[id])
  )
    throw new Error("Draft groups do not match the saved survey.");
  for (const group of session.definition.groups) {
    const records = session.data.groups[group.id];
    if (
      records.length > group.maxRecords ||
      new Set(records.map((r) => r.id)).size !== records.length
    )
      throw new Error("Invalid draft records.");
  }
  for (const target of targets(session)) {
    const answer = answerFor(session, target),
      field = fieldFor(session, target)!;
    if (
      !answer ||
      (answer.state !== "missing" &&
        validValue(field, answer.value, answer.state))
    )
      throw new Error("Invalid saved answer.");
  }
  if (session.completed && problems(session).length)
    throw new Error("Saved confirmation is invalid.");
  return reconcileApplicability({
    ...session,
    locale: supportedLocale(session.locale),
  });
}
export function clearDraft() {
  localStorage.removeItem(KEY);
}
