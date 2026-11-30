import type { Session, Target } from "../engine/session";
import type { FieldDefinition } from "./schema";
import { notApplicable } from "./input";
import { ageReferenceDate, completedYears } from "./census-derived";

function valueFor(session: Session, target: Target, fieldId: string) {
  const answers = target.groupId
    ? session.data.groups[target.groupId]?.find(
        (record) => record.id === target.recordId,
      )?.answers
    : session.data.answers;
  const answer = answers?.[fieldId];
  return answer?.state === "captured" ? answer.value : undefined;
}

// The housing schedule's column numbers are one higher than Gazette item numbers.
export function canMarkNotApplicable(
  session: Session,
  target: Target,
  field: FieldDefinition,
): boolean {
  if (!field.allowNotApplicable) return false;
  if (session.definition.id === "janagananaHouselisting") {
    const use = valueFor(session, target, "hlo6");
    const nonResidential = [
      "shop",
      "school",
      "hotel",
      "hospital",
      "factory",
      "worship",
      "other",
      "vacant",
    ].includes(String(use));
    const institutional = String(valueFor(session, target, "hlo8")) === "999";
    const n = field.officialNumber ?? 0;
    if (n === 7 || (n >= 8 && n <= 10)) return nonResidential;
    if (n >= 11 && n <= 33 && (nonResidential || institutional)) return true;
    if (n === 20)
      return ["public", "open"].includes(
        String(valueFor(session, target, "hlo19")),
      );
    if (n === 24) return valueFor(session, target, "hlo23") === "no_cooking";
    return false;
  }
  if (session.definition.id === "janagananaPopulation") {
    const n = field.officialNumber;
    const marital = valueFor(session, target, "pe5");
    if (n === 6 || n === 7) return marital === "never_married";
    if ([19, 20, 21, 22, 25].includes(n ?? 0))
      return valueFor(session, target, "pe18") === "no";
    if (n === 31 || n === 32)
      return (
        valueFor(session, target, "pe3") === "male" ||
        marital === "never_married"
      );
    if (n === 33)
      return (
        valueFor(session, target, "pe3") === "male" ||
        ["never_married", "widowed", "divorced", "separated"].includes(
          String(marital),
        )
      );
  }
  return true;
}

/** Only skip questions whose scope is explicitly determined by earlier answers. */
export function isQuestionSkipped(session: Session, target: Target): boolean {
  const field = target.groupId
    ? session.definition.groups
        .find((group) => group.id === target.groupId)
        ?.fields.find((candidate) => candidate.id === target.fieldId)
    : session.definition.fields.find(
        (candidate) => candidate.id === target.fieldId,
      );
  if (!field) return false;
  const n = field.officialNumber ?? 0;
  const conditional =
    session.definition.id === "janagananaHouselisting"
      ? n >= 7 && n <= 33
      : session.definition.id === "janagananaPopulation" &&
        [6, 7, 19, 20, 21, 22, 25, 31, 32, 33].includes(n);
  return !!conditional && canMarkNotApplicable(session, target, field);
}

/** Resolve controlling questions before showing their dependent inputs.
 * Unknown/declined answers leave follow-ups available for an explicit response.
 */
export function isQuestionVisible(session: Session, target: Target): boolean {
  if (isQuestionSkipped(session, target)) return false;
  let dependencies: string[] = [];
  if (session.definition.id === "janagananaPopulation") {
    if (target.fieldId === "pe4Age") dependencies = ["pe4"];
    if (["pe6", "pe7"].includes(target.fieldId)) dependencies = ["pe5"];
    if (["pe19", "pe20", "pe21", "pe22", "pe25"].includes(target.fieldId))
      dependencies = ["pe18"];
    if (["pe31", "pe32", "pe33"].includes(target.fieldId))
      dependencies = ["pe3", "pe5"];
  }
  if (session.definition.id === "janagananaHouselisting") {
    const n = Number(target.fieldId.replace("hlo", ""));
    if (n >= 7 && n <= 33) dependencies = ["hlo6"];
    if (n >= 11 && n <= 33) dependencies.push("hlo8");
    if (n === 20) dependencies.push("hlo19");
    if (n === 24) dependencies.push("hlo23");
  }
  const answers = target.groupId
    ? session.data.groups[target.groupId]?.find(
        (record) => record.id === target.recordId,
      )?.answers
    : session.data.answers;
  return dependencies.every(
    (id) => answers?.[id] && answers[id].state !== "missing",
  );
}

export function censusValueError(
  session: Session,
  target: Target,
  field: FieldDefinition,
  value: string | number | null,
): string | null {
  if (
    session.definition.id === "janagananaPopulation" &&
    target.fieldId === "pe4" &&
    field.type === "date" &&
    typeof value === "string"
  ) {
    const asOf = ageReferenceDate(session);
    const age = asOf ? completedYears(value, asOf) : undefined;
    if (age === undefined || age > 125)
      return "Enter a date of birth giving an age between 0 and 125 on the interview start date.";
  }
  if (value === notApplicable && !canMarkNotApplicable(session, target, field))
    return "This question applies to the current answers. Enter an answer, or use Unknown or Declined.";
  if (value !== notApplicable && isQuestionSkipped(session, target))
    return "This question is not applicable to the current answers.";
  if (typeof value !== "number") return null;
  if (
    session.definition.id === "janagananaHouselisting" &&
    target.fieldId === "hlo15"
  ) {
    const people = valueFor(session, target, "hlo9");
    if (typeof people === "number" && value * 2 > people)
      return "Married couples cannot account for more people than the household size.";
  }
  if (session.definition.id === "janagananaPopulation") {
    const age = valueFor(session, target, "pe4Age");
    if (
      ["pe6", "pe29"].includes(target.fieldId) &&
      typeof age === "number" &&
      value > age
    )
      return "This number cannot exceed the member’s age.";
    const everBorn = valueFor(session, target, "pe32");
    if (
      ["pe31", "pe33"].includes(target.fieldId) &&
      typeof everBorn === "number" &&
      value > everBorn
    )
      return "This count cannot exceed the number of children ever born alive.";
  }
  return null;
}
