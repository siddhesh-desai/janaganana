import { describe, expect, it } from "vitest";
import {
  interviewCommand,
  numberedChoice,
  RetryBudget,
  retryPrompt,
  spokenQuestion,
} from "../lib/interview-dialogue";
import { householdSurvey } from "../lib/survey/household";
import {
  addRecord,
  applyTurn,
  createSession,
  fieldFor,
  newId,
} from "../lib/engine/session";
import { ruleProvider } from "../lib/engine/extract";
import { fieldSchema, localized as t } from "../lib/survey/schema";

const relation = householdSurvey.groups[0].fields.find(
  (f) => f.id === "relation",
)!;
describe("spoken interview commands", () => {
  it.each([
    ["Please repeat the question.", "repeat"],
    ["say again", "repeat"],
    ["I didn’t understand", "repeat"],
    ["Let me try again", "retry"],
    ["I made a mistake", "retry"],
    ["read the options", "options"],
    ["पुन्हा विचारा", "repeat"],
    ["पर्याय सांगा", "options"],
    ["फिर से पूछिए", "repeat"],
    ["विकल्प बताइए", "options"],
    ["pause", "pause"],
    ["थांबा", "pause"],
    ["रुको", "pause"],
  ])("recognizes %s", (text, command) =>
    expect(interviewCommand(text)).toBe(command),
  );
  it.each([
    "My name is Repeat Sharma",
    "occupation is repeat pattern designer",
    "unknown",
    "prefer not to say",
    "no",
    "head",
    "Please Repeat Industries",
  ])("does not interpret survey data as a command: %s", (text) =>
    expect(interviewCommand(text)).toBeUndefined(),
  );
  it("never writes retry phrases to a free-text field", async () => {
    const session = addRecord(
      createSession(householdSurvey, "en-IN"),
      "members",
    );
    const active = {
      groupId: "members",
      recordId: session.data.groups.members[0].id,
      fieldId: "name",
    };
    for (const transcript of [
      "repeat the question",
      "read the options",
      "let me try again",
      "pause",
    ]) {
      const result = await ruleProvider.extract({
        session,
        active,
        transcript,
      });
      expect(result.patches).toEqual([]);
    }
  });
});
describe("multiple-choice answers", () => {
  it.each([
    ["option two", "spouse"],
    ["2", "spouse"],
    ["second", "spouse"],
    ["दूसरा विकल्प", "spouse"],
    ["दुसरा पर्याय", "spouse"],
    ["पर्याय २", "spouse"],
    ["पहिला", "head"],
    ["option six", "other"],
  ])("maps %s only to its numbered option", (text, value) =>
    expect(numberedChoice(relation, text)).toBe(value),
  );
  it.each([
    "option zero",
    "option seven",
    "option two or three",
    "my age is two",
    "2 people",
    "option -1",
  ])("rejects non-selections: %s", (text) =>
    expect(numberedChoice(relation, text)).toBeUndefined(),
  );
  it("reads translated option names separated by commas without pronouncing numbers", () => {
    const prompt = spokenQuestion(relation, "mr-IN", "सुनीता. ");
    expect(prompt).toContain("सुनीता. ");
    expect(prompt).toContain(
      relation.options.map((option) => option.label["mr-IN"]).join(", "),
    );
    expect(prompt).not.toMatch(/\d/);
    expect(prompt).toContain("स्क्रीनवर");
  });
  it("speaks English choices as a plain list", () => {
    const prompt = spokenQuestion(relation, "en-IN");
    expect(prompt).toContain("Head, Spouse, Son, Daughter, Parent, Other");
    expect(prompt).not.toContain("number");
    expect(prompt).not.toMatch(/\d/);
  });
  it("does not enumerate choices for an integer question", () => {
    const count = householdSurvey.fields[0];
    expect(spokenQuestion(count, "en-IN")).toBe(count.question["en-IN"]);
  });
  it("extracts a numeric selection without filling the age", async () => {
    const session = addRecord(
      createSession(householdSurvey, "en-IN"),
      "members",
    );
    const active = {
      groupId: "members",
      recordId: session.data.groups.members[0].id,
      fieldId: "relation",
    };
    const transcript = "option two",
      result = await ruleProvider.extract({ session, active, transcript });
    expect(result.patches).toHaveLength(1);
    expect(result.patches[0].value).toBe("spouse");
    const applied = applyTurn(session, {
      id: newId(),
      revision: session.revision,
      transcript,
      source: "browser",
      patches: result.patches,
    });
    expect(applied.errors).toEqual([]);
    expect(applied.session.data.groups.members[0].answers.age.state).toBe(
      "missing",
    );
  });
  it("keeps option numbers tied to schema order, not household-specific values", () => {
    const field = fieldSchema.parse({
      id: "satisfaction",
      type: "select",
      label: t("Satisfaction"),
      question: t("How was it?"),
      options: [
        { value: "good", label: t("Good") },
        { value: "poor", label: t("Poor") },
      ],
    });
    expect(numberedChoice(field, "second")).toBe("poor");
  });
});
describe("bounded recovery", () => {
  it("permits two retries, then requires operator action", () => {
    const budget = new RetryBudget();
    expect(budget.next("age")).toBe(true);
    expect(budget.next("age")).toBe(true);
    expect(budget.next("age")).toBe(false);
    expect(budget.next("education")).toBe(true);
    budget.reset();
    expect(budget.next("education")).toBe(true);
  });
  it("localizes the retry prompt", () => {
    expect(retryPrompt("en-IN", "invalid")).toContain("answer again");
    expect(retryPrompt("mr-IN", "silence")).toContain("पुन्हा");
    expect(retryPrompt("hi-IN", "unclear")).toContain("फिर से");
  });
});
