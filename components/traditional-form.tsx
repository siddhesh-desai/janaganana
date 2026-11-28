"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCheck, FileCheck2, Plus, Trash2, Users } from "lucide-react";
import { tr, type FieldDefinition } from "@/lib/survey/schema";
import {
  type Answer,
  type Session,
  type Target,
  progress,
  problems,
} from "@/lib/engine/session";

export type ManualCommit = (
  target: Target,
  input: string,
  state?: "captured" | "unknown" | "refused",
) => string | null;
type Props = {
  session: Session;
  onCommit: ManualCommit;
  onAdd: (groupId: string) => void;
  onRemove: (groupId: string, id: string) => void;
  onReview: () => void;
};
function FormField({
  field,
  target,
  answer,
  session,
  onCommit,
  onValidity,
}: {
  field: FieldDefinition;
  target: Target;
  answer: Answer;
  session: Session;
  onCommit: ManualCommit;
  onValidity: (key: string, error: string | null) => void;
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
    const issue = onCommit(target, value, state);
    setError(issue ?? "");
    onValidity(key, issue);
    if (!issue) dirty.current = false;
  }
  const label = tr(field.label, session.locale);
  return (
    <div className={`traditional-field ${error ? "has-error" : ""}`}>
      <label htmlFor={id}>
        {label}
        {field.required && <span aria-hidden="true"> *</span>}
      </label>
      {field.type === "select" ? (
        <select
          id={id}
          value={draft}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            commit(event.target.value);
          }}
        >
          <option value="">Choose an answer</option>
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {tr(option.label, session.locale)}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type={field.type === "integer" ? "number" : "text"}
          value={draft}
          min={field.min}
          max={field.max}
          step={field.type === "integer" ? 1 : undefined}
          maxLength={200}
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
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
      {answer.state === "unknown" || answer.state === "refused" ? (
        <span className="form-answer-state">
          {answer.state === "unknown" ? "Marked unknown" : "Answer declined"}
        </span>
      ) : null}
      {error && (
        <p id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
      {field.allowUnknown && (
        <div className="form-unknown-actions">
          <button type="button" onClick={() => commit("", "unknown")}>
            Unknown
          </button>
          <button type="button" onClick={() => commit("", "refused")}>
            Declined
          </button>
        </div>
      )}
    </div>
  );
}
export function TraditionalForm({
  session,
  onCommit,
  onAdd,
  onRemove,
  onReview,
}: Props) {
  const [notice, setNotice] = useState("");
  const errors = useRef<Record<string, string>>({});
  const markValidity = useCallback((key: string, error: string | null) => {
    if (error) errors.current[key] = error;
    else delete errors.current[key];
  }, []);
  const stats = progress(session),
    issues = problems(session);
  function review() {
    (document.activeElement as HTMLElement | null)?.blur();
    if (Object.keys(errors.current).length) {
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
  ) => (
    <FormField
      key={JSON.stringify(target)}
      field={field}
      target={target}
      answer={answer}
      session={session}
      onCommit={onCommit}
      onValidity={markValidity}
    />
  );
  return (
    <section className="traditional-form" aria-label="Survey form">
      <div className="form-page-heading">
        <span className="eyebrow">FORM ENTRY</span>
        <h1>{tr(session.definition.title, session.locale)}</h1>
        <p>
          Enter the details below. Answers save as you leave each field. No
          microphone or question audio is used.
        </p>
      </div>
      <div className="form-completion">
        <FileCheck2 size={21} />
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
      <div className="form-review-footer">
        <span>
          <CheckCheck size={17} />
          Draft saved on this device
        </span>
        <button type="button" className="btn primary" onClick={review}>
          Review & submit
        </button>
      </div>
    </section>
  );
}
