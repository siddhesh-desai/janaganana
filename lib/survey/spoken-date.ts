import { cleanSpeech, spokenDigits, spokenInteger } from "./spoken-numbers";

export function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}
export function todayISO(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
const months: Record<string, number> = Object.create(null);
[
  "january jan जनवरी",
  "february feb फरवरी फ़रवरी",
  "march mar मार्च",
  "april apr अप्रैल",
  "may मई",
  "june jun जून",
  "july jul जुलाई",
  "august aug अगस्त",
  "september sep sept सितंबर सितम्बर सितम्बर",
  "october oct अक्टूबर अक्तूबर",
  "november nov नवंबर नवम्बर",
  "december dec दिसंबर दिसम्बर",
].forEach((aliases, index) =>
  aliases.split(" ").forEach((alias) => (months[alias] = index + 1)),
);
const ordinal: Record<string, string> = {
  first: "one",
  second: "two",
  third: "three",
  fourth: "four",
  fifth: "five",
  sixth: "six",
  seventh: "seven",
  eighth: "eight",
  ninth: "nine",
  tenth: "ten",
  eleventh: "eleven",
  twelfth: "twelve",
  thirteenth: "thirteen",
  fourteenth: "fourteen",
  fifteenth: "fifteen",
  sixteenth: "sixteen",
  seventeenth: "seventeen",
  eighteenth: "eighteen",
  nineteenth: "nineteen",
  twentieth: "twenty",
  thirtieth: "thirty",
  पहली: "एक",
  पहला: "एक",
  दूसरी: "दो",
  तीसरी: "तीन",
};
function day(input: string) {
  return spokenInteger(
    input
      .split(/\s+/)
      .map((word) => ordinal[word] ?? word)
      .join(" "),
  );
}
function year(input: string): number | undefined {
  if (/^\d{4}$/.test(input)) return Number(input);
  // Two-digit numeric years and isolated spoken years are deliberately incomplete.
  if (/^\d+$/.test(input)) return undefined;
  const simple = spokenInteger(input);
  if (simple !== undefined && simple >= 1000 && simple <= 9999) return simple;
  const tokens = input.split(/\s+/);
  const first = spokenInteger(tokens[0]);
  if (first === undefined || first < 10 || first > 20) return undefined;
  let rest = tokens.slice(1);
  const explicitHundred = ["hundred", "सौ"].includes(rest[0]);
  if (explicitHundred) rest = rest.slice(1);
  if (["and", "और"].includes(rest[0])) rest = rest.slice(1);
  if (!rest.length) return explicitHundred ? first * 100 : undefined;
  const last =
    spokenInteger(rest.join(" ")) ??
    Number(spokenDigits(rest.join(" ")) ?? NaN);
  if (last < 10 && !explicitHundred && !["oh", "zero", "शून्य"].includes(rest[0]))
    return undefined;
  return Number.isInteger(last) && last >= 0 && last < 100
    ? first * 100 + last
    : undefined;
}
function iso(
  y: number | undefined,
  m: number | undefined,
  d: number | undefined,
) {
  if (
    y === undefined ||
    m === undefined ||
    d === undefined ||
    y < 1000 ||
    y > 9999
  )
    return undefined;
  const result = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isValidDate(result) ? result : undefined;
}

/** Indian numeric dates are day/month/year. Named months also support month-first and year-first speech. */
export function spokenDate(input: string): string | undefined {
  let text = cleanSpeech(input)
    .replace(/^(?:actually|correction|correct|सुधार)[,:]?\s+/u, "")
    .replace(
      /^(?:(?:my\s+)?(?:date of birth|birth date|dob)(?:\s+is|\s+was)?|(?:i was\s+)?born(?:\s+on)?|(?:मेरी\s+)?(?:जन्म तिथि|जन्मतिथि|जन्म तारीख|जन्मदिन)(?:\s+है)?|मेरा जन्म)\s*[:：]?\s*/u,
      "",
    )
    .replace(/\s+(?:को\s+)?हुआ\s+था$|\s+(?:है|को)$/u, "")
    .replace(/(\d)(?:st|nd|rd|th)\b/g, "$1");
  text = text.replace(/\s+(?:slash|dash)\s+/g, "/");
  const spaced = text.match(/^(\d{1,4})\s+(\d{1,2})\s+(\d{1,4})$/);
  if (spaced)
    return spaced[1].length === 4
      ? iso(Number(spaced[1]), Number(spaced[2]), Number(spaced[3]))
      : spaced[3].length === 4
        ? iso(Number(spaced[3]), Number(spaced[2]), Number(spaced[1]))
        : undefined;
  const numeric = text.match(/^(\d{1,4})([-/.])(\d{1,2})\2(\d{1,4})$/);
  if (numeric)
    return numeric[1].length === 4
      ? iso(Number(numeric[1]), Number(numeric[3]), Number(numeric[4]))
      : numeric[4].length === 4
        ? iso(Number(numeric[4]), Number(numeric[3]), Number(numeric[1]))
        : undefined;
  text = text.replace(/[,.]/g, " ").replace(/(?<=[a-z])-(?=[a-z])/g, " ");
  const tokens = text
    .split(/\s+/)
    .filter((word) => word && !["the", "of"].includes(word));
  const indexes = tokens
    .map((token, index) => (months[token] ? index : -1))
    .filter((index) => index >= 0);
  if (indexes.length !== 1) return undefined;
  const index = indexes[0],
    month = months[tokens[index]];
  if (index === 0) {
    const candidates = [];
    for (let split = 2; split < tokens.length; split++) {
      const candidate = iso(
        year(tokens.slice(split).join(" ")),
        month,
        day(tokens.slice(1, split).join(" ")),
      );
      if (candidate) candidates.push(candidate);
    }
    return new Set(candidates).size === 1 ? candidates[0] : undefined;
  }
  const before = tokens.slice(0, index).join(" "),
    after = tokens.slice(index + 1).join(" ");
  return (
    iso(year(after), month, day(before)) ?? iso(year(before), month, day(after))
  );
}
