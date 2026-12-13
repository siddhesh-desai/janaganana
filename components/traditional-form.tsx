"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AudioLines,
  CheckCheck,
  ClipboardCheck,
  MousePointer2,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { tr, type FieldDefinition } from "@/lib/survey/schema";
import { SurveyQuestions } from "./survey-questions";
import { isQuestionVisible } from "@/lib/survey/census-rules";
import { notApplicable } from "@/lib/survey/input";
import {
  type Answer,
  type Session,
  type Target,
  progress,
  problems,
  entryFieldFor,
  answerError,
} from "@/lib/engine/session";

export type ManualCommit = (
  target: Target,
  input: string,
  state?: "captured" | "unknown" | "refused",
) => string | null | Promise<string | null>;
type Props = {
  session: Session;
  draftSaved?: boolean;
  legacyInference?: (target: Target) => string | undefined;
  onCommit: ManualCommit;
  onAdd: (groupId: string) => void;
  onRemove: (groupId: string, id: string) => void;
  onReview: () => void;
  beforeReview?: ReactNode;
};
function FormField({
  field,
  target,
  answer,
  session,
  onCommit,
  onValidity,
  inferenceReason,
}: {
  field: FieldDefinition;
  target: Target;
  answer: Answer;
  session: Session;
  onCommit: ManualCommit;
  onValidity: (key: string, error: string | null) => void;
  inferenceReason?: string;
}) {
  const key = JSON.stringify(target),
    id = `form-${target.groupId ?? "household"}-${target.recordId ?? "root"}-${field.id}`;
  const [draft, setDraft] = useState(
    answer.value === null ? "" : String(answer.value),
  );
  const [error, setError] = useState("");
  const dirty = useRef(false);
  useEffect(() => {
    setDraft(answer.value === null ? "" : String(answer.value));
    dirty.current = false;
  }, [answer.value, answer.state]);
  useEffect(() => () => onValidity(key, null), [key, onValidity]);
  function commit(
    value: string,
    state: "captured" | "unknown" | "refused" = "captured",
  ) {
    const result = onCommit(target, value, state);
    const finish = (issue: string | null) => {
      setError(issue ?? "");
      onValidity(key, issue);
      if (!issue) dirty.current = false;
    };
    if (result instanceof Promise)
      void result
        .then(finish)
        .catch(() => finish("Could not save this answer. Retry."));
    else finish(result);
  }
  const label = `${field.officialNumber ? `${field.officialNumber}. ` : ""}${tr(field.label, session.locale)}`;
  const entryField = entryFieldFor(session, target) ?? field;
  const validationError =
    error ||
    (answer.state !== "missing" && !dirty.current
      ? answerError(session, target, answer.value, answer.state)
      : null);
  const describedBy =
    [
      field.type === "integer" ? `${id}-hint` : null,
      field.type === "text" ? `${id}-dictation` : null,
      validationError ? `${id}-error` : null,
      inferenceReason ? `${id}-inference` : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className={`traditional-field ${validationError ? "has-error" : ""}`}>
      <label htmlFor={id}>
        {label}
        {field.required && <span aria-hidden="true"> *</span>}
      </label>
      {field.type === "select" ? (
        <select
          id={id}
          value={draft}
          aria-invalid={!!validationError}
          aria-describedby={describedBy}
          onChange={(event) => {
            setDraft(event.target.value);
            commit(event.target.value);
          }}
        >
          <option value="">Choose an answer</option>
          {draft === notApplicable && !entryField.allowNotApplicable && (
            <option value={notApplicable} disabled>
              Not applicable — review required
            </option>
          )}
          {entryField.options.map((option) => (
            <option key={option.value} value={option.value}>
              {tr(option.label, session.locale)}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type={
            field.type === "integer"
              ? "number"
              : field.type === "date"
                ? "date"
                : "text"
          }
          value={draft === notApplicable ? "" : draft}
          readOnly={!!answer.derivedFrom}
          min={field.min}
          max={field.max}
          step={field.type === "integer" ? 1 : undefined}
          maxLength={200}
          placeholder={
            field.placeholder ??
            (field.type === "integer" ? "Enter a whole number" : undefined)
          }
          inputMode={
            field.format === "mobile" || field.format === "aadhaar"
              ? "numeric"
              : field.type === "integer"
                ? "numeric"
                : undefined
          }
          autoComplete="off"
          aria-invalid={!!validationError}
          aria-describedby={describedBy}
          onChange={(event) => {
            setDraft(event.target.value);
            dirty.current = true;
            onValidity(key, "Save this change first.");
            setError("");
          }}
          onBlur={() => {
            if (dirty.current) commit(draft);
          }}
        />
      )}
      {field.type === "text" && (
        <span className="form-dictation-hint" id={`${id}-dictation`}>
          <AudioLines size={14} aria-hidden="true" />
          {session.locale === "hi-IN"
            ? "यहाँ Wispr Flow से बोलें या टाइप करें। अगले खाने के लिए Tab दबाएँ।"
            : "Dictate here with Wispr Flow, or type. Press Tab for the next field."}
        </span>
      )}
      {field.type === "integer" && (
        <span className="form-field-hint" id={`${id}-hint`}>
          {answer.derivedFrom
            ? session.locale === "hi-IN"
              ? `जन्म तिथि से गणना (${answer.derivedFrom.asOf} को)। बदलने के लिए जन्म तिथि सुधारें।`
              : `Calculated from date of birth as of ${answer.derivedFrom.asOf} (interview start). Edit date of birth to change it.`
            : field.min === 0
              ? "Whole numbers only. Enter 0 if none."
              : `Whole numbers only, starting at ${field.min ?? 0}.`}
        </span>
      )}
      {validationError && (
        <p id={`${id}-error`} role="alert">
          {validationError}
        </p>
      )}
      {inferenceReason && (
        <small className="answer-inference" id={`${id}-inference`}>
          <strong>{session.locale === "hi-IN" ? "अनुमानित" : "Inferred"}</strong>
          {inferenceReason}
        </small>
      )}
      {!answer.derivedFrom &&
        (field.allowUnknown ||
          (entryField.allowNotApplicable && field.type !== "select")) && (
          <div
            className="form-answer-actions"
            role="group"
            aria-label={`Answer status for ${label}`}
          >
            {field.allowUnknown && (
              <>
                <button
                  type="button"
                  aria-pressed={answer.state === "unknown"}
                  onClick={() => commit("", "unknown")}
                >
                  Unknown
                </button>
                <button
                  type="button"
                  aria-pressed={answer.state === "refused"}
                  onClick={() => commit("", "refused")}
                >
                  Declined
                </button>
              </>
            )}
            {entryField.allowNotApplicable && field.type !== "select" && (
              <button
                type="button"
                aria-pressed={
                  answer.state === "captured" && answer.value === notApplicable
                }
                onClick={() => commit(notApplicable)}
              >
                Not applicable
              </button>
            )}
          </div>
        )}
    </div>
  );
}
export function TraditionalForm({
  session,
  draftSaved = true,
  legacyInference,
  onCommit,
  onAdd,
  onRemove,
  onReview,
  beforeReview,
}: Props) {
  const say = (english: string, hindi: string) =>
    session.locale === "hi-IN" ? hindi : english;
  const [notice, setNotice] = useState("");
  const errors = useRef<Record<string, string>>({});
  const [hasErrors, setHasErrors] = useState(false);
  const markValidity = useCallback((key: string, error: string | null) => {
    if (error) errors.current[key] = error;
    else delete errors.current[key];
    setHasErrors(Object.keys(errors.current).length > 0);
  }, []);
  const stats = progress(session),
    issues = problems(session);
  function review() {
    (document.activeElement as HTMLElement | null)?.blur();
    if (stats.resolved < stats.total || Object.keys(errors.current).length) {
      setNotice(
        "Please correct or save the highlighted answers before reviewing.",
      );
      return;
    }
    setNotice("");
    onReview();
  }
  const renderField = (
    field: FieldDefinition,
    target: Target,
    answer: Answer,
  ) =>
    isQuestionVisible(session, target) && (
      <FormField
        key={JSON.stringify(target)}
        field={field}
        target={target}
        answer={answer}
        session={session}
        onCommit={onCommit}
        onValidity={markValidity}
        inferenceReason={
          answer.evidence?.inferenceReason ?? legacyInference?.(target)
        }
      />
    );
  return (
    <section className="traditional-form" aria-label="Survey form">
      <div className="form-page-heading">
        <span className="eyebrow">FORM ENTRY</span>
        <h1>{tr(session.definition.title, session.locale)}</h1>
        <p>
          {say(
            "Dictate with Wispr Flow or type. Changes save when you leave a field.",
            "Wispr Flow से बोलें या टाइप करें। खाना छोड़ने पर बदलाव सुरक्षित होते हैं।",
          )}
        </p>
      </div>
      {session.mode !== "conversation" && (
        <section
          className="wispr-form-guide"
          aria-label={say(
            "Using Wispr Flow in this form",
            "इस फ़ॉर्म में Wispr Flow का इस्तेमाल",
          )}
        >
          <div className="wispr-form-heading">
            <AudioLines size={23} aria-hidden="true" />
            <h2>
              {say(
                "Speak with Wispr Flow. Or type.",
                "Wispr Flow से बोलें। या टाइप करें।",
              )}
            </h2>
            <a
              href="https://wisprflow.ai/downloads"
              target="_blank"
              rel="noreferrer"
            >
              {say("Get Flow", "Flow पाएँ")}
            </a>
          </div>
          <ol className="wispr-form-steps">
            <li>
              <MousePointer2 size={19} aria-hidden="true" />
              {say("Choose a text field", "टेक्स्ट वाला खाना चुनें")}
            </li>
            <li>
              <AudioLines size={19} aria-hidden="true" />
              {say("Use Flow & speak", "Flow चालू करें और बोलें")}
            </li>
            <li>
              <ClipboardCheck size={19} aria-hidden="true" />
              {say("Check, then Tab", "जाँचें, फिर Tab दबाएँ")}
            </li>
          </ol>
          <details>
            <summary>{say("How to activate Flow", "Flow कैसे चालू करें")}</summary>
            <div>
              <p>
                {say(
                  "With Wispr Flow installed and set up: on Mac, hold Fn; on Windows, hold Ctrl + Win. Speak, then release to insert text. Use your configured shortcut if different.",
                  "Wispr Flow इंस्टॉल और सेट अप होने पर: Mac पर Fn और Windows पर Ctrl + Win दबाकर रखें। बोलें, फिर छोड़ें ताकि टेक्स्ट भर जाए। आपने शॉर्टकट बदला है तो वही इस्तेमाल करें।",
                )}
              </p>
              <p>
                {say(
                  "On iPhone, use the Flow keyboard; on Android, use the Flow Bubble in a focused text field. Type counts and dates, and select dropdown answers.",
                  "iPhone पर Flow कीबोर्ड और Android पर चुने हुए टेक्स्ट खाने में Flow Bubble इस्तेमाल करें। गिनती और तारीखें टाइप करें तथा ड्रॉपडाउन में जवाब चुनें।",
                )}
              </p>
              <a
                href="https://docs.wisprflow.ai/articles/6409258247-starting-your-first-dictation"
                target="_blank"
                rel="noreferrer"
              >
                {say("Wispr Flow setup guide", "Wispr Flow सेटअप गाइड")}
              </a>
            </div>
          </details>
        </section>
      )}
      <SurveyQuestions
        definition={session.definition}
        locale={session.locale}
      />
      {session.definition.source && (
        <p className="survey-response-note">
          Enter a number for counts, including 0 when there are none. “Not
          applicable” is available when earlier answers put a question outside
          scope. Use Unknown or Declined when needed.
        </p>
      )}
      <section className="form-section">
        <h2>Household details</h2>
        <div className="form-fields-grid">
          {session.definition.fields.map((field) =>
            renderField(
              field,
              { fieldId: field.id },
              session.data.answers[field.id],
            ),
          )}
        </div>
      </section>
      {session.definition.groups.map((group) => (
        <section className="form-repeat-group" key={group.id}>
          <div className="form-group-heading">
            <h2>
              <Users size={19} />
              {tr(group.label, session.locale)}
            </h2>
            <span>{session.data.groups[group.id].length} records</span>
          </div>
          {!session.data.groups[group.id].length && (
            <p className="form-empty">
              Enter the household size to create member forms, or add a member
              below.
            </p>
          )}
          {session.data.groups[group.id].map((record, index) => (
            <section className="form-section" key={record.id}>
              <div className="form-member-heading">
                <h3>
                  {String(
                    record.answers[group.displayField]?.value ??
                      `${tr(group.singular, session.locale)} ${index + 1}`,
                  )}
                </h3>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${tr(group.singular, session.locale)} ${index + 1}`}
                  onClick={() => onRemove(group.id, record.id)}
                >
                  <Trash2 size={17} />
                </button>
              </div>
              <div className="form-fields-grid">
                {group.fields.map((field) =>
                  renderField(
                    field,
                    {
                      groupId: group.id,
                      recordId: record.id,
                      fieldId: field.id,
                    },
                    record.answers[field.id],
                  ),
                )}
              </div>
            </section>
          ))}
          <button
            type="button"
            className="add-member"
            disabled={session.data.groups[group.id].length >= group.maxRecords}
            onClick={() => onAdd(group.id)}
          >
            <Plus size={17} />
            Add {tr(group.singular, session.locale).toLowerCase()}
          </button>
        </section>
      ))}
      {notice && (
        <div className="inline-alert" role="alert">
          {notice}
        </div>
      )}
      <div
        className={`form-review-footer${beforeReview ? " form-review-footer-with-actions" : ""}`}
      >
        <div className="form-footer-status">
          <span className="form-draft-status" role="status">
            <CheckCheck size={17} />
            {draftSaved ? "Draft saved on this device" : "Draft not saved"}
          </span>
          <div className="form-completion">
            <div>
              <strong>
                {stats.resolved} / {stats.total} fields resolved
              </strong>
              <span>
                {issues.length
                  ? `${issues.length} checks still need attention`
                  : "Ready to review and submit"}
              </span>
            </div>
            <progress
              value={stats.resolved}
              max={stats.total || 1}
              aria-label="Form completeness"
            />
          </div>
        </div>
        <div className="form-footer-actions">
          {beforeReview}
          <button
            type="button"
            className="btn primary"
            disabled={stats.resolved < stats.total || hasErrors}
            onClick={review}
          >
            Review
          </button>
        </div>
      </div>
    </section>
  );
}
