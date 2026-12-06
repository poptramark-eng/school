"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { requestPasswordRecovery } from "@/app/actions/auth";

export function PasswordRecoveryForm() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("sending");
    try {
      const result = await requestPasswordRecovery(email);
      setStatus(result.ok ? "sent" : "error");
    } catch {
      setStatus("error");
    }
  }

  return (
    <section className="auth-panel" aria-labelledby="recovery-title">
      <p className="eyebrow">ACCOUNT RECOVERY</p>
      <h1 id="recovery-title">Reset your password</h1>
      <p className="auth-intro">
        Enter the email address associated with your account. If an account exists, we will send a recovery link.
      </p>
      {status === "sent" ? (
        <p className="form-notice" role="status">
          If an account exists for that address, a password recovery email has been requested. Check your inbox and spam folder.
        </p>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {status === "error" ? (
            <p className="form-alert" role="alert">
              We could not submit your recovery request. Please check your connection and try again.
            </p>
          ) : null}
          <button className="primary-button" type="submit" disabled={status === "sending"}>
            {status === "sending" ? "Sending…" : "Send recovery link"}
          </button>
        </form>
      )}
      <p className="auth-footnote"><Link href="/login">Return to sign in</Link></p>
    </section>
  );
}
