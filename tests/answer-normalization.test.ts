import { afterEach, describe, expect, it, vi } from "vitest";
import { parseFieldInput } from "../lib/survey/input";
import { spokenDate, todayISO } from "../lib/survey/spoken-date";
import { houselistingSurvey, populationSurvey } from "../lib/survey/census";
import {
  addRecord,
  applyTurn,
  createSession,
  newId,
  validValue,
} from "../lib/engine/session";
import { ruleProvider } from "../lib/engine/extract";
import { editCapturedValue } from "../lib/engine/edit-captured";

const personField = (id: string) =>
  populationSurvey.groups[0].fields.find((field) => field.id === id)!;
const housingField = (id: string) =>
  houselistingSurvey.fields.find((field) => field.id === id)!;
afterEach(() => vi.useRealTimers());

describe("spoken and typed answer normalization", () => {
  it.each([
    ["Thirty four", "34"],
    ["Forty five", "45"],
    ["thirty-four.", "34"],
    ["one hundred and twenty five", "125"],
    ["चौंतीस", "34"],
    ["पैंतालीस", "45"],
    ["zero", "0"],
    ["zero three four", "034"],
    ["034", "034"],
    ["०३४", "034"],
    ["12/A", "12/A"],
    ["12-3", "12-3"],
    ["B-34", "B-34"],
    ["two or three", "two or three"],
    ["Thirty Four Apartments", "Thirty Four Apartments"],
  ])(
    "normalizes housing identifiers without losing their structure: %s",
    (input, expected) => {
      for (const id of ["hlo1", "hlo2", "hlo8"])
        expect(parseFieldInput(housingField(id), input)).toBe(expected);
      expect(parseFieldInput(housingField("hlo10"), input)).toBe(input);
    },
  );
  it.each([
    ["Hindi,Marathi, English", "Hindi, Marathi, English"],
    ["Hindi and Marathi and English.", "Hindi, Marathi, English"],
    ["हिंदी और मराठी तथा अंग्रेज़ी।", "हिंदी, मराठी, अंग्रेज़ी"],
    ["मराठी आणि हिंदी", "मराठी, हिंदी"],
    ["Hindi; Marathi / English", "Hindi, Marathi, English"],
    ["Hindi\nMarathi & English", "Hindi, Marathi, English"],
    ["Hindi comma Marathi comma English", "Hindi, Marathi, English"],
    ["Indian Sign Language and Hindi", "Indian Sign Language, Hindi"],
    ["Hindi", "Hindi"],
  ])("formats language lists: %s", (input, expected) => {
    expect(parseFieldInput(personField("pe14"), input)).toBe(expected);
    expect(parseFieldInput(personField("pe1"), input)).toBe(input.trim());
  });
  it.each([
    ["1990-08-15", "1990-08-15"],
    ["1990/8/15", "1990-08-15"],
    ["15/08/1990", "1990-08-15"],
    ["15-8-1990", "1990-08-15"],
    ["15.08.1990", "1990-08-15"],
    ["15 8 1990", "1990-08-15"],
    ["15 slash 8 slash 1990", "1990-08-15"],
    ["03/04/1990", "1990-04-03"],
    ["15 August 1990", "1990-08-15"],
    ["August 15, 1990", "1990-08-15"],
    ["1990 August 15", "1990-08-15"],
    ["15th of Aug 1990", "1990-08-15"],
    ["the fifteenth of August nineteen ninety-five", "1995-08-15"],
    ["August twenty first nineteen ninety five", "1995-08-21"],
    ["first January two thousand and one", "2001-01-01"],
    ["January first nineteen hundred", "1900-01-01"],
    ["fifth May nineteen oh five", "1905-05-05"],
    ["My date of birth is August 15, 1990.", "1990-08-15"],
    ["I was born on 15 August 1990.", "1990-08-15"],
    ["Actually, my date of birth is 15 August 1990.", "1990-08-15"],
    ["1990 08 15", "1990-08-15"],
    ["१५ अगस्त १९९०", "1990-08-15"],
    ["मेरी जन्म तिथि पंद्रह अगस्त उन्नीस सौ पंचानवे है।", "1995-08-15"],
    ["मेरा जन्म पंद्रह अगस्त उन्नीस सौ पचानवे को हुआ था।", "1995-08-15"],
    ["पहली जनवरी दो हजार पाँच", "2005-01-01"],
    ["29 फ़रवरी 2024", "2024-02-29"],
  ])("normalizes %s", (input, expected) => {
    expect(spokenDate(input)).toBe(expected);
    expect(parseFieldInput(personField("pe4"), input)).toBe(expected);
    expect(validValue(personField("pe4"), expected, "captured")).toBeNull();
  });
  it.each([
    "31 April 1990",
    "29 February 2023",
    "1990-13-01",
    "15 August",
    "August 1990",
    "15/8/90",
    "August fifth ninety five",
    "August fifth twenty five",
    "August fifth nineteen five",
    "1990",
    "tomorrow",
    "15 August 1990 or 16 August 1990",
    "I am 42 years old",
    "constructor",
  ])("does not invent a date from %s", (input) => {
    expect(spokenDate(input)).toBeUndefined();
    expect(
      validValue(
        personField("pe4"),
        parseFieldInput(personField("pe4"), input),
        "captured",
      ),
    ).not.toBeNull();
  });
  it("uses the India calendar day and rejects future birthdays", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T20:00:00Z"));
    expect(todayISO()).toBe("2026-11-30");
    expect(
      validValue(
        personField("pe4"),
        parseFieldInput(personField("pe4"), "30 November 2026"),
        "captured",
      ),
    ).toBeNull();
    expect(
      validValue(
        personField("pe4"),
        parseFieldInput(personField("pe4"), "1 December 2026"),
        "captured",
      ),
    ).not.toBeNull();
  });
  it.each([
    ["forty-two", 42],
    ["I am forty two years old.", 42],
    ["मेरी उम्र बयालीस साल है।", 42],
    ["one hundred and twenty five", 125],
    ["एक सौ पच्चीस", 125],
    ["There are three people", 3],
    ["हमारे परिवार में पाँच सदस्य हैं", 5],
    ["zero", 0],
    ["शून्य", 0],
    ["सौ साल", 100],
    ["सौ पच्चीस", 125],
  ])("normalizes count %s", (input, expected) =>
    expect(parseFieldInput(personField("pe4Age"), String(input))).toBe(
      expected,
    ),
  );
  it.each([
    "1.5",
    "1e3",
    "age is 1.5",
    "one point five",
    "two or three",
    "two and three",
    "one hundred hundred",
    "constructor",
  ])("does not truncate invalid counts: %s", (input) =>
    expect(
      validValue(
        personField("pe4Age"),
        parseFieldInput(personField("pe4Age"), input),
        "captured",
      ),
    ).not.toBeNull(),
  );
  it.each([
    ["०१२३४५६७८९", "0123456789"],
    ["98765 43210", "9876543210"],
    ["+91 98765-43210", "9876543210"],
    ["nine eight seven six five four three two one zero", "9876543210"],
    [
      "My mobile number is nine eight seven six five four three two one zero.",
      "9876543210",
    ],
    ["नौ आठ सात छह पाँच चार तीन दो एक शून्य", "9876543210"],
    ["double nine eight seven six five four three two one", "9987654321"],
  ])("preserves identifier digits: %s", (input, expected) =>
    expect(parseFieldInput(housingField("hlo33"), input)).toBe(expected),
  );
  it("normalizes grouped Aadhaar digits without treating them as a number", () => {
    const field = personField("pe37");
    expect(parseFieldInput(field, "०१२३ ४५६७ ८९०१")).toBe("012345678901");
    expect(
      validValue(field, parseFieldInput(field, "1234 5678 901X"), "captured"),
    ).not.toBeNull();
  });
  it.each([
    ["जी हां", "yes"],
    ["जी नहीं", "no"],
    ["yeah", "yes"],
    ["nope", "no"],
  ])("normalizes choice %s", (input, expected) =>
    expect(parseFieldInput(personField("pe18"), input)).toBe(expected),
  );
  it.each([
    ["I am not married", "never_married"],
    ["अविवाहित", "never_married"],
    ["शादीशुदा", "married"],
    ["widower", "widowed"],
  ])("normalizes marital answer %s", (input, expected) =>
    expect(parseFieldInput(personField("pe5"), input)).toBe(expected),
  );
});

describe("normalization through the interview engine", () => {
  function fixture() {
    const session = addRecord(
      createSession(populationSurvey, "en-IN"),
      "members",
    );
    return {
      session,
      target: {
        groupId: "members",
        recordId: session.data.groups.members[0].id,
        fieldId: "pe4",
      },
    };
  }
  it("saves ISO dates while retaining the complete original speech as evidence", async () => {
    const { session, target } = fixture();
    const transcript = "My date of birth is August 15, 1990.";
    const extracted = await ruleProvider.extract({
      session,
      active: target,
      transcript,
    });
    expect(extracted.patches).toHaveLength(1);
    expect(extracted.patches[0].value).toBe("1990-08-15");
    expect(extracted.patches[0].quote).toBe(transcript);
    const result = applyTurn(session, {
      id: newId(),
      revision: session.revision,
      source: "browser",
      transcript,
      patches: extracted.patches,
    });
    expect(result.errors).toEqual([]);
    expect(
      result.session.data.groups.members[0].answers.pe4.evidence?.quote,
    ).toBe(transcript);
    const edit = editCapturedValue(result.session, target, "16 August 1990");
    expect(edit.error).toBeNull();
    expect(edit.session.data.groups.members[0].answers.pe4.value).toBe(
      "1990-08-16",
    );
    expect(
      edit.session.history.at(-1)?.before.groups.members[0].answers.pe4.evidence
        ?.quote,
    ).toBe(transcript);
  });
  it("saves comma-separated voice languages and edits while retaining original evidence", async () => {
    const { session, target } = fixture();
    const active = { ...target, fieldId: "pe14" };
    const transcript = "Hindi and Marathi and English";
    const extracted = await ruleProvider.extract({
      session,
      active,
      transcript,
    });
    expect(extracted.patches).toHaveLength(1);
    expect(extracted.patches[0].value).toBe("Hindi, Marathi, English");
    expect(extracted.patches[0].quote).toBe(transcript);
    const result = applyTurn(session, {
      id: newId(),
      revision: session.revision,
      source: "browser",
      transcript,
      patches: extracted.patches,
    });
    expect(result.errors).toEqual([]);
    expect(result.session.data.groups.members[0].answers.pe14.value).toBe(
      "Hindi, Marathi, English",
    );
    expect(
      result.session.data.groups.members[0].answers.pe14.evidence?.quote,
    ).toBe(transcript);
    const edit = editCapturedValue(result.session, active, "Hindi / English");
    expect(edit.error).toBeNull();
    expect(edit.session.data.groups.members[0].answers.pe14.value).toBe(
      "Hindi, English",
    );
  });
  it.each(["31 April 1990", "15/8/90", "1 January 2999"])(
    "does not save invalid birth answer %s",
    async (transcript) => {
      const { session, target } = fixture();
      const extracted = await ruleProvider.extract({
        session,
        active: target,
        transcript,
      });
      const result = applyTurn(session, {
        id: newId(),
        revision: session.revision,
        source: "browser",
        transcript,
        patches: extracted.patches,
      });
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.session).toBe(session);
    },
  );
  it("normalizes only the active structured field and never turns not married into married", async () => {
    const { session, target } = fixture();
    const extracted = await ruleProvider.extract({
      session,
      active: { ...target, fieldId: "pe5" },
      transcript: "I am not married",
    });
    expect(extracted.patches.map((p) => [p.target.fieldId, p.value])).toEqual([
      ["pe5", "never_married"],
    ]);
    const negated = await ruleProvider.extract({
      session,
      active: { ...target, fieldId: "pe3" },
      transcript: "not female",
    });
    expect(negated.patches).toEqual([]);
    const conflicting = await ruleProvider.extract({
      session,
      active: { ...target, fieldId: "pe5" },
      transcript: "not married, married",
    });
    expect(conflicting.patches).toEqual([]);
  });
  it("normalizes spoken bank counts and rejects decimal truncation", async () => {
    const { session, target } = fixture();
    const result = await ruleProvider.extract({
      session,
      active: { ...target, fieldId: "pe35" },
      transcript: "three accounts",
    });
    expect(result.patches[0].value).toBe(3);
    const invalid = await ruleProvider.extract({
      session,
      active: { ...target, fieldId: "pe35" },
      transcript: "1.5",
    });
    expect(
      validValue(personField("pe35"), invalid.patches[0].value, "captured"),
    ).not.toBeNull();
  });
});
