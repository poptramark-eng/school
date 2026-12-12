"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { saveAssessmentWindow } from "@/app/actions/assessment-configuration";

type Props = {
  councilId: string;
  assessmentId: string;
  timeZone: string;
  initialStartsAt: string;
  initialClosesAt: string;
};

const messages: Record<string, string> = {
  invalid_window: "Enter valid opening and closing date-times in the council timezone. Closing must be later than opening.",
  forbidden: "Your council membership does not permit this action.",
  not_found: "The assessment or council could not be found.",
  locked: "This assessment is no longer a draft. Its configuration is locked.",
  save_failed: "The assessment window could not be saved. No success was recorded; your entries are preserved.",
  invalid_input: "The assessment details are invalid. Refresh the page and try again.",
  unauthenticated: "Your sign-in has expired. Sign in again to continue."
};

export function AssessmentWindowForm(props: Props) {
  const router = useRouter();
  const [startsAt, setStartsAt] = useState(props.initialStartsAt);
  const [closesAt, setClosesAt] = useState(props.initialClosesAt);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = !saved && (startsAt !== props.initialStartsAt || closesAt !== props.initialClosesAt);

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
        if (!result.ok) {
          if (result.code === "unauthenticated") {
            router.push("/login");
            return;
          }
          setError(messages[result.code] ?? messages.save_failed);
          return;
        }
        setSaved(true);
        router.refresh();
      } catch {
        setError(messages.save_failed);
      }
    });
  }

  return (
    <form className="admin-form" onSubmit={submit} aria-busy={pending}>
      <input type="hidden" name="councilId" value={props.councilId} />
      <input type="hidden" name="assessmentId" value={props.assessmentId} />
      <label htmlFor="startsAt">Opens at ({props.timeZone})</label>
      <input id="startsAt" name="startsAt" type="datetime-local" required value={startsAt} onChange={(event) => { setStartsAt(event.target.value); setSaved(false); setError(""); }} disabled={pending} />
      <label htmlFor="closesAt">Closes at ({props.timeZone})</label>
      <input id="closesAt" name="closesAt" type="datetime-local" required value={closesAt} onChange={(event) => { setClosesAt(event.target.value); setSaved(false); setError(""); }} disabled={pending} />
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      {saved ? <p className="form-notice" role="status">Assessment window saved and audited.</p> : null}
      <button className="primary-button" type="submit" disabled={pending}>{pending ? "Saving assessment window…" : "Save assessment window"}</button>
    </form>
  );
}
