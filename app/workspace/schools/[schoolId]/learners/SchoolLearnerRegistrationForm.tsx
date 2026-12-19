"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useUnsavedChangesGuard } from "@/lib/client/use-unsaved-changes-guard";

const errorMessages: Record<string, string> = {
  invalid_input: "Enter a valid learner identifier and full name.",
  forbidden: "Your school membership does not permit learner-register management.",
  school_unavailable: "This school is no longer active.",
  identity_conflict: "That learner identifier is already associated with a different learner name. Verify the identifier and exact name before continuing.",
  enrolment_conflict: "This learner has an overlapping active enrolment at another school. Resolve the transfer before enrolling them here.",
  enrolment_failed: "The learner could not be added. No enrolment was saved; your entries are preserved. Try again or contact support.",
  unauthenticated: "Your sign-in has expired. Sign in again to continue."
};

type EnrolmentResponse =
  | { kind: "success"; result: "success" | "already_enrolled" | "gender_recorded" }
  | { kind: "error"; code: string };

export function SchoolLearnerRegistrationForm({ schoolId }: { schoolId: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [learnerIdentifier, setLearnerIdentifier] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [genderCode, setGenderCode] = useState("");
  const previousNormalizedIdentifier = useRef("");

  useEffect(() => {
    const normalizedIdentifier = learnerIdentifier.replace(/\s+/g, "").toUpperCase();
    if (normalizedIdentifier !== previousNormalizedIdentifier.current) {
      setGenderCode("");
      previousNormalizedIdentifier.current = normalizedIdentifier;
    }
  }, [learnerIdentifier]);
  const dirty = Boolean(learnerIdentifier || displayName || genderCode);

  useUnsavedChangesGuard(dirty, pending, {
    guardOtherFormSubmissions: true,
    ignoreFormSelector: ".school-learner-registration-form",
    message: "You have unsaved learner details. Leave this page and discard them?"
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/school-learners", { method: "POST", body: formData });
      const result = await response.json() as EnrolmentResponse;
      if (response.ok && result.kind === "success") {
        setLearnerIdentifier("");
        setDisplayName("");
        setGenderCode("");
        router.push("/workspace/schools/" + schoolId + "/learners?result=" + result.result);
        return;
      }
      if (result.kind === "error" && result.code === "unauthenticated") {
        router.push("/login");
        return;
      }
      setError(errorMessages[result.kind === "error" ? result.code : "enrolment_failed"] ?? errorMessages.enrolment_failed);
    } catch {
      setError(errorMessages.enrolment_failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      <form className="workspace-form school-learner-registration-form" onSubmit={submit} aria-busy={pending}>
        <input type="hidden" name="schoolId" value={schoolId} />
        <div className="form-field">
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
            placeholder="Enter the official learner identifier"
          />
        </div>
        <div className="form-field">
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
            placeholder="Enter the registered name"
          />
        </div>
        <p className="field-hint form-field--wide">Identifiers are matched without whitespace and must belong to the learner’s registered name.</p>
        <details className="form-optional-fields">
          <summary>Optional details · gender</summary>
          <div className="form-field">
            <label htmlFor="genderCode">Gender</label>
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
            <p className="field-hint">Record only a verified value. Existing recorded values are never overwritten.</p>
          </div>
        </details>
        <button className="primary-button form-field--wide" type="submit" disabled={pending}>
          {pending ? "Adding learner…" : "Add learner"}
        </button>
      </form>
    </>
  );
}
