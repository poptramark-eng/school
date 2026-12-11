"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { enrolSchoolLearner, type EnrolSchoolLearnerState } from "@/app/actions/school-learners";

const initialState: EnrolSchoolLearnerState = { kind: "idle" };

const errorMessages: Record<string, string> = {
  invalid_input: "Enter a valid learner identifier and full name.",
  forbidden: "Your school membership does not permit learner-register management.",
  school_unavailable: "This school is no longer active.",
  identity_conflict: "That learner identifier is already associated with a different learner name. Verify the identifier and exact name before continuing.",
  enrolment_conflict: "This learner has an overlapping active enrolment at another school. Resolve the transfer before enrolling them here.",
  enrolment_failed: "The learner could not be added. No enrolment was saved; your entries are preserved. Try again or contact support."
};

const successMessages: Record<string, string> = {
  success: "Learner added to the school register.",
  already_enrolled: "This learner is already actively enrolled at this school.",
  gender_recorded: "The learner was already enrolled. Their previously unrecorded gender has now been recorded and audited; existing recorded values cannot be changed here."
};

export function SchoolLearnerRegistrationForm({ schoolId }: { schoolId: string }) {
  const [state, formAction, pending] = useActionState(enrolSchoolLearner, initialState);
  const router = useRouter();

  useEffect(() => {
    if (state.kind === "success") router.refresh();
  }, [state, router]);
  const [learnerIdentifier, setLearnerIdentifier] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [genderCode, setGenderCode] = useState("");

  return (
    <>
      {state.kind === "success" ? (
        <p className="form-notice" role="status">{successMessages[state.result]}</p>
      ) : null}
      {state.kind === "error" ? (
        <p className="form-alert" role="alert">{errorMessages[state.code] ?? "The learner could not be added. Your entries have been preserved."}</p>
      ) : null}
      {state.kind === "success" ? (
        <button
          className="secondary-button"
          type="button"
          onClick={() => {
            setLearnerIdentifier("");
            setDisplayName("");
            setGenderCode("");
          }}
        >
          Clear fields for next learner
        </button>
      ) : null}
      <form className="workspace-form" action={formAction} aria-busy={pending}>
        <input type="hidden" name="schoolId" value={schoolId} />
        <label htmlFor="learnerIdentifier">Learner identifier</label>
        <input
          id="learnerIdentifier"
          name="learnerIdentifier"
          value={learnerIdentifier}
          onChange={(event) => setLearnerIdentifier(event.currentTarget.value)}
          required
          maxLength={64}
          autoComplete="off"
          disabled={pending}
        />
        <p className="field-hint">Whitespace is removed for matching. The original identifier is retained for display.</p>
        <label htmlFor="displayName">Learner full name</label>
        <input
          id="displayName"
          name="displayName"
          value={displayName}
          onChange={(event) => setDisplayName(event.currentTarget.value)}
          required
          minLength={2}
          maxLength={160}
          autoComplete="off"
          disabled={pending}
        />
        <label htmlFor="genderCode">Gender <span className="muted-line">(optional)</span></label>
        <select
          id="genderCode"
          name="genderCode"
          value={genderCode}
          onChange={(event) => setGenderCode(event.currentTarget.value)}
          disabled={pending}
        >
          <option value="">Not recorded</option>
          <option value="FEMALE">Female</option>
          <option value="MALE">Male</option>
          <option value="OTHER">Other</option>
        </select>
        <p className="field-hint">Record only information confirmed by the learner or their authorised representative. Existing recorded values are never overwritten.</p>
        <button className="primary-button" type="submit" disabled={pending}>
          {pending ? "Adding learner…" : "Add to school register"}
        </button>
      </form>
    </>
  );
}
