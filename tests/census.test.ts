import { describe, expect, it } from "vitest";
import {
  censusSurveys,
  houselistingSurvey,
  populationSurvey,
} from "../lib/survey/census";
import { surveyRepository } from "../lib/survey/registry";
import {
  applyTurn,
  complete,
  createSession,
  newId,
  targets,
  addRecord,
  validValue,
  answerError,
  entryFieldFor,
  problems,
  type Session,
} from "../lib/engine/session";
import { ruleProvider } from "../lib/engine/extract";
import { exportJSON } from "../lib/engine/export";
import { parseFieldInput, notApplicable } from "../lib/survey/input";

describe("notified Census 2027 questionnaires", () => {
  function answer(session: Session, fieldId: string, value: string | number) {
    const quote = String(value);
    return applyTurn(session, {
      id: newId(),
      revision: session.revision,
      transcript: quote,
      source: "manual",
      patches: [
        {
          target: { fieldId },
          value,
          state: "captured",
          correction: true,
          quote,
        },
      ],
    });
  }
  it("requires numeric counts for residential households and permits explicit zero", () => {
    let session = answer(
      createSession(houselistingSurvey, "en-IN"),
      "hlo6",
      "residence",
    ).session;
    for (const fieldId of ["hlo14", "hlo15"]) {
      expect(entryFieldFor(session, { fieldId })!.allowNotApplicable).toBe(
        false,
      );
      expect(answer(session, fieldId, notApplicable).errors).not.toHaveLength(
        0,
      );
      expect(answer(session, fieldId, 1.5).errors).not.toHaveLength(0);
      expect(answer(session, fieldId, -1).errors).not.toHaveLength(0);
      const accepted = answer(session, fieldId, 0);
      expect(accepted.errors).toEqual([]);
      session = accepted.session;
    }
    session = answer(session, "hlo9", 3).session;
    expect(answer(session, "hlo15", 2).errors[0]).toContain("household size");
    expect(answer(session, "hlo15", 1).errors).toEqual([]);
  });

  it("gates housing exceptions on house use, institutional number, latrine access and cooking", () => {
    let session = createSession(houselistingSurvey, "en-IN");
    expect(
      entryFieldFor(session, { fieldId: "hlo14" })!.allowNotApplicable,
    ).toBe(false);
    session = answer(session, "hlo6", "shop").session;
    session = answer(session, "hlo14", notApplicable).session;
    expect(session.data.answers.hlo14.value).toBe(notApplicable);
    session = answer(session, "hlo6", "residence").session;
    expect(
      problems(session).some(
        (issue) =>
          issue.target?.fieldId === "hlo14" &&
          issue.message.includes("still needed"),
      ),
    ).toBe(true);
    session = answer(session, "hlo8", "999").session;
    expect(
      answerError(session, { fieldId: "hlo14" }, notApplicable, "captured"),
    ).toBeNull();
    session = answer(session, "hlo8", "1").session;
    expect(
      entryFieldFor(session, { fieldId: "hlo20" })!.options.some(
        (o) => o.value === notApplicable,
      ),
    ).toBe(false);
    session = answer(session, "hlo19", "public").session;
    expect(answer(session, "hlo20", notApplicable).errors).toEqual([]);
    session = answer(session, "hlo23", "no_cooking").session;
    expect(answer(session, "hlo24", notApplicable).errors).toEqual([]);
  });
  const housingField = (id: string) =>
    houselistingSurvey.fields.find((f) => f.id === id)!;
  const personField = (id: string) =>
    populationSurvey.groups[0].fields.find((f) => f.id === id)!;

  it("uses gender choices in both flows and keeps original definitions available", async () => {
    for (const field of [housingField("hlo11"), personField("pe3")]) {
      expect(field.type).toBe("select");
      expect(field.label["en-IN"]).toMatch(/Gender/);
      expect(field.options.slice(0, 3).map((o) => o.value)).toEqual([
        "male",
        "female",
        "transgender",
      ]);
      expect(validValue(field, "arbitrary", "captured")).not.toBeNull();
    }
    expect(
      (await surveyRepository.get(populationSurvey.id, 1))!.groups[0].fields[2]
        .type,
    ).toBe("text");
    expect(populationSurvey.version).toBe(6);
    expect(personField("pe11")).toBeUndefined();
    expect(personField("pe12")).toBeUndefined();
    const previous = await surveyRepository.get(populationSurvey.id, 3);
    expect(previous!.groups[0].fields.some((f) => f.id === "pe11")).toBe(true);
  });

  it("offers categorical answers across locales while keeping saved definitions unchanged", async () => {
    const previous = await surveyRepository.get(populationSurvey.id, 5);
    for (const id of ["pe15", "pe16", "pe19", "pe22", "pe23", "pe28"]) {
      const field = personField(id);
      expect(field.type).toBe("select");
      expect(previous!.groups[0].fields.find((f) => f.id === id)!.type).toBe(
        "text",
      );
      for (const option of field.options) {
        for (const label of Object.values(option.label)) {
          expect(parseFieldInput(field, label)).toBe(option.value);
        }
        expect(validValue(field, option.value, "captured")).toBeNull();
      }
      expect(validValue(field, "arbitrary", "captured")).not.toBeNull();
      expect(validValue(field, null, "unknown")).toBeNull();
      expect(validValue(field, null, "refused")).toBeNull();
    }
    expect(personField("pe16").options.map((o) => o.value)).toEqual([
      "attending",
      "attended_before",
      "never_attended",
    ]);
    expect(personField("pe16").allowNotApplicable).toBe(false);
    for (const id of ["pe17", "pe20", "pe21", "pe26", "pe30"]) {
      expect(personField(id).type).toBe("text");
    }
  });

  it("accepts disability yes/no answers and preserves the previous free-text field", async () => {
    const field = personField("pe13");
    expect(field.type).toBe("select");
    expect(field.options.map((option) => option.value)).toEqual(["yes", "no"]);
    for (const [input, value] of [
      ["Yes", "yes"],
      ["No", "no"],
      ["हाँ", "yes"],
      ["नहीं", "no"],
    ]) {
      expect(parseFieldInput(field, input)).toBe(value);
      expect(validValue(field, value, "captured")).toBeNull();
    }
    expect(validValue(field, "arbitrary", "captured")).not.toBeNull();
    const previous = await surveyRepository.get(populationSurvey.id, 4);
    expect(previous!.groups[0].fields.find((f) => f.id === "pe13")!.type).toBe(
      "text",
    );
    expect(previous!.groups[0].fields.some((f) => f.id === "pe12")).toBe(true);
  });

  it("offers relationship choices with spoken aliases and preserves older definitions", async () => {
    const field = personField("pe2");
    expect(field.type).toBe("select");
    for (const [input, value] of [
      ["Head", "head"],
      ["wife", "spouse"],
      ["पिता", "parent"],
      ["बहू", "daughter_in_law"],
      ["granddaughter", "grandchild"],
      ["Non-relative", "non_relative"],
    ]) {
      expect(parseFieldInput(field, input)).toBe(value);
      expect(validValue(field, value, "captured")).toBeNull();
    }
    expect(validValue(field, "unlisted answer", "captured")).not.toBeNull();
    for (const version of [1, 2]) {
      const previous = await surveyRepository.get(populationSurvey.id, version);
      expect(previous!.groups[0].fields.find((f) => f.id === "pe2")!.type).toBe(
        "text",
      );
    }
  });

  it("validates counts, age bounds and real birth dates", () => {
    for (const field of [
      housingField("hlo9"),
      housingField("hlo14"),
      housingField("hlo15"),
      personField("pe6"),
      personField("pe29"),
      personField("pe31"),
      personField("pe32"),
      personField("pe33"),
      personField("pe35"),
      personField("pe4Age"),
    ]) {
      expect(field.type).toBe("integer");
      expect(validValue(field, 0, "captured")).toBeNull();
      for (const value of [-1, 1.5, "two", Number.MAX_SAFE_INTEGER + 1])
        expect(validValue(field, value, "captured")).not.toBeNull();
    }
    expect(validValue(personField("pe4Age"), 126, "captured")).not.toBeNull();
    const birth = personField("pe4");
    expect(validValue(birth, "2024-02-29", "captured")).toBeNull();
    for (const value of ["2023-02-29", "2024-13-01", "tomorrow", "2999-01-01"])
      expect(validValue(birth, value, "captured")).not.toBeNull();
    for (const value of ["1e3", "1.5", "", "  "])
      expect(
        validValue(
          personField("pe4Age"),
          parseFieldInput(personField("pe4Age"), value),
          "captured",
        ),
      ).not.toBeNull();
  });

  it("preserves identifiers as strings, validates digit lengths and handles conditional counts", () => {
    const phone = housingField("hlo33"),
      aadhaar = personField("pe37");
    expect(parseFieldInput(phone, "०१२३४५६७८९")).toBe("0123456789");
    expect(validValue(phone, "0123456789", "captured")).toBeNull();
    expect(validValue(phone, "123", "captured")).not.toBeNull();
    expect(validValue(aadhaar, "234567890123", "captured")).toBeNull();
    expect(validValue(aadhaar, "23456789012X", "captured")).not.toBeNull();
    const count = personField("pe31");
    expect(parseFieldInput(count, "लागू नहीं")).toBe(notApplicable);
    expect(validValue(count, notApplicable, "captured")).toBeNull();
    expect(
      validValue(personField("pe35"), notApplicable, "captured"),
    ).not.toBeNull();
  });

  it("captures only the active Census choice, including Hindi gender and not applicable", async () => {
    const session = addRecord(
      createSession(populationSurvey, "hi-IN"),
      "members",
    );
    const target = {
      groupId: "members",
      recordId: session.data.groups.members[0].id,
      fieldId: "pe3",
    };
    const gender = await ruleProvider.extract({
      session,
      active: target,
      transcript: "महिला",
    });
    expect(gender.patches.map((p) => [p.target.fieldId, p.value])).toEqual([
      ["pe3", "female"],
    ]);
    const answer = await ruleProvider.extract({
      session,
      active: { ...target, fieldId: "pe18" },
      transcript: "Yes",
    });
    expect(answer.patches.map((p) => p.target.fieldId)).toEqual(["pe18"]);
    const conditional = await ruleProvider.extract({
      session,
      active: { ...target, fieldId: "pe31" },
      transcript: "Not applicable",
    });
    expect(conditional.patches[0].value).toBe(notApplicable);
  });
  it("publishes both phases with stable official numbering and dated sources", async () => {
    expect(await surveyRepository.list()).toEqual(censusSurveys);
    for (const [survey, count] of [
      [houselistingSurvey, 33],
      [populationSurvey, 40],
    ] as const) {
      const fields = [
        ...survey.fields,
        ...survey.groups.flatMap((g) => g.fields),
      ].filter((f) => f.officialNumber);
      expect(fields.map((f) => f.officialNumber)).toEqual(
        Array.from({ length: count }, (_, i) => i + 1).filter(
          (number) =>
            survey.id !== populationSurvey.id || ![11, 12].includes(number),
        ),
      );
      expect(await surveyRepository.get(survey.id, survey.version)).toEqual(
        survey,
      );
      expect(survey.source!.url).toMatch(/^https:\/\/censusindia.gov.in\//);
      expect(survey.source!.verifiedOn).toBe("2026-11-30");
    }
  });

  it("captures identifiers and combined answers verbatim in voice entry", async () => {
    const session = createSession(houselistingSurvey, "en-IN");
    for (const transcript of ["B-12/3", "0012345678"]) {
      const active = { fieldId: "hlo1" };
      const result = await ruleProvider.extract({
        session,
        active,
        transcript,
      });
      expect(result.patches).toHaveLength(1);
      expect(result.patches[0].value).toBe(transcript);
      expect(
        applyTurn(session, {
          id: newId(),
          revision: session.revision,
          source: "browser",
          transcript,
          patches: result.patches,
        }).errors,
      ).toEqual([]);
    }
  });

  it("completes and exports housing records without a repeating group", () => {
    let session = createSession(houselistingSurvey, "en-IN");
    for (const target of targets(session)) {
      session = applyTurn(session, {
        id: newId(),
        revision: session.revision,
        source: "manual",
        transcript: "Unknown",
        patches: [
          {
            target,
            value: null,
            state: "unknown",
            correction: false,
            quote: "Unknown",
          },
        ],
      }).session;
    }
    session = complete(session);
    expect(session.completed).toBe(true);
    const exported = JSON.parse(exportJSON(session));
    expect(exported.survey.source.notification).toBe("S.O. 353(E)");
    expect(Object.keys(exported.responses.answers)).toHaveLength(33);
  });
});

describe("automatic question applicability", () => {
  function setup() {
    let session = addRecord(
      createSession(populationSurvey, "en-IN"),
      "members",
    );
    const target = {
      groupId: "members",
      recordId: session.data.groups.members[0].id,
    };
    return {
      get session() {
        return session;
      },
      target,
      set(fieldId: string, value: string | number) {
        const quote = String(value);
        const result = applyTurn(session, {
          id: newId(),
          revision: session.revision,
          transcript: quote,
          source: "manual",
          patches: [
            {
              target: { ...target, fieldId },
              value,
              state: "captured",
              correction: true,
              quote,
            },
          ],
        });
        session = result.session;
        return result;
      },
    };
  }

  it("skips marriage details and resets stale answers when marital status changes", () => {
    const form = setup();
    form.set("pe5", "married");
    form.set("pe6", 22);
    form.set("pe7", "Partner");
    form.set("pe5", "never_married");
    for (const fieldId of ["pe6", "pe7", "pe31", "pe32", "pe33"]) {
      expect(form.session.data.groups.members[0].answers[fieldId]).toEqual({
        value: notApplicable,
        state: "captured",
      });
      expect(
        problems(form.session).some(
          (issue) => issue.target?.fieldId === fieldId,
        ),
      ).toBe(false);
    }
    expect(form.set("pe6", 20).errors[0]).toContain("not applicable");
    form.set("pe5", "married");
    expect(form.session.data.groups.members[0].answers.pe6).toEqual({
      value: null,
      state: "missing",
    });
    expect(form.session.data.groups.members[0].answers.pe7.value).toBeNull();
  });

  it("skips only work details for non-workers and reopens them if work status changes", () => {
    const form = setup();
    form.set("pe18", "yes");
    form.set("pe20", "Teacher");
    form.set("pe18", "no");
    for (const fieldId of ["pe19", "pe20", "pe21", "pe22", "pe25"])
      expect(form.session.data.groups.members[0].answers[fieldId].value).toBe(
        notApplicable,
      );
    // Non-workers must still answer non-economic activity and work availability.
    for (const fieldId of ["pe23", "pe24"])
      expect(form.session.data.groups.members[0].answers[fieldId].state).toBe(
        "missing",
      );
    form.set("pe18", "yes");
    for (const fieldId of ["pe19", "pe20", "pe21", "pe22", "pe25"])
      expect(form.session.data.groups.members[0].answers[fieldId]).toEqual({
        value: null,
        state: "missing",
      });
  });

  it("applies childbirth scope per member and reopens questions when scope changes", () => {
    const form = setup();
    form.set("pe3", "male");
    for (const fieldId of ["pe31", "pe32", "pe33"])
      expect(form.session.data.groups.members[0].answers[fieldId].value).toBe(
        notApplicable,
      );
    form.set("pe3", "female");
    form.set("pe5", "widowed");
    expect(form.session.data.groups.members[0].answers.pe31.state).toBe(
      "missing",
    );
    expect(form.session.data.groups.members[0].answers.pe32.state).toBe(
      "missing",
    );
    expect(form.session.data.groups.members[0].answers.pe33.value).toBe(
      notApplicable,
    );
    expect(form.session.data.groups.members[0].answers.pe6.state).toBe(
      "missing",
    );
    form.set("pe5", "married");
    expect(form.session.data.groups.members[0].answers.pe33.state).toBe(
      "missing",
    );
    const next = addRecord(form.session, "members");
    expect(next.data.groups.members[1].answers.pe6.state).toBe("missing");
  });
});
