import { SurveyApp } from "@/components/survey-app";
import { surveyRepository } from "@/lib/survey/registry";
export default async function SurveyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const definitions = await surveyRepository.list();
  return (
    <>
      <SurveyApp definitions={definitions} />
      {children}
    </>
  );
}
