"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { withdrawAssessmentSchoolParticipation } from "@/app/actions/assessment-configuration";

const messages: Record<string, string> = {
  forbidden: "Your council membership does not permit this action.",
  not_found: "The assessment or school participation could not be found.",
  invalid_selection: "The selected school is no longer valid. Refresh and try again.",
  invalid_reason: "Enter a reason between 10 and 500 characters.",
  not_editable: "Whole-school withdrawal is available only before the assessment opens.",
  participation_not_active: "This school is no longer an active participant.",
  scope_in_use: "This school has candidates, a submission or import history. Its participation cannot be withdrawn through this pre-opening workflow.",
  last_school: "At least one other active participating school must remain.",
  grade_without_school: "Another active participating school must cover every assessment grade before this school can withdraw.",
  conflict: "The participation changed while you were saving. Refresh and review its current state.",
  save_failed: "The withdrawal could not be saved. Your reason has been preserved; try again."
};

export function AssessmentSchoolWithdrawalForm({
  councilId, assessmentId, councilSchoolId, schoolName, status, gradeCount
}: {
  councilId: string;
  assessmentId: string;
  councilSchoolId: string;
  schoolName: string;
  status: string;
  gradeCount: number;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (reason.trim().length < 10 || reason.trim().length > 500) {
      setError("invalid_reason");
      return;
    }
    const confirmed = window.confirm(
      `Withdraw ${schoolName} from this assessment? This is irreversible for this assessment. Existing historical records will be retained, and no email will be sent.`
    );
    if (!confirmed) return;
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await withdrawAssessmentSchoolParticipation(data);
      if (result.ok) {
        setError("");
        setReason("");
        router.refresh();
      } else {
        setError(result.code);
      }
    });
  }

  return (
    <form className="inline-admin-form" onSubmit={submit}>
      <input type="hidden" name="councilId" value={councilId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <input type="hidden" name="councilSchoolId" value={councilSchoolId} />
      <div>
        <strong>{schoolName}</strong>
        <span className="status-text"> · {status.toLowerCase()} · {gradeCount} eligible grades</span>
      </div>
      <label htmlFor={`withdraw-reason-${councilSchoolId}`}>Reason for withdrawal</label>
      <input
        id={`withdraw-reason-${councilSchoolId}`}
        name="reason"
        value={reason}
        onChange={(event) => { setReason(event.target.value); setError(""); }}
        required
        minLength={10}
        maxLength={500}
        placeholder="Explain why the school must leave this assessment"
        disabled={pending}
      />
      {error ? <p className="form-alert" role="alert">{messages[error] ?? messages.save_failed}</p> : null}
      <button className="secondary-button" type="submit" disabled={pending}>
        {pending ? "Withdrawing…" : "Withdraw school"}
      </button>
    </form>
  );
}
