import { describe, expect, it } from "vitest";
import { householdSurvey } from "../lib/survey/household";
import {
  addRecord,
  applyTurn,
  createSession,
  newId,
  type Target,
} from "../lib/engine/session";
import { editCapturedValue } from "../lib/engine/edit-captured";

function captured(fieldId = "name", value: string | number = "Rames Patil") {
  const initial = addRecord(createSession(householdSurvey, "en-IN"), "members");
  const target: Target = {
    groupId: "members",
    recordId: initial.data.groups.members[0].id,
    fieldId,
  };
  const transcript = String(value);
  return {
    initial,
    target,
    preview: applyTurn(initial, {
      id: newId(),
      revision: initial.revision,
      transcript,
      source: "browser",
      patches: [
        {
          target,
          value,
          state: "captured",
          correction: false,
          quote: transcript,
        },
      ],
    }).session,
  };
}
describe("editing a pending spoken answer", () => {
  it("corrects spelling and retains both speech evidence and manual correction history", () => {
    const { initial, target, preview } = captured();
    const result = editCapturedValue(preview, target, "Ramesh Patil");
    expect(result.error).toBeNull();
    const answer = result.session.data.groups.members[0].answers.name;
    expect(answer.value).toBe("Ramesh Patil");
    expect(answer.evidence?.source).toBe("manual");
    expect(answer.evidence?.quote).toBe("Ramesh Patil");
    expect(
      result.session.history.at(-1)?.before.groups.members[0].answers.name
        .value,
    ).toBe("Rames Patil");
    expect(
      result.session.history.at(-1)?.before.groups.members[0].answers.name
        .evidence?.source,
    ).toBe("browser");
    expect(initial.data.groups.members[0].answers.name.state).toBe("missing");
    expect(preview.data.groups.members[0].answers.name.value).toBe(
      "Rames Patil",
    );
  });
  it.each(["", " ", "x".repeat(201)])(
    "rejects an invalid text edit without mutation",
    (input) => {
      const { target, preview } = captured();
      const result = editCapturedValue(preview, target, input);
      expect(result.error).not.toBeNull();
      expect(result.session).toBe(preview);
    },
  );
  it("validates numeric edits before acceptance", () => {
    const { target, preview } = captured("age", 38);
    expect(
      editCapturedValue(preview, target, "39").session.data.groups.members[0]
        .answers.age.value,
    ).toBe(39);
    expect(
      editCapturedValue(preview, target, "thirty").session.data.groups
        .members[0].answers.age.value,
    ).toBe(30);
    for (const input of ["145", "-1", "thirty point five", ""]) {
      const result = editCapturedValue(preview, target, input);
      expect(result.error).not.toBeNull();
      expect(result.session).toBe(preview);
    }
  });
  it("does not turn an enum into arbitrary text", () => {
    const { target, preview } = captured("relation", "head");
    expect(editCapturedValue(preview, target, "arbitrary").session).toBe(
      preview,
    );
  });
});
