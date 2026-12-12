"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { addAssessmentLearningArea } from "@/app/actions/assessment-configuration";

const errors: Record<string, string> = {
  invalid_area: "Enter an approved learning-area name containing 2–100 characters.",
  invalid_scoring: "Enter a maximum mark greater than zero with no more than three decimal places.",
  invalid_grade: "The selected grade is no longer part of this assessment. Refresh and try again.",
  duplicate_area: "That learning area already exists for this grade.",
  forbidden: "Your council membership does not permit learning-area configuration.",
  not_found: "The assessment or council is no longer available.",
  locked: "This assessment is no longer a draft. Its configuration is locked.",
  save_failed: "The learning area could not be saved. Your entries are preserved; try again."
};

export function AddAssessmentLearningAreaForm({ councilId, assessmentId, gradeId, gradeLabel }: {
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
  const dirty = !saved && Boolean(name.trim() || maxMark !== "100" || !required);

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
    setError("");
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await addAssessmentLearningArea(formData);
        if (result.ok) {
          setSaved(true);
          router.push("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "?saved=area");
          router.refresh();
          return;
        }
        setError(errors[result.code] ?? "The learning area could not be saved. Your entries are preserved.");
      } catch {
        setError(errors.save_failed);
      }
    });
  }

  return (
    <form className="inline-admin-form" onSubmit={submit} aria-busy={pending}>
      <input type="hidden" name="councilId" value={councilId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <input type="hidden" name="gradeId" value={gradeId} />
      <label htmlFor={"area-" + gradeId}>Add learning area to {gradeLabel}</label>
      <input id={"area-" + gradeId} name="name" value={name} onChange={event => setName(event.currentTarget.value)} required minLength={2} maxLength={100} placeholder="Enter approved learning area name" disabled={pending} />
      <label htmlFor={"area-max-" + gradeId}>Maximum mark</label>
      <input id={"area-max-" + gradeId} name="maxMark" type="number" min="0.001" max="99999.999" step="0.001" value={maxMark} onChange={event => setMaxMark(event.currentTarget.value)} required disabled={pending} />
      <label htmlFor={"area-required-" + gradeId}>Completeness requirement</label>
      <label><input id={"area-required-" + gradeId} name="required" type="checkbox" checked={required} onChange={event => setRequired(event.currentTarget.checked)} disabled={pending} /> Required for assessment completeness</label>
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      <button className="secondary-button" type="submit" disabled={pending}>{pending ? "Adding learning area…" : "Add area"}</button>
    </form>
  );
}
