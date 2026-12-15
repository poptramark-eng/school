"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { updateAssessmentLearningArea } from "@/app/actions/assessment-configuration";
import { useUnsavedChangesGuard } from "@/lib/client/use-unsaved-changes-guard";

const errors: Record<string, string> = {
  forbidden: "Your council membership does not permit this change.",
  not_found: "The assessment or council could not be found.",
  locked: "Learning areas can only be corrected while the assessment is a draft.",
  invalid_grade: "The assessment grade is no longer available.",
  area_unavailable: "This learning area is no longer available. Refresh the page and try again.",
  area_in_use: "This learning area already has a rubric or result data attached. Its definition is protected; add a replacement area instead.",
  duplicate_area: "Another learning area in this grade already uses that name/code.",
  invalid_area: "Enter a valid learning area name between 2 and 100 characters.",
  invalid_scoring: "Enter a maximum mark greater than zero with no more than three decimal places.",
  save_failed: "The learning area could not be updated. No success was recorded; your changes are preserved."
};

export function AssessmentLearningAreaEditForm({
  councilId,
  assessmentId,
  gradeId,
  area
}: {
  councilId: string;
  assessmentId: string;
  gradeId: string;
  area: { id: string; name: string; code: string; maxMark: string; required: boolean };
}) {
  const router = useRouter();
  const [name, setName] = useState(area.name);
  const [maxMark, setMaxMark] = useState(area.maxMark);
  const [required, setRequired] = useState(area.required);
  const [savedName, setSavedName] = useState(area.name);
  const [savedMaxMark, setSavedMaxMark] = useState(area.maxMark);
  const [savedRequired, setSavedRequired] = useState(area.required);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = name !== savedName || maxMark !== savedMaxMark || required !== savedRequired;
  const formClass = "assessment-learning-area-edit-form-" + area.id;

  useUnsavedChangesGuard(dirty, pending, {
    guardOtherFormSubmissions: true,
    ignoreFormSelector: "." + formClass,
    message: "You have unsaved learning-area corrections. Leave this page and discard them?"
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !dirty) return;
    setError("");
    setSaved(false);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await updateAssessmentLearningArea(formData);
        if (result.ok) {
          setSavedName(name);
          setSavedMaxMark(maxMark);
          setSavedRequired(required);
          setSaved(true);
          router.refresh();
          return;
        }
        setError(errors[result.code] ?? errors.save_failed);
      } catch {
        setError(errors.save_failed);
      }
    });
  }

  return (
    <details className="assessment-learning-area-edit">
      <summary className="text-button">Edit {area.name}</summary>
      <form className={"inline-admin-form " + formClass} onSubmit={submit} aria-busy={pending}>
        <input type="hidden" name="councilId" value={councilId} />
        <input type="hidden" name="assessmentId" value={assessmentId} />
        <input type="hidden" name="gradeId" value={gradeId} />
        <input type="hidden" name="learningAreaId" value={area.id} />
        <p className="field-hint">Code: {area.code}. Changes are allowed only before a rubric or result depends on this learning area.</p>
        <label htmlFor={"edit-area-name-" + area.id}>Learning area name</label>
        <input id={"edit-area-name-" + area.id} name="name" required minLength={2} maxLength={100} value={name} onChange={(event) => { setName(event.currentTarget.value); setError(""); setSaved(false); }} disabled={pending} />
        <label htmlFor={"edit-area-max-" + area.id}>Maximum mark</label>
        <input id={"edit-area-max-" + area.id} name="maxMark" type="number" min="0.001" max="99999.999" step="0.001" value={maxMark} onChange={(event) => { setMaxMark(event.currentTarget.value); setError(""); setSaved(false); }} required disabled={pending} />
        <label htmlFor={"edit-area-required-" + area.id}>Completeness requirement</label>
        <label><input id={"edit-area-required-" + area.id} name="required" type="checkbox" checked={required} onChange={(event) => { setRequired(event.currentTarget.checked); setError(""); setSaved(false); }} disabled={pending} /> Required for assessment completeness</label>
        {error ? <p className="form-alert" role="alert">{error}</p> : null}
        {saved ? <p className="form-notice" role="status">Learning area updated.</p> : null}
        <button className="secondary-button" type="submit" disabled={pending || !dirty}>{pending ? "Saving correction…" : "Save correction"}</button>
      </form>
    </details>
  );
}
