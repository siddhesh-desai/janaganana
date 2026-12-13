"use client";
import type { ReactNode } from "react";
import {
  AlertCircle,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Download,
  FileCheck2,
  Users,
} from "lucide-react";
import { copy } from "@/lib/i18n";
import { tr, type FieldDefinition } from "@/lib/survey/schema";
import {
  answerFor,
  displayValue,
  problems,
  progress,
  type Session,
  type Target,
} from "@/lib/engine/session";
import { isQuestionSkipped } from "@/lib/survey/census-rules";
export function SurveyReview({
  session,
  confirmed,
  notice,
  onConfirmed,
  onEdit,
  onComplete,
  onReopen,
  onStartOver,
  onDownload,
  renderField,
  recordName,
  legacyInference,
  blocked = false,
}: {
  session: Session;
  confirmed: boolean;
  notice?: string;
  onConfirmed: (v: boolean) => void;
  onEdit: (target?: Target) => void;
  onComplete: () => void;
  onReopen: () => void;
  onStartOver: () => void;
  onDownload: (format: "json" | "csv") => void;
  renderField?: (f: FieldDefinition, t: Target) => ReactNode;
  recordName?: (group: string, record: string) => string;
  legacyInference?: (target: Target) => string | undefined;
  blocked?: boolean;
}) {
  const c = copy(session.locale),
    stats = progress(session),
    issues = problems(session);
  const fieldRow =
    renderField ??
    ((field: FieldDefinition, target: Target) => {
      if (isQuestionSkipped(session, target)) return null;
      const answer = answerFor(session, target)!;
      const inferenceReason =
        answer.evidence?.inferenceReason ?? legacyInference?.(target);
      return (
        <div
          className={`answer-row ${answer.state === "missing" ? "unanswered" : "answered"}`}
          key={JSON.stringify(target)}
        >
          <div className="answer-content">
            <span className="answer-label">
              {tr(field.label, session.locale)}
            </span>
            <strong>{displayValue(field, answer, session.locale)}</strong>
            {inferenceReason && (
              <small className="answer-inference">
                <strong>
                  {session.locale === "hi-IN" ? "अनुमानित" : "Inferred"}
                </strong>
                {inferenceReason}
              </small>
            )}
            {answer.evidence && <small>{answer.evidence.quote}</small>}
          </div>
          {!session.completed && (
            <button className="btn text-btn" onClick={() => onEdit(target)}>
              {c.edit}
            </button>
          )}
        </div>
      );
    });
  return (
    <section className="review-page">
      <div className={`review-hero ${session.completed ? "success" : ""}`}>
        <span className="review-symbol">
          {session.completed ? (
            <CheckCheck size={34} />
          ) : (
            <FileCheck2 size={30} />
          )}
        </span>
        <span className="eyebrow">
          {session.completed ? c.confirmedStage : c.reviewStage}
        </span>
        <h1>{session.completed ? c.complete : c.reviewTitle}</h1>
        <p>{session.completed ? c.completionHint : c.reviewHint}</p>
      </div>
      <div className="review-metrics">
        <div>
          <strong>
            {stats.resolved}/{stats.total}
          </strong>
          <span>{c.resolved}</span>
        </div>
        <div>
          <strong>
            {Object.values(session.data.groups).reduce(
              (n, r) => n + r.length,
              0,
            )}
          </strong>
          <span>{c.memberRecords}</span>
        </div>
        <div>
          <strong>{issues.length}</strong>
          <span>{c.remaining}</span>
        </div>
      </div>
      {!!issues.length && (
        <div className="review-issues">
          <h2>
            <AlertCircle size={18} />
            {c.reviewIssues}
          </h2>
          {issues.map((issue, i) => (
            <button key={i} onClick={() => onEdit(issue.target)}>
              {issue.message}
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      )}
      <div className="review-record">
        <h2>{c.householdDetails}</h2>
        {session.definition.fields.map((f) => fieldRow(f, { fieldId: f.id }))}
        {session.definition.groups.map((group) =>
          session.data.groups[group.id].map((record, index) => (
            <section className="review-member" key={record.id}>
              <h3>
                <Users size={18} />
                {recordName?.(group.id, record.id) ??
                  String(
                    record.answers[group.displayField]?.value ??
                      `${tr(group.singular, session.locale)} ${index + 1}`,
                  )}
              </h3>
              <div className="review-fields">
                {group.fields.map((f) =>
                  fieldRow(f, {
                    groupId: group.id,
                    recordId: record.id,
                    fieldId: f.id,
                  }),
                )}
              </div>
            </section>
          )),
        )}
      </div>
      {notice && (
        <div className="inline-alert" role="status">
          {notice}
        </div>
      )}
      {session.completed ? (
        <div className="export-card">
          <div>
            <CheckCircle2 size={22} />
            <div>
              <h2>{c.completed}</h2>
              <p>{c.exportHint}</p>
            </div>
          </div>
          <div className="button-row">
            <button className="btn primary" onClick={() => onDownload("json")}>
              <Download size={17} />
              JSON
            </button>
            <button className="btn secondary" onClick={() => onDownload("csv")}>
              <Download size={17} />
              CSV
            </button>
          </div>
          <button className="btn text-btn" onClick={onReopen}>
            {c.reopen}
          </button>
          <button className="btn text-btn" onClick={onStartOver}>
            {c.startOver}
          </button>
        </div>
      ) : (
        <div className="confirmation-card">
          <label className="check-label">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={!!issues.length || blocked}
              onChange={(e) => onConfirmed(e.target.checked)}
            />
            <span>{c.confirmation}</span>
          </label>
          <div className="button-row">
            <button className="btn secondary" onClick={() => onEdit()}>
              {c.back}
            </button>
            <button
              className="btn primary"
              disabled={!!issues.length || !confirmed || blocked}
              onClick={onComplete}
            >
              <CheckCheck size={18} />
              {c.finish}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
