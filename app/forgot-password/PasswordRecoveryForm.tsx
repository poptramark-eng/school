"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { requestPasswordRecovery } from "@/app/actions/auth";
import { recoverFromStaleServerActionChunk } from "@/lib/client/stale-server-action-recovery.mjs";

type RecoveryStatus =
  | "idle"
  | "sending"
  | "sent"
  | "error"
  | "refresh-required"
  | "refreshing";

export function PasswordRecoveryForm() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<RecoveryStatus>("idle");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("sending");
    try {
      const result = await requestPasswordRecovery(email);
      setStatus(result.ok ? "sent" : "error");
    } catch (error) {
      const recovery = await recoverFromStaleServerActionChunk(error, window);
      if (recovery === "reloading") {
        setStatus("refreshing");
        return;
      }
      if (recovery === "refresh-required") {
        setStatus("refresh-required");
        return;
      }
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
      ) : status === "refreshing" ? (
        <p className="form-notice" role="status">
          This page is out of date. Refreshing it now. After it reloads, submit your recovery request again.
        </p>
      ) : status === "refresh-required" ? (
        <div className="form-alert" role="alert">
          <p>
            The recovery form could not load correctly. Your request was not submitted. Refresh this page before trying again.
          </p>
          <button
            className="primary-button"
            type="button"
            onClick={() => window.location.reload()}
          >
            Refresh page
          </button>
        </div>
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
