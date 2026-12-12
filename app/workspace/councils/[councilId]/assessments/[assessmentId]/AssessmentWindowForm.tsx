"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { saveAssessmentWindow } from "@/app/actions/assessment-configuration";

const errors: Record<string, string> = {
  forbidden: "Your council membership does not permit this action.",
  not_found: "The assessment or council could not be found.",
  locked: "This assessment is no longer a draft. Its configuration is locked.",
  invalid_window: "Enter valid opening and closing date-times in the council timezone. Closing must be later than opening.",
  save_failed: "The change could not be saved. No success was recorded; your date-times are preserved."
};

export function AssessmentWindowForm({
  councilId,
  assessmentId,
  initialStartsAt,
  initialClosesAt,
  timeZone
}: {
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
  const [savedStartsAt, setSavedStartsAt] = useState(initialStartsAt);
  const [savedClosesAt, setSavedClosesAt] = useState(initialClosesAt);
  const [pending, startTransition] = useTransition();
  const dirty = startsAt !== savedStartsAt || closesAt !== savedClosesAt;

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
        const result = await saveAssessmentWindow(formData);
        if (result.ok) {
          setSavedStartsAt(startsAt);
          setSavedClosesAt(closesAt);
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
    <form className="admin-form" onSubmit={submit} aria-busy={pending}>
      <input type="hidden" name="councilId" value={councilId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <label htmlFor="startsAt">Opens at ({timeZone})</label>
      <input id="startsAt" name="startsAt" type="datetime-local" required value={startsAt} onChange={(event) => { setStartsAt(event.target.value); setSaved(false); }} disabled={pending} />
      <label htmlFor="closesAt">Closes at ({timeZone})</label>
      <input id="closesAt" name="closesAt" type="datetime-local" required value={closesAt} onChange={(event) => { setClosesAt(event.target.value); setSaved(false); }} disabled={pending} />
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      {saved ? <p className="form-notice" role="status">Assessment window saved.</p> : null}
      <button className="primary-button" type="submit" disabled={pending || !dirty}>{pending ? "Saving assessment window…" : "Save assessment window"}</button>
    </form>
  );
}
