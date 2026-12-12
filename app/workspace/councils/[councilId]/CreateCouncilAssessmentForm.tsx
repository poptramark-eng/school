"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { createCouncilAssessment, type CreateCouncilAssessmentState } from "@/app/actions/assessments";
import { ASSESSMENT_GRADE_OPTIONS } from "@/lib/assessments/validation";

const errorMessages: Record<string, string> = {
  invalid_input: "Enter a valid assessment title and period, and select at least one participating grade.",
  forbidden: "Your council membership does not permit assessment creation.",
  council_unavailable: "This council is no longer active and cannot create assessments.",
  duplicate_assessment: "An assessment with the same council, title and period already exists. Check the existing assessments before trying again.",
  assessment_create_failed: "The draft assessment could not be created. No success was recorded; your entries are preserved. Try again or contact support."
};

export function CreateCouncilAssessmentForm({ councilId }: { councilId: string }) {
  const [state, setState] = useState<CreateCouncilAssessmentState>({ kind: "idle" });
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [periodLabel, setPeriodLabel] = useState("");
  const [gradeCodes, setGradeCodes] = useState<string[]>([]);
  const dirty = Boolean(title.trim() || periodLabel.trim() || gradeCodes.length);

  useEffect(() => {
    if (!dirty || pending) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, pending]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await createCouncilAssessment(formData);
      setState(result);
    });
  }

  return (
    <>
      {state.kind === "error" ? <p className="form-alert" role="alert">{errorMessages[state.code] ?? errorMessages.assessment_create_failed}</p> : null}
      <form className="admin-form" onSubmit={submit} aria-busy={pending}>
        <input type="hidden" name="councilId" value={councilId} />
        <label htmlFor="assessmentTitle">Assessment title</label>
        <input id="assessmentTitle" name="title" value={title} onChange={event => setTitle(event.currentTarget.value)} required minLength={3} maxLength={120} placeholder="e.g. Term 1 Assessment" disabled={pending} />
        <label htmlFor="assessmentPeriod">Assessment period</label>
        <input id="assessmentPeriod" name="periodLabel" value={periodLabel} onChange={event => setPeriodLabel(event.currentTarget.value)} required minLength={2} maxLength={80} placeholder="e.g. 2027 Term 1" disabled={pending} />
        <fieldset className="grade-fieldset" disabled={pending} aria-describedby="assessment-grade-help">
          <legend>Participating grades</legend>
          <div className="grade-options">
            {ASSESSMENT_GRADE_OPTIONS.map(grade => (
              <label className="grade-option" key={grade.code}>
                <input
                  type="checkbox"
                  name="gradeCodes"
                  value={grade.code}
                  checked={gradeCodes.includes(grade.code)}
                  onChange={event => {
                    const checked = event.currentTarget.checked;
                    setGradeCodes(current => checked
                      ? [...current, grade.code]
                      : current.filter(code => code !== grade.code));
                  }}
                />
                <span>{grade.label}</span>
              </label>
            ))}
          </div>
          <p className="field-hint" id="assessment-grade-help">Select at least one grade. You can choose any combination from Grade 1 to Grade 9.</p>
        </fieldset>
        <button className="primary-button" type="submit" disabled={pending}>{pending ? "Creating draft…" : "Create draft assessment"}</button>
      </form>
    </>
  );
}
