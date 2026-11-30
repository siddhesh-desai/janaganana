import { tr, type Locale, type SurveyDefinition } from "@/lib/survey/schema";

export function SurveyQuestions({
  definition,
  locale,
}: {
  definition: SurveyDefinition;
  locale: Locale;
}) {
  if (!definition.source) return null;
  const fields = [
    ...definition.fields,
    ...definition.groups.flatMap((g) => g.fields),
  ].filter((field) => field.officialNumber);
  return (
    <details className="survey-questions">
      <summary>View {fields.length} notified survey items</summary>
      <p>
        Based on the notified items in {definition.source.notification},
        published {definition.source.publishedOn}.
        {definition.groups.length > 0 &&
          " Repeat these items for every household member. Household size is an app setup field."}{" "}
        Gender is the app’s wording. Date of birth and age use separate fields.
        Hindi text is an app translation. These are notified items; the Gazette
        does not specify every sub-question or response code.
      </p>
      <a href={definition.source.url} target="_blank" rel="noreferrer">
        Official Gazette · {definition.source.notification}
      </a>
      {definition.source.responseOptionsUrl && (
        <p>
          <a
            href={definition.source.responseOptionsUrl}
            target="_blank"
            rel="noreferrer"
          >
            Official response options
          </a>
        </p>
      )}
      <ol>
        {fields.map((field) => (
          <li key={field.id} value={field.officialNumber}>
            {tr(field.officialQuestion ?? field.question, locale)}
          </li>
        ))}
      </ol>
    </details>
  );
}
