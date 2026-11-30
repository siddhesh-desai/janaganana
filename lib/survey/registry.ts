import { householdSurvey } from "./household";
import { censusSurveys, legacyCensusSurveys } from "./census";
import type { SurveyDefinition } from "./schema";

// Round 3: a repository can return published, validated user definitions here.
// Sessions pin the definition snapshot; editing a form cannot alter existing records.
export interface SurveyRepository {
  list(): Promise<SurveyDefinition[]>;
  get(id: string, version: number): Promise<SurveyDefinition | undefined>;
}
export const surveyRepository: SurveyRepository = {
  async list() {
    return censusSurveys;
  },
  async get(id, version) {
    return [...censusSurveys, ...legacyCensusSurveys, householdSurvey].find(
      (survey) => survey.id === id && survey.version === version,
    );
  },
};
