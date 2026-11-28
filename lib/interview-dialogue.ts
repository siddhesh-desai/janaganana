import { tr, type FieldDefinition, type Locale } from "./survey/schema";

export type InterviewCommand = "repeat" | "options" | "retry" | "pause";
const clean = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.!?।,]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
/** Whole utterances only: a business/name containing 'Repeat' is still survey data. */
export function interviewCommand(raw: string): InterviewCommand | undefined {
  const text = clean(raw).replace(/^please\s+|\s+please$/g, "");
  if (
    /^(?:pause|stop|stop listening|pause interview|wait|थांबा|थांबवा|रुको|रुकिए|बंद करो)$/.test(
      text,
    )
  )
    return "pause";
  if (
    /^(?:options|read (?:the )?options|repeat (?:the )?options|what are (?:the |my )?options|पर्याय सांगा|पर्याय पुन्हा सांगा|विकल्प बताइए|विकल्प बताओ)$/.test(
      text,
    )
  )
    return "options";
  if (
    /^(?:repeat|again|say (?:it )?again|repeat (?:that|the question)|ask (?:me )?again|i (?:didn't|did not|don't) understand|pardon|पुन्हा विचारा|प्रश्न पुन्हा सांगा|फिर से पूछिए|दोबारा पूछो|समझ नहीं आया)$/.test(
      text,
    )
  )
    return "repeat";
  if (
    /^(?:let me (?:try|answer) again|try again|re-?answer|wrong answer|i made a mistake|no that's wrong|नाही पुन्हा सांगतो|पुन्हा उत्तर देतो|फिर से जवाब दूंगा|गलत जवाब)$/.test(
      text,
    )
  )
    return "retry";
}
const words: Record<string, number> = {
  one: 1,
  first: 1,
  two: 2,
  second: 2,
  three: 3,
  third: 3,
  four: 4,
  fourth: 4,
  five: 5,
  fifth: 5,
  six: 6,
  sixth: 6,
  seven: 7,
  seventh: 7,
  eight: 8,
  eighth: 8,
  nine: 9,
  ninth: 9,
  ten: 10,
  tenth: 10,
  एक: 1,
  पहला: 1,
  पहिला: 1,
  पहिली: 1,
  दो: 2,
  दोन: 2,
  दूसरा: 2,
  दुसरा: 2,
  दुसरी: 2,
  तीन: 3,
  तीसरा: 3,
  तिसरा: 3,
  चार: 4,
  चौथा: 4,
  पाच: 5,
  पांच: 5,
  पाचवा: 5,
  सहा: 6,
  छह: 6,
  सात: 7,
};
export function numberedChoice(
  field: FieldDefinition,
  raw: string,
): string | undefined {
  if (field.type !== "select") return;
  const text = clean(raw)
    .replace(/^(?:i (?:choose|select)|my (?:choice|answer) is|the)\s+/, "")
    .replace(/\s+please$/, "")
    .replace(/[०-९]/g, (c) => String("०१२३४५६७८९".indexOf(c)));
  const match = text.match(
    /^(?:(?:option|choice|number|पर्याय|विकल्प|नंबर|क्रमांक)\s+)?([\p{L}\p{M}\d]+)(?:\s+(?:option|choice|पर्याय|विकल्प))?$/u,
  );
  if (!match) return;
  const index = /^\d+$/.test(match[1]) ? Number(match[1]) : words[match[1]];
  return Number.isInteger(index) && index > 0
    ? field.options[index - 1]?.value
    : undefined;
}
export function spokenQuestion(
  field: FieldDefinition,
  locale: Locale,
  context = "",
): string {
  const question = context + tr(field.question, locale);
  if (field.type !== "select") return question;
  const intro =
    locale === "mr-IN"
      ? "पर्याय आहेत"
      : locale === "hi-IN"
        ? "विकल्प हैं"
        : "The options are";
  const instruction =
    locale === "mr-IN"
      ? "पर्यायाचे नाव सांगा, किंवा स्क्रीनवर निवडा."
      : locale === "hi-IN"
        ? "विकल्प का नाम कहें, या स्क्रीन पर चुनें।"
        : "Say an option, or select it on screen.";
  return `${question} ${intro}: ${field.options.map((option) => tr(option.label, locale)).join(", ")}. ${instruction}`;
}
export function retryPrompt(
  locale: Locale,
  reason: "unclear" | "invalid" | "silence" | "repeat" | "options",
): string {
  if (locale === "mr-IN")
    return reason === "repeat" || reason === "options"
      ? "प्रश्न पुन्हा ऐका."
      : reason === "silence"
        ? "उत्तर ऐकू आले नाही. कृपया पुन्हा उत्तर द्या."
        : reason === "invalid"
          ? "हे उत्तर स्वीकारता आले नाही. कृपया पुन्हा उत्तर द्या."
          : "उत्तर समजले नाही. कृपया पुन्हा उत्तर द्या.";
  if (locale === "hi-IN")
    return reason === "repeat" || reason === "options"
      ? "सवाल फिर से सुनिए।"
      : reason === "silence"
        ? "जवाब सुनाई नहीं दिया। कृपया फिर से जवाब दें।"
        : reason === "invalid"
          ? "यह जवाब स्वीकार नहीं हुआ। कृपया फिर से जवाब दें।"
          : "जवाब समझ नहीं आया। कृपया फिर से जवाब दें।";
  return reason === "repeat" || reason === "options"
    ? "Let’s hear that question again."
    : reason === "silence"
      ? "I didn’t hear a complete answer. Please answer again."
      : reason === "invalid"
        ? "That answer could not be accepted. Please answer again."
        : "I couldn’t match that answer. Please answer again.";
}

/** Two automatic re-prompts per question, then the operator takes over. */
export class RetryBudget {
  private key = "";
  private attempts = 0;
  next(key: string) {
    if (key !== this.key) {
      this.key = key;
      this.attempts = 0;
    }
    return ++this.attempts <= 2;
  }
  reset() {
    this.key = "";
    this.attempts = 0;
  }
}
