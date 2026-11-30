import { describe, expect, it } from "vitest";
import { populationSurvey } from "../lib/survey/census";
import { completedYears } from "../lib/survey/census-derived";
import {
  addRecord,
  applyTurn,
  createSession,
  newId,
  reconcileApplicability,
  sessionSchema,
  undo,
  type Patch,
} from "../lib/engine/session";

describe("calculated completed age", () => {
  it.each([
    ["2000-11-30", "2026-11-29", 25],
    ["2000-11-30", "2026-11-30", 26],
    ["2000-11-30", "2026-12-01", 26],
    ["2026-11-30", "2026-11-30", 0],
    ["2000-02-29", "2025-02-28", 24],
    ["2000-02-29", "2025-03-01", 25],
    ["2026-12-01", "2026-11-30", undefined],
    ["2001-02-29", "2026-11-30", undefined],
    ["2000", "2026-11-30", undefined],
  ])("calculates %s on %s as %s", (dob, asOf, expected) => {
    expect(completedYears(dob, asOf)).toBe(expected);
  });

  function setup() {
    let session = addRecord(
      createSession(populationSurvey, "en-IN"),
      "members",
    );
    // UTC date differs from India; reference day must be 30 November.
    session.createdAt = "2026-11-29T20:00:00Z";
    const target = {
      groupId: "members",
      recordId: session.data.groups.members[0].id,
    };
    return {
      get session() {
        return session;
      },
      get age() {
        return session.data.groups.members[0].answers.pe4Age;
      },
      set(
        fieldId: string,
        value: string | number | null,
        state: Patch["state"] = "captured",
      ) {
        const quote = String(value ?? state);
        const result = applyTurn(session, {
          id: newId(),
          revision: session.revision,
          transcript: quote,
          source: "manual",
          patches: [
            {
              target: { ...target, fieldId },
              value,
              state,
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

  it("recalculates on DOB corrections, records provenance, isolates members and supports undo/reload", () => {
    const form = setup();
    expect(form.set("pe4", "2000-11-30").errors).toEqual([]);
    expect(form.age).toEqual({
      value: 26,
      state: "captured",
      derivedFrom: { fieldId: "pe4", asOf: "2026-11-30" },
    });
    form.set("pe4", "2000-12-01");
    expect(form.age.value).toBe(25);
    expect(undo(form.session).data.groups.members[0].answers.pe4Age.value).toBe(
      26,
    );
    const reloaded = reconcileApplicability(
      sessionSchema.parse(JSON.parse(JSON.stringify(form.session))),
    );
    expect(reloaded.data.groups.members[0].answers.pe4Age).toEqual(form.age);
    expect(
      addRecord(form.session, "members").data.groups.members[1].answers.pe4Age
        .state,
    ).toBe("missing");
    expect(form.set("pe4Age", 42).errors[0]).toContain("calculated");
    expect(form.set("pe4", "2026-12-01").errors).not.toHaveLength(0);
    expect(form.age.value).toBe(25);
  });

  it.each(["unknown", "refused"] as const)(
    "allows manual age after DOB is %s and recalculates when DOB returns",
    (state) => {
      const form = setup();
      form.set("pe4", "2000-11-30");
      form.set("pe4", null, state);
      expect(form.age).toEqual({ value: null, state: "missing" });
      expect(form.set("pe4Age", 27).errors).toEqual([]);
      expect(form.age.value).toBe(27);
      form.set("pe4", "2000-11-30");
      expect(form.age.value).toBe(26);
      expect(form.age.evidence).toBeUndefined();
    },
  );
});
