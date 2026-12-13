import { ClipboardList } from "lucide-react";
import {
  answerFor,
  problems,
  type Session,
  type Target,
} from "@/lib/engine/session";
import { isQuestionSkipped } from "@/lib/survey/census-rules";
import {
  tr,
  type FieldDefinition,
  type Locale,
  type SurveyDefinition,
} from "@/lib/survey/schema";

export function ConversationPoints({
  definition,
  locale,
  session,
}: {
  definition: SurveyDefinition;
  locale: Locale;
  session?: Session;
}) {
  const say = (en: string, hi: string) => (locale === "hi-IN" ? hi : en);
  const issues = session ? problems(session) : [];
  function fieldItem(field: FieldDefinition, target: Target) {
    const answer = session && answerFor(session, target);
    const skipped = session && isQuestionSkipped(session, target);
    const invalid = issues.some(
      (issue) =>
        issue.target?.fieldId === target.fieldId &&
        issue.target?.recordId === target.recordId &&
        issue.target?.groupId === target.groupId,
    );
    const captured = answer && answer.state !== "missing" && !invalid;
    return (
      <li key={field.id}>
        <details>
          <summary>
            <span>{tr(field.label, locale)}</span>
            <small>
              {skipped
                ? say("Not applicable", "लागू नहीं")
                : captured
                  ? say("Captured", "दर्ज")
                  : field.allowNotApplicable
                    ? say("If applicable", "लागू होने पर")
                    : field.required
                      ? say("Required", "ज़रूरी")
                      : say("Optional", "वैकल्पिक")}
            </small>
          </summary>
          <p>{tr(field.question, locale)}</p>
          {field.options.length > 0 && (
            <ul className="conversation-point-options">
              {field.options.map((option) => (
                <li key={option.value}>{tr(option.label, locale)}</li>
              ))}
            </ul>
          )}
        </details>
      </li>
    );
  }
  return (
    <details className="conversation-points" open>
      <summary>
        <ClipboardList size={18} aria-hidden="true" />
        <span>
          {say(
            "Points to cover in conversation",
            "बातचीत में शामिल करने वाली बातें",
          )}
        </span>
      </summary>
      <div className="conversation-points-body">
        <p>{tr(definition.title, locale)}</p>
        <h2>{say("Household details", "परिवार की जानकारी")}</h2>
        <ul>
          {definition.fields.map((field) =>
            fieldItem(field, { fieldId: field.id }),
          )}
        </ul>
        {definition.groups.map((group) => {
          const records = session?.data.groups[group.id] ?? [];
          return (
            <section key={group.id}>
              <h2>{tr(group.label, locale)}</h2>
              <p>
                {say(
                  "Cover these points for every household member.",
                  "परिवार के हर सदस्य के लिए ये बातें बताएँ।",
                )}
              </p>
              {records.length ? (
                records.map((record, index) => (
                  <details
                    key={record.id}
                    className="conversation-member-points"
                  >
                    <summary>
                      {String(
                        record.answers[group.displayField]?.value ||
                          `${tr(group.singular, locale)} ${index + 1}`,
                      )}
                    </summary>
                    <ul>
                      {group.fields.map((field) =>
                        fieldItem(field, {
                          groupId: group.id,
                          recordId: record.id,
                          fieldId: field.id,
                        }),
                      )}
                    </ul>
                  </details>
                ))
              ) : (
                <ul>
                  {group.fields.map((field) =>
                    fieldItem(field, { groupId: group.id, fieldId: field.id }),
                  )}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </details>
  );
}
