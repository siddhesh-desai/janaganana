import { householdSurvey } from "./household";
import type { SurveyDefinition } from "./schema";

// Round 3: a repository can return published, validated user definitions here.
// Sessions pin the definition snapshot; editing a form cannot alter existing records.
export interface SurveyRepository {
  list(): Promise<SurveyDefinition[]>;
  get(id: string, version: number): Promise<SurveyDefinition | undefined>;
}
export const surveyRepository: SurveyRepository = {
  async list() {
    return [householdSurvey];
  },
  async get(id, version) {
    return id === householdSurvey.id && version === householdSurvey.version
      ? householdSurvey
      : undefined;
  },
};
