/** Bounded, whole-utterance number parsing. Never pull a convenient digit out of an invalid answer. */
export const asciiDigits = (input: string) =>
  input.replace(/[०-९]/g, (digit) => String("०१२३४५६७८९".indexOf(digit)));
export const cleanSpeech = (input: string) =>
  asciiDigits(input.normalize("NFC"))
    .toLowerCase()
    .trim()
    .replace(/[।.!?]+$/u, "")
    .trim();
const words: Record<string, number> = Object.create(null);
"zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen"
  .split(" ")
  .forEach((word, index) => (words[word] = index));
"twenty thirty forty fifty sixty seventy eighty ninety"
  .split(" ")
  .forEach((word, index) => (words[word] = (index + 2) * 10));
"शून्य,एक,दो,तीन,चार,पाँच,छह,सात,आठ,नौ,दस,ग्यारह,बारह,तेरह,चौदह,पंद्रह,सोलह,सत्रह,अठारह,उन्नीस,बीस,इक्कीस,बाईस,तेईस,चौबीस,पच्चीस,छब्बीस,सत्ताईस,अट्ठाईस,उनतीस,तीस,इकतीस,बत्तीस,तैंतीस,चौंतीस,पैंतीस,छत्तीस,सैंतीस,अड़तीस,उनतालीस,चालीस,इकतालीस,बयालीस,तैंतालीस,चवालीस,पैंतालीस,छियालीस,सैंतालीस,अड़तालीस,उनचास,पचास,इक्यावन,बावन,तिरपन,चौवन,पचपन,छप्पन,सत्तावन,अट्ठावन,उनसठ,साठ,इकसठ,बासठ,तिरसठ,चौंसठ,पैंसठ,छियासठ,सड़सठ,अड़सठ,उनहत्तर,सत्तर,इकहत्तर,बहत्तर,तिहत्तर,चौहत्तर,पचहत्तर,छिहत्तर,सतहत्तर,अठहत्तर,उन्यासी,अस्सी,इक्यासी,बयासी,तिरासी,चौरासी,पचासी,छियासी,सतासी,अट्ठासी,नवासी,नब्बे,इक्यानवे,बानवे,तिरानवे,चौरानवे,पंचानवे,छियानवे,सत्तानवे,अट्ठानवे,निन्यानवे"
  .split(",")
  .forEach((word, index) => (words[word] = index));
Object.assign(words, {
  oh: 0,
  पांच: 5,
  छ: 6,
  पन्द्रह: 15,
  बाइस: 22,
  अट्ठाइस: 28,
  पचानवे: 95,
  दोन: 2,
  पाच: 5,
  सहा: 6,
  नऊ: 9,
  दहा: 10,
  बारा: 12,
  वीस: 20,
  चाळीस: 40,
  बेचाळीस: 42,
  अडतीस: 38,
  एकोणचाळीस: 39,
});

function small(tokens: string[]): number | undefined {
  if (tokens.length === 1) {
    if (/^\d+$/.test(tokens[0])) return Number(tokens[0]);
    return words[tokens[0]];
  }
  if (tokens.length === 2) {
    const tens = words[tokens[0]],
      units = words[tokens[1]];
    if (tens >= 20 && tens % 10 === 0 && units > 0 && units < 10)
      return tens + units;
  }
}
function positive(tokens: string[]): number | undefined {
  const thousand = tokens.findIndex((t) =>
    ["thousand", "हजार", "हज़ार"].includes(t),
  );
  if (thousand > 0) {
    const left = positive(tokens.slice(0, thousand));
    const rest = tokens.slice(thousand + 1);
    if (["and", "और"].includes(rest[0])) rest.shift();
    const right = rest.length ? positive(rest) : 0;
    return left !== undefined &&
      left > 0 &&
      left < 1000 &&
      right !== undefined &&
      right < 1000
      ? left * 1000 + right
      : undefined;
  }
  const hundred = tokens.findIndex((t) => ["hundred", "सौ"].includes(t));
  if (hundred >= 0) {
    const left = hundred === 0 ? 1 : small(tokens.slice(0, hundred));
    const rest = tokens.slice(hundred + 1);
    if (["and", "और"].includes(rest[0])) rest.shift();
    const right = rest.length ? small(rest) : 0;
    return left !== undefined &&
      left > 0 &&
      left < 10 &&
      right !== undefined &&
      right < 100
      ? left * 100 + right
      : undefined;
  }
  return small(tokens);
}
export function spokenInteger(input: string): number | undefined {
  let text = cleanSpeech(input);
  if (/^-?\d+$/.test(text)) {
    const n = Number(text);
    return Number.isSafeInteger(n) ? n : undefined;
  }
  let sign = 1;
  if (/^(?:minus|negative|ऋण|माइनस)\s/u.test(text)) {
    sign = -1;
    text = text.replace(/^(?:minus|negative|ऋण|माइनस)\s+/u, "");
  }
  const value = positive(
    text.replace(/(?<=[a-z])-(?=[a-z])/g, " ").split(/\s+/u),
  );
  return value !== undefined && Number.isSafeInteger(value)
    ? sign * value
    : undefined;
}

/** IDs are sequences of digits, never cardinal numbers; leading zeroes are significant. */
export function spokenDigits(input: string): string | undefined {
  const text = cleanSpeech(input);
  if (/^[\d\s-]+$/.test(text)) return text.replace(/[\s-]/g, "");
  const tokens = text.split(/[\s,-]+/u);
  let result = "";
  for (let index = 0; index < tokens.length; index++) {
    let repeat = 1;
    if (["double", "triple", "डबल", "ट्रिपल"].includes(tokens[index])) {
      repeat = ["double", "डबल"].includes(tokens[index]) ? 2 : 3;
      index++;
    }
    const token = tokens[index];
    if (!token) return undefined;
    const digit = /^\d+$/.test(token)
      ? token
      : words[token] !== undefined && words[token] < 10
        ? String(words[token])
        : undefined;
    if (digit === undefined || (repeat > 1 && digit.length !== 1))
      return undefined;
    result += digit.repeat(repeat);
  }
  return result || undefined;
}
