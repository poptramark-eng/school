"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { inviteSchoolTeacher } from "@/app/actions/school-staff";

const errors: Record<string, string> = {
  invalid_input: "Enter a valid teacher name and email address.",
  forbidden: "Your account does not have permission to manage staff at this school.",
  school_unavailable: "This school is no longer active.",
  setup_unavailable: "Teacher access is not fully configured. Contact Softflix support.",
  invite_failed: "We could not create the teacher invitation. No school access was granted. Check the email and try again.",
  email_rate_limited: "The email service has reached its sending limit. Wait before trying again.",
  profile_inactive: "This application profile is inactive and cannot be added to the school.",
  ambiguous_profile: "More than one application profile uses that email address. Ask the platform team to resolve the duplicate identities.",
  membership_inactive: "This person already has a non-active membership at this school. Ask the platform team to review it.",
  ambiguous_membership: "Multiple school memberships exist for this person. Ask the platform team to resolve the duplicate records.",
  already_staff: "This person already has the Teacher role at this school.",
  profile_unavailable: "The application profile could not be prepared."
};

export function SchoolTeacherInvitationForm({ schoolId }: { schoolId: string }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const dirty = displayName.trim().length > 0 || email.trim().length > 0;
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
        const result = await inviteSchoolTeacher(formData);
        if (result.ok) {
          setDisplayName("");
          setEmail("");
          router.push("/workspace/schools/" + schoolId + "/staff?result=" + result.result);
          return;
        }
        setError(errors[result.code] ?? "The teacher could not be added (" + result.code.replaceAll("_", " ") + "). Your entries are preserved.");
      } catch {
        setError("The teacher invitation could not be completed. Your entries are preserved; try again.");
      }
    });
  }

  return (
    <>
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      <form className="workspace-form" onSubmit={submit} aria-busy={pending}>
        <input type="hidden" name="schoolId" value={schoolId} />
        <label htmlFor="teacherName">Teacher full name</label>
        <input id="teacherName" name="displayName" value={displayName} onChange={event => setDisplayName(event.currentTarget.value)} required minLength={2} maxLength={120} autoComplete="name" disabled={pending} />
        <label htmlFor="teacherEmail">Teacher email address</label>
        <input id="teacherEmail" name="email" type="email" value={email} onChange={event => setEmail(event.currentTarget.value)} required maxLength={254} autoComplete="email" disabled={pending} />
        <p className="field-hint">If the email already belongs to an application account, the existing account is linked to this school. Otherwise, the system requests an invitation email. The teacher must accept it and set a password before school access becomes active.</p>
        <button className="primary-button" type="submit" disabled={pending}>{pending ? "Adding teacher…" : "Add teacher"}</button>
      </form>
    </>
  );
}
