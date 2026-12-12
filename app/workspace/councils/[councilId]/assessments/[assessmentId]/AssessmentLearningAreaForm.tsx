"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { addAssessmentLearningArea } from "@/app/actions/assessment-configuration";

type Props = { councilId: string; assessmentId: string; gradeId: string };

const messages: Record<string, string> = {
  invalid_area: "Enter a valid learning area name. Names must contain between 2 and 100 characters.",
  invalid_scoring: "Enter a maximum mark greater than zero with no more than three decimal places.",
  forbidden: "Your council membership does not permit this action.",
  not_found: "The assessment or council could not be found.",
  locked: "This assessment is no longer a draft. Its configuration is locked.",
  invalid_grade: "The selected grade does not belong to this assessment.",
  duplicate_area: "That learning area already exists for this grade.",
  save_failed: "The learning area could not be saved. No success was recorded; your entries are preserved.",
  invalid_input: "The assessment details are invalid. Refresh the page and try again.",
  unauthenticated: "Your sign-in has expired. Sign in again to continue."
};

export function AssessmentLearningAreaForm(props: Props) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [maxMark, setMaxMark] = useState("100");
  const [required, setRequired] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = !saved && (name.length > 0 || maxMark !== "100" || !required);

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
    setSaved(false);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await addAssessmentLearningArea(formData);
        if (!result.ok) {
          if (result.code === "unauthenticated") {
            router.push("/login");
            return;
          }
          setError(messages[result.code] ?? messages.save_failed);
          return;
        }
        setName("");
        setMaxMark("100");
        setRequired(true);
        setSaved(true);
        router.refresh();
      } catch {
        setError(messages.save_failed);
      }
    });
  }

  return (
    <form className="inline-admin-form" onSubmit={submit} aria-busy={pending}>
      <input type="hidden" name="councilId" value={props.councilId} />
      <input type="hidden" name="assessmentId" value={props.assessmentId} />
      <input type="hidden" name="gradeId" value={props.gradeId} />
      <label htmlFor={`area-${props.gradeId}`}>Add learning area</label>
      <input id={`area-${props.gradeId}`} name="name" value={name} onChange={(event) => { setName(event.target.value); setSaved(false); setError(""); }} required minLength={2} maxLength={100} placeholder="Enter approved learning area name" disabled={pending} />
      <label htmlFor={`area-max-${props.gradeId}`}>Maximum mark</label>
      <input id={`area-max-${props.gradeId}`} name="maxMark" type="number" min="0.001" max="99999.999" step="0.001" value={maxMark} onChange={(event) => { setMaxMark(event.target.value); setSaved(false); setError(""); }} required disabled={pending} />
      <label htmlFor={`area-required-${props.gradeId}`}>Completeness requirement</label>
      <label><input id={`area-required-${props.gradeId}`} name="required" type="checkbox" checked={required} onChange={(event) => { setRequired(event.target.checked); setSaved(false); setError(""); }} disabled={pending} /> Required for assessment completeness</label>
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      {saved ? <p className="form-notice" role="status">Learning area saved and audited.</p> : null}
      <button className="secondary-button" type="submit" disabled={pending}>{pending ? "Adding learning area…" : "Add area"}</button>
    </form>
  );
}
