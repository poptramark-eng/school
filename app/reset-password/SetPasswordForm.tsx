"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { completeAccountSetup } from "@/app/actions/auth";

type PasswordStatus =
  | "checking"
  | "ready"
  | "saving"
  | "done"
  | "invalid"
  | "password_mismatch"
  | "save_failed"
  | "activation_failed";

function activationFailureMessage(reason?: string): string {
  switch (reason) {
    case "email_not_verified":
      return "Your email address has not been verified. Open the invitation email and complete the verification step before continuing.";
    case "expired":
      return "Your invitation has expired. Ask the school administrator who invited you to send a new invitation.";
    case "membership_unavailable":
    case "invalid_invitation":
      return "Your password was saved, but the invitation could not be linked to this school. Contact Softflix support so the school access can be reviewed.";
    case "organisation_unavailable":
      return "Your password was saved, but this school is currently unavailable. Contact Softflix support for help.";
    default:
      return "Your password was saved, but your school access could not be activated. Contact Softflix support and ask them to review the invitation.";
  }
}

export function SetPasswordForm() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [status, setStatus] = useState<PasswordStatus>("checking");
  const [activationMessage, setActivationMessage] = useState("");

  useEffect(() => {
    let active = true;
    const supabase = createSupabaseBrowserClient();

    void supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      if (error || !data.user) {
        setStatus("invalid");
        return;
      }
      setReady(true);
      setStatus("ready");
    }).catch(() => {
      if (active) setStatus("invalid");
    });

    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (password.length < 12 || password.length > 1024 || password !== confirmation) {
      setStatus("password_mismatch");
      return;
    }

    setStatus("saving");
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.updateUser({ password });

    if (error) {
      setStatus("save_failed");
      return;
    }

    const completion = await completeAccountSetup();
    if (!completion.ok) {
      setActivationMessage(activationFailureMessage(completion.reason));
      setStatus("activation_failed");
      return;
    }

    setStatus("done");
    window.setTimeout(() => router.replace("/workspace"), 1200);
  }

  const showForm = ready && (
    status === "ready" ||
    status === "password_mismatch" ||
    status === "save_failed" ||
    status === "saving"
  );

  return (
    <section className="auth-panel" aria-labelledby="password-title">
      <p className="eyebrow">ACCOUNT SECURITY</p>
      <h1 id="password-title">Set your password</h1>

      {status === "checking" ? <p className="auth-intro" role="status">Checking your secure invitation…</p> : null}

      {status === "invalid" ? (
        <div>
          <p className="form-alert" role="alert">This invitation link is invalid, has expired or has already been used. Ask the school administrator who invited you to send a new invitation.</p>
          <p className="auth-footnote"><Link href="/login">Return to sign in</Link></p>
        </div>
      ) : null}

      {showForm ? (
        <>
          <p className="auth-intro">Choose a strong password with at least 12 characters.</p>
          <form className="auth-form" onSubmit={submit}>
            <label htmlFor="password">New password</label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={1024}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <label htmlFor="confirmation">Confirm new password</label>
            <input
              id="confirmation"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={1024}
              required
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
            {status === "password_mismatch" ? (
              <p className="form-alert" role="alert">Your passwords must match and contain at least 12 characters.</p>
            ) : null}
            {status === "save_failed" ? (
              <p className="form-alert" role="alert">We couldn&apos;t update your password. Check your connection and try again. If the problem continues, request a new invitation.</p>
            ) : null}
            <button className="primary-button" type="submit" disabled={status === "saving"}>
              {status === "saving" ? "Saving…" : "Save password"}
            </button>
          </form>
        </>
      ) : null}

      {status === "activation_failed" ? (
        <>
          <p className="form-alert" role="alert">{activationMessage}</p>
          <p className="auth-footnote"><Link href="/login">Return to sign in</Link></p>
        </>
      ) : null}

      {status === "done" ? (
        <p className="form-notice" role="status">Your password has been saved and your school access is active. Taking you to your workspace…</p>
      ) : null}

      <p className="auth-footnote"><Link href="/login">Return to sign in</Link></p>
    </section>
  );
}
