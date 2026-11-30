import type { Session, Target } from "../engine/session";
import { isValidDate, todayISO } from "./spoken-date";

/** Calendar arithmetic: a birthday on the reference day has already occurred. */
export function completedYears(birthDate: string, asOf: string) {
  if (!isValidDate(birthDate) || !isValidDate(asOf) || birthDate > asOf)
    return undefined;
  return (
    Number(asOf.slice(0, 4)) -
    Number(birthDate.slice(0, 4)) -
    (asOf.slice(5) < birthDate.slice(5) ? 1 : 0)
  );
}

export function ageReferenceDate(session: Session) {
  const started = new Date(session.createdAt);
  return Number.isFinite(started.getTime()) ? todayISO(started) : undefined;
}

export function derivedAge(session: Session, target: Target) {
  if (
    session.definition.id !== "janagananaPopulation" ||
    target.fieldId !== "pe4Age" ||
    !target.groupId
  )
    return undefined;
  const group = session.definition.groups.find((g) => g.id === target.groupId);
  if (group?.fields.find((f) => f.id === "pe4")?.type !== "date")
    return undefined;
  const birth = session.data.groups[target.groupId]?.find(
    (record) => record.id === target.recordId,
  )?.answers.pe4;
  const asOf = ageReferenceDate(session);
  if (birth?.state !== "captured" || typeof birth.value !== "string" || !asOf)
    return undefined;
  const value = completedYears(birth.value, asOf);
  return value === undefined ? undefined : { value, asOf, fieldId: "pe4" };
}
