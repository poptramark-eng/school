"use client";

import { useFormStatus } from "react-dom";
import type { FormEvent } from "react";
import { reopenAssessmentConfiguration } from "@/app/actions/assessment-configuration";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button className="secondary-button" type="submit" disabled={pending}>
      {pending ? "Reopening configuration…" : "Reopen configuration"}
    </button>
  );
}

export function ReopenAssessmentConfigurationForm({
  councilId,
  assessmentId
}: {
  councilId: string;
  assessmentId: string;
}) {
  function confirmReopen(event: FormEvent<HTMLFormElement>) {
    const accepted = window.confirm(
      "Reopen this assessment's configuration? Accepted schools will be returned to INVITED and must accept the revised configuration again. No email will be sent. This is only available before submissions or pending imports exist."
    );
    if (!accepted) event.preventDefault();
  }

  return (
    <form action={reopenAssessmentConfiguration} onSubmit={confirmReopen}>
      <input type="hidden" name="councilId" value={councilId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <SubmitButton />
    </form>
  );
}
