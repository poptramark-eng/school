"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { saveAssessmentWindow } from "@/app/actions/assessment-configuration";

const errors: Record<string, string> = {
  invalid_window: "Enter valid opening and closing date-times in the council timezone. Closing must be later than opening.",
  forbidden: "Your council membership does not permit changing the assessment window.",
  not_found: "The assessment or council is no longer available.",
  locked: "This assessment is no longer a draft. Its configuration is locked.",
  save_failed: "The assessment window could not be saved. Your entered dates are preserved; try again."
};

export function AssessmentWindowForm({ councilId, assessmentId, initialStartsAt, initialClosesAt, timeZone }: {
  councilId: string;
  assessmentId: string;
  initialStartsAt: string;
  initialClosesAt: string;
  timeZone: string;
}) {
  const router = useRouter();
  const [startsAt, setStartsAt] = useState(initialStartsAt);
  const [closesAt, setClosesAt] = useState(initialClosesAt);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = !saved && (startsAt !== initialStartsAt || closesAt !== initialClosesAt);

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
        const result = await saveAssessmentWindow(formData);
        if (result.ok) {
          setSaved(true);
          router.push("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "?saved=window");
          router.refresh();
          return;
        }
        setError(errors[result.code] ?? "The assessment window could not be saved. Your dates are preserved.");
      } catch {
        setError(errors.save_failed);
      }
    });
  }

  return (
    <form className="admin-form" onSubmit={submit} aria-busy={pending}>
      <input type="hidden" name="councilId" value={councilId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <label htmlFor="startsAt">Opens at ({timeZone})</label>
      <input id="startsAt" name="startsAt" type="datetime-local" required value={startsAt} onChange={event => setStartsAt(event.currentTarget.value)} disabled={pending} />
      <label htmlFor="closesAt">Closes at ({timeZone})</label>
      <input id="closesAt" name="closesAt" type="datetime-local" required value={closesAt} onChange={event => setClosesAt(event.currentTarget.value)} disabled={pending} />
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      <button className="primary-button" type="submit" disabled={pending}>{pending ? "Saving assessment window…" : "Save assessment window"}</button>
    </form>
  );
}
