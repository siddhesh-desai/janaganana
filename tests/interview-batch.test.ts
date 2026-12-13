import { expect, it } from "vitest";
import { populationSurvey } from "../lib/survey/census";
import { createSession, answerFor } from "../lib/engine/session";
import {
  extractInterview,
  interviewOutputSchema,
} from "../lib/server/providers/interview";
import { populateInterview } from "../lib/conversation/populate-interview";
import type { Conversation } from "../lib/conversation/state";
function fixture() {
  const group = populationSurvey.groups[0];
  const answers = () =>
    Object.fromEntries(group.fields.map((f) => [f.id, null]));
  const output = {
    language: "en-IN" as const,
    rosterComplete: true,
    household: Object.fromEntries(
      populationSurvey.fields.map((f) => [f.id, null]),
    ) as Record<string, string | number | null>,
    groups: {
      [group.id]: [
        { entityId: "p1", answers: { ...answers(), pe1: "Meera", pe4Age: 38 } },
        { entityId: "p2", answers: { ...answers(), pe1: "Aarav", pe4Age: 12 } },
      ],
    },
    evidence: [
      {
        entityId: "p1",
        groupId: group.id,
        fieldId: "pe1",
        quotes: ["Meera"],
        inferred: false,
        reason: null,
      },
      {
        entityId: "p1",
        groupId: group.id,
        fieldId: "pe4Age",
        quotes: ["Meera is 38"],
        inferred: false,
        reason: null,
      },
      {
        entityId: "p2",
        groupId: group.id,
        fieldId: "pe1",
        quotes: ["Aarav"],
        inferred: false,
        reason: null,
      },
      {
        entityId: "p2",
        groupId: group.id,
        fieldId: "pe4Age",
        quotes: ["Aarav is 12"],
        inferred: false,
        reason: null,
      },
    ],
  };
  const session = createSession(populationSurvey, "en-IN", "conversation");
  const c: Conversation = {
    id: session.id,
    owner: "test",
    revision: 0,
    session,
    state: "finalizing",
    createdAt: Date.now(),
    audit: [],
    clips: [
      {
        id: "speech",
        hash: "stream",
        status: "done",
        transcript:
          "Our complete household is Meera and Aarav. Meera is 38. Aarav is 12.",
        proposals: [],
      },
    ],
  };
  return { c, output, group };
}
it("requires actual JSON integers and allowed option codes", () => {
  const { output, group } = fixture();
  expect(
    interviewOutputSchema(populationSurvey).safeParse(output).success,
  ).toBe(true);
  output.groups[group.id][0].answers.pe4Age = "38" as never;
  expect(
    interviewOutputSchema(populationSurvey).safeParse(output).success,
  ).toBe(false);
});
it("populates multiple people and typed ages from one completed interview", () => {
  const { c, output, group } = fixture();
  populateInterview(c, interviewOutputSchema(populationSurvey).parse(output), [
    "speech",
  ]);
  expect(answerFor(c.session, { fieldId: "memberCount" })?.value).toBe(2);
  const people = c.session.data.groups[group.id];
  expect(people).toHaveLength(2);
  expect(people.map((p) => p.answers.pe1.value)).toEqual(["Meera", "Aarav"]);
  expect(people[0].answers.pe4Age.value).toBe(38);
  expect(people[0].answers.pe4.value).toBeNull();
  expect(
    answerFor(c.session, { fieldId: "memberCount" })?.evidence?.inferenceReason,
  ).toContain("complete household roster");
});
it("sends types and field-specific instructions to Gemini for household and member answers", async () => {
  const { output, group } = fixture();
  const mobile = group.fields.find((field) => field.format === "mobile")!;
  const select = group.fields.find((field) => field.type === "select")!;
  const fetcher: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    const outputProperties =
      body.generationConfig.responseJsonSchema.properties;
    const household = outputProperties.household.properties;
    const member =
      outputProperties.groups.properties[group.id].items.properties.answers
        .properties;
    expect(household.memberCount.anyOf).toContainEqual({ type: "integer" });
    expect(member.pe4Age.description).toContain("JSON integer");
    expect(member.pe4.description).toContain("YYYY-MM-DD");
    expect(member[mobile.id].type).toEqual(["string", "null"]);
    expect(member[mobile.id].description).toContain("preserve leading zeroes");
    expect(member[select.id].anyOf).toContainEqual({
      type: "string",
      enum: select.options.map((option) => option.value),
    });
    return Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify(output) }] } }],
    });
  };
  await expect(
    extractInterview({
      survey: populationSurvey,
      transcript: [],
      context: {},
      fetcher,
    }),
  ).resolves.toMatchObject({ language: "en-IN" });
});
it("leaves the total count missing when the roster is partial", () => {
  const { c, output, group } = fixture();
  output.rosterComplete = false;
  populateInterview(c, interviewOutputSchema(populationSurvey).parse(output), [
    "speech",
  ]);
  expect(c.session.data.groups[group.id]).toHaveLength(2);
  expect(c.session.data.answers.memberCount.value).toBeNull();
  expect(c.analysis?.warnings.join(" ")).toContain("partial roster");
});
it("does not populate unsupported facts or invent children from marital status", () => {
  const { c, output, group } = fixture();
  output.evidence[1].quotes = ["unsupported age quote"];
  populateInterview(c, interviewOutputSchema(populationSurvey).parse(output), [
    "speech",
  ]);
  const person = c.session.data.groups[group.id][0];
  expect(person.answers.pe4Age.value).toBeNull();
  for (const id of ["pe31", "pe32", "pe33"])
    if (person.answers[id]) expect(person.answers[id].value).toBeNull();
  expect(c.analysis?.warnings.length).toBeGreaterThan(0);
});
