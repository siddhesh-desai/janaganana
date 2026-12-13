import type { FieldDefinition } from "./schema";
import {
  asciiDigits,
  cleanSpeech,
  spokenDigits,
  spokenInteger,
} from "./spoken-numbers";
import { spokenDate } from "./spoken-date";
export { asciiDigits } from "./spoken-numbers";
export { isValidDate } from "./spoken-date";

export const notApplicable = "Not applicable";
export function isNotApplicable(input: string) {
  return /^(?:not applicable|n\/?a|लागू नहीं|लागू नाही)$/iu.test(
    cleanSpeech(input),
  );
}

export function choiceInput(
  field: FieldDefinition,
  input: string,
): string | undefined {
  const text = cleanSpeech(input)
    .replace(/^(?:actually|correction|correct|सुधार)[,:]?\s+/u, "")
    .replace(/^(?:i am|i'm|my answer is|answer is|मैं|मेरा जवाब है)\s+/u, "");
  const common: Record<string, string[]> = {
    yes: ["yes", "yeah", "yep", "हाँ", "हां", "जी हाँ", "जी हां", "हाँ जी"],
    no: ["no", "nope", "नहीं", "नही", "जी नहीं", "नहीं जी"],
    never_married: [
      "single",
      "unmarried",
      "not married",
      "never married",
      "अविवाहित",
      "शादी नहीं हुई",
      "मेरी शादी नहीं हुई",
    ],
    married: ["married", "currently married", "शादीशुदा", "विवाहित"],
    male: ["male", "man", "पुरुष", "आदमी"],
    female: ["female", "woman", "महिला", "स्त्री", "औरत"],
    widowed: ["widow", "widower", "widowed", "विधवा", "विधुर"],
    divorced: ["divorced", "तलाकशुदा"],
  };
  const matches = field.options.filter((option) =>
    [
      option.value,
      option.value.replaceAll("_", " "),
      ...Object.values(option.label),
      ...option.aliases,
      ...(Object.hasOwn(common, option.value) ? common[option.value] : []),
    ].some((alias) => cleanSpeech(alias) === text),
  );
  return matches.length === 1 ? matches[0].value : undefined;
}

export function parseFieldInput(
  field: FieldDefinition,
  input: string,
): string | number {
  if (field.allowNotApplicable && isNotApplicable(input)) return notApplicable;
  if (field.id === "pe14" && field.type === "text") {
    const languages = input
      .trim()
      .replace(/[.!।]+$/u, "")
      .split(/[,;\n/、]+|\s*&\s*|\s+(?:and|और|तथा|आणि|व|comma|कॉमा)\s+/iu)
      .map((language) => language.trim())
      .filter(Boolean);
    return languages.join(", ") || input.trim();
  }
  const value = asciiDigits(input.trim());
  if (field.type === "date") return spokenDate(value) ?? value;
  if (field.type === "select") return choiceInput(field, value) ?? value;
  if (field.format === "identifier") {
    // Written identifiers may contain leading zeroes, letters or separators.
    if (/\d/u.test(value)) return value;
    const cardinal = spokenInteger(value);
    if (cardinal !== undefined && cardinal >= 0) return String(cardinal);
    return spokenDigits(value) ?? value;
  }
  if (field.type === "integer") {
    let text = cleanSpeech(value)
      .replace(/^(?:actually|correction|correct|सुधार)[,:]?\s+/u, "")
      .replace(
        /^(?:there (?:are|is)|we have|i (?:am|have)|it is|the answer is|हमारे परिवार में|मेरे परिवार में|मेरे पास|कुल)\s+/u,
        "",
      )
      .replace(
        /^(?:(?:my\s+)?(?:age|household size|count|number of (?:members|people|rooms|children|accounts))(?:\s+is)?|मेरी उम्र|मेरी आयु|उम्र|आयु|संख्या)\s*[:：]?\s*/u,
        "",
      )
      .replace(/\s+(?:हैं|है)$/u, "")
      .replace(
        /\s+(?:years?(?:\s+old)?|people|persons|members|rooms|children|accounts|वर्ष|साल|लोग|सदस्य|कमरे|बच्चे|खाते)$/u,
        "",
      );
    const parsed = spokenInteger(text);
    return parsed ?? value;
  }
  if (field.format) {
    let text = cleanSpeech(value).replace(
      /^(?:(?:my\s+)?(?:mobile|phone|aadhaar|aadhar)(?:\s+number)?(?:\s+is)?|(?:मेरा\s+)?(?:मोबाइल|फोन|फ़ोन|आधार)(?:\s+नंबर)?(?:\s+है)?)\s*[:：]?\s*/u,
      "",
    );
    if (field.format === "mobile") text = text.replace(/^\+91[\s-]*/, "");
    return spokenDigits(text) ?? value;
  }
  return input.trim();
}
