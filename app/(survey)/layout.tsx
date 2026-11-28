import { SurveyApp } from "@/components/survey-app";
import { surveyRepository } from "@/lib/survey/registry";
export default async function SurveyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const definition = await surveyRepository.get("household", 1);
  if (!definition) throw new Error("Survey definition is unavailable.");
  return (
    <>
      <SurveyApp definition={definition} />
      {children}
    </>
  );
}
