"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useUnsavedChangesGuard } from "@/lib/client/use-unsaved-changes-guard";
import { useRouter } from "next/navigation";
import { addAssessmentLearningArea } from "@/app/actions/assessment-configuration";

const errors: Record<string, string> = {
  forbidden: "Your council membership does not permit this action.",
  not_found: "The assessment or council could not be found.",
  locked: "This assessment is no longer a draft. Its configuration is locked.",
  invalid_grade: "The selected grade does not belong to this assessment.",
  duplicate_area: "That learning area already exists for this grade. Your entry is preserved.",
  invalid_area: "Enter a valid learning area name (2–100 characters).",
  invalid_scoring: "Enter a maximum mark greater than zero with no more than three decimal places.",
  save_failed: "The learning area could not be saved. No success was recorded; your entry is preserved."
};

export function AssessmentLearningAreaForm({
  councilId,
  assessmentId,
  gradeId,
  gradeLabel
}: {
  councilId: string;
  assessmentId: string;
  gradeId: string;
  gradeLabel: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [maxMark, setMaxMark] = useState("100");
  const [required, setRequired] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = Boolean(name) || maxMark !== "100" || !required;

  useUnsavedChangesGuard(dirty, pending, {
    guardOtherFormSubmissions: true,
    ignoreFormSelector: ".assessment-learning-area-form-" + gradeId,
    message: "You have an unsaved learning area. Leave this page and discard it?"
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setSaved(false);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await addAssessmentLearningArea(formData);
        if (result.ok) {
          setName("");
          setMaxMark("100");
          setRequired(true);
          setSaved(true);
          router.refresh();
        } else {
          setError(errors[result.code] ?? errors.save_failed);
        }
      } catch {
        setError(errors.save_failed);
      }
    });
  }

  return (
    <form className={"inline-admin-form assessment-learning-area-form assessment-learning-area-form-" + gradeId} onSubmit={submit} aria-busy={pending}>
      <input type="hidden" name="councilId" value={councilId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <input type="hidden" name="gradeId" value={gradeId} />
      <p className="field-hint">Adding an area to {gradeLabel}.</p>
      <label htmlFor={`area-${gradeId}`}>Add learning area</label>
      <input id={`area-${gradeId}`} name="name" required minLength={2} maxLength={100} placeholder="Enter approved learning area name" value={name} onChange={(event) => { setName(event.target.value); setSaved(false); }} disabled={pending} />
      <label htmlFor={`area-max-${gradeId}`}>Maximum mark</label>
      <input id={`area-max-${gradeId}`} name="maxMark" type="number" min="0.001" max="99999.999" step="0.001" value={maxMark} onChange={(event) => { setMaxMark(event.target.value); setSaved(false); }} required disabled={pending} />
      <label htmlFor={`area-required-${gradeId}`}>Completeness requirement</label>
      <label><input id={`area-required-${gradeId}`} name="required" type="checkbox" checked={required} onChange={(event) => { setRequired(event.target.checked); setSaved(false); }} disabled={pending} /> Required for assessment completeness</label>
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      {saved ? <p className="form-notice" role="status">Learning area saved.</p> : null}
      <button className="secondary-button" type="submit" disabled={pending || !dirty}>{pending ? "Adding learning area…" : "Add area"}</button>
    </form>
  );
}
