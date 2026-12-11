"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

const errors: Record<string, string> = {
  invalid_input: "Check the school and administrator details. Passwords must contain at least 10 characters.",
  setup_unavailable: "School registration is temporarily unavailable. Please try again later or contact the platform team.",
  school_code_exists: "A school with that official code is already registered. Check the code before submitting again.",
  registration_failed: "We could not complete registration. Your school and administrator details are preserved; check the details or try again.",
  forbidden: "The registration request could not be verified. Reload the page and try again."
};

type RegistrationResponse = {
  kind: "success" | "error";
  code?: string;
  verificationRequired?: boolean;
};

export function SchoolRegistrationForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [schoolName, setSchoolName] = useState("");
  const [schoolType, setSchoolType] = useState("");
  const [officialCode, setOfficialCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/school-registration", { method: "POST", body: formData });
      const result = await response.json() as RegistrationResponse;
      if (response.ok && result.kind === "success") {
        setPassword("");
        router.push("/register-school?submitted=1&verification=" + (result.verificationRequired ? "required" : "not-required"));
        return;
      }
      setError(errors[result.code ?? "registration_failed"] ?? errors.registration_failed);
      setPassword("");
    } catch {
      setError(errors.registration_failed);
      setPassword("");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      <form className="auth-form" onSubmit={submit} aria-busy={pending}>
        <label htmlFor="schoolName">Official school name</label>
        <input id="schoolName" name="schoolName" value={schoolName} onChange={event => setSchoolName(event.currentTarget.value)} required minLength={3} maxLength={180} autoComplete="organization" disabled={pending} />
        <label htmlFor="schoolType">School type</label>
        <select id="schoolType" name="schoolType" value={schoolType} onChange={event => setSchoolType(event.currentTarget.value)} required disabled={pending}>
          <option value="" disabled>Select school type</option>
          <option value="PUBLIC">Public</option>
          <option value="PRIVATE">Private</option>
        </select>
        <label htmlFor="officialCode">Official school code <span className="muted-line">(optional)</span></label>
        <input id="officialCode" name="officialCode" value={officialCode} onChange={event => setOfficialCode(event.currentTarget.value)} maxLength={40} autoComplete="off" disabled={pending} />
        <label htmlFor="displayName">Your full name</label>
        <input id="displayName" name="displayName" value={displayName} onChange={event => setDisplayName(event.currentTarget.value)} required minLength={2} maxLength={120} autoComplete="name" disabled={pending} />
        <label htmlFor="email">Email address</label>
        <input id="email" name="email" type="email" value={email} onChange={event => setEmail(event.currentTarget.value)} required maxLength={254} autoComplete="email" disabled={pending} />
        <label htmlFor="password">Create password</label>
        <input id="password" name="password" type="password" value={password} onChange={event => setPassword(event.currentTarget.value)} required minLength={10} maxLength={1024} autoComplete="new-password" disabled={pending} />
        <p className="field-hint">Your password is cleared after a rejected submission and is never included in the error response.</p>
        <button className="primary-button" type="submit" disabled={pending}>{pending ? "Submitting registration…" : "Submit school registration"}</button>
      </form>
    </>
  );
}
