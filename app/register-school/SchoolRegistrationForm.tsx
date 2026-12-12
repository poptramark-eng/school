"use client";

import { useEffect, useState, type FormEvent } from "react";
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
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!dirty || pending) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, pending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    try {
      const response = await fetch("/api/school-registration", { method: "POST", body: formData });
      const result = await response.json() as RegistrationResponse;
      if (response.ok && result.kind === "success") {
        setDirty(false);
        router.push("/register-school?submitted=1&verification=" + (result.verificationRequired ? "required" : "not-required"));
        return;
      }
      setError(errors[result.code ?? "registration_failed"] ?? errors.registration_failed);
      (form.elements.namedItem("password") as HTMLInputElement).value = "";
    } catch {
      setError(errors.registration_failed);
      (form.elements.namedItem("password") as HTMLInputElement).value = "";
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      <form className="auth-form" onSubmit={submit} onInput={() => setDirty(true)} aria-busy={pending}>
        <label htmlFor="schoolName">Official school name</label>
        <input id="schoolName" name="schoolName" required minLength={3} maxLength={180} autoComplete="organization" disabled={pending} onChange={() => setDirty(true)} />
        <label htmlFor="schoolType">School type</label>
        <select id="schoolType" name="schoolType" required disabled={pending} onChange={() => setDirty(true)}>
          <option value="" disabled>Select school type</option>
          <option value="PUBLIC">Public</option>
          <option value="PRIVATE">Private</option>
        </select>
        <label htmlFor="officialCode">Official school code <span className="muted-line">(optional)</span></label>
        <input id="officialCode" name="officialCode" maxLength={40} autoComplete="off" disabled={pending} onChange={() => setDirty(true)} />
        <label htmlFor="displayName">Your full name</label>
        <input id="displayName" name="displayName" required minLength={2} maxLength={120} autoComplete="name" disabled={pending} onChange={() => setDirty(true)} />
        <label htmlFor="email">Email address</label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="email" disabled={pending} onChange={() => setDirty(true)} />
        <label htmlFor="password">Create password</label>
        <input id="password" name="password" type="password" required minLength={10} maxLength={1024} autoComplete="new-password" disabled={pending} onChange={() => setDirty(true)} />
        <p className="field-hint">Your password is cleared after a rejected submission and is never included in the error response.</p>
        <button className="primary-button" type="submit" disabled={pending}>{pending ? "Submitting registration…" : "Submit school registration"}</button>
      </form>
    </>
  );
}
