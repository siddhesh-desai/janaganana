import {
  applyTurn,
  answerFor,
  fieldFor,
  newId,
  type Session,
  type Target,
} from "./session";

/** A deliberate edit retains the original transcription in the correction history. */
export function editCapturedValue(
  session: Session,
  target: Target,
  input: string,
): { session: Session; error: string | null } {
  const field = fieldFor(session, target),
    answer = answerFor(session, target);
  if (
    !field ||
    !answer ||
    answer.state !== "captured" ||
    field.type === "select"
  )
    return {
      session,
      error:
        "This answer cannot be edited here. Please answer the question again.",
    };
  const transcript = input.trim();
  const value =
    field.type === "integer"
      ? transcript
        ? Number(transcript)
        : NaN
      : transcript;
  const result = applyTurn(session, {
    id: newId(),
    revision: session.revision,
    transcript,
    source: "manual",
    patches: [
      { target, value, state: "captured", correction: true, quote: transcript },
    ],
  });
  return {
    session: result.session,
    error: result.errors.length ? result.errors.join(" ") : null,
  };
}
