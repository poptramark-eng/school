"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const VERIFICATION_TIMEOUT_MS = 12_000;

type InvitationPayload = {
  code: string | null;
  tokenHash: string | null;
  tokenType: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  fragmentType: string | null;
  next: string;
};

type VerificationState = "loading" | "ready" | "verifying" | "error";

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes(String.fromCharCode(92))) {
    return "/reset-password";
  }
  return value;
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error("AUTH_TIMEOUT")),
      VERIFICATION_TIMEOUT_MS
    );
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function isRetryableVerificationError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { message?: unknown; name?: unknown };
  const message = typeof value.message === "string" ? value.message : "";
  return value.name === "AuthRetryableFetchError" ||
    message === "AUTH_TIMEOUT" ||
    /failed to fetch|network|connection|timeout/i.test(message);
}

export function AcceptInviteClient() {
  const router = useRouter();
  const [payload, setPayload] = useState<InvitationPayload | null>(null);
  const [state, setState] = useState<VerificationState>("loading");
  const [message, setMessage] = useState("Preparing your invitation…");
  const [canRetry, setCanRetry] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const authError = params.get("error_description") || params.get("error");

    if (authError) {
      setState("error");
      setMessage("This invitation link could not be verified. It may have expired or already been used. Ask the school administrator who invited you to send a new invitation.");
      return;
    }

    const invitation: InvitationPayload = {
      code: params.get("code"),
      tokenHash: params.get("token_hash"),
      tokenType: params.get("type"),
      accessToken: fragment.get("access_token"),
      refreshToken: fragment.get("refresh_token"),
      fragmentType: fragment.get("type"),
      next: safeNextPath(params.get("next"))
    };

    const hasCode = Boolean(invitation.code);
    const hasInviteToken = Boolean(invitation.tokenHash && invitation.tokenType === "invite");
    const hasSessionTokens = Boolean(
      invitation.accessToken &&
      invitation.refreshToken &&
      (!invitation.fragmentType || invitation.fragmentType === "invite")
    );

    if (!hasCode && !hasInviteToken && !hasSessionTokens) {
      setState("error");
      setMessage("This invitation link is missing its verification details or has expired. Ask the school administrator who invited you to send a new invitation.");
      return;
    }

      setPayload(invitation);
      setState("ready");
      setMessage("You have been invited to join a school workspace. Continue to verify your invitation and set your password.");
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  async function verifyInvitation() {
    if (!payload) return;
    setState("verifying");
    setCanRetry(false);
    setMessage("Verifying your invitation securely…");

    try {
      const supabase = createSupabaseBrowserClient();
      let sessionEstablished = false;

      if (payload.code) {
        const result = await withTimeout(supabase.auth.exchangeCodeForSession(payload.code));
        if (result.error) throw result.error;
        sessionEstablished = Boolean(result.data.session?.user);
      } else if (payload.tokenHash && payload.tokenType === "invite") {
        const result = await withTimeout(
          supabase.auth.verifyOtp({ token_hash: payload.tokenHash, type: "invite" })
        );
        if (result.error) throw result.error;
        sessionEstablished = Boolean(result.data.session?.user);
      } else if (payload.accessToken && payload.refreshToken) {
        const result = await withTimeout(
          supabase.auth.setSession({
            access_token: payload.accessToken,
            refresh_token: payload.refreshToken
          })
        );
        if (result.error) throw result.error;
        sessionEstablished = Boolean(result.data.session?.user);
      }

      if (!sessionEstablished) {
        throw new Error("SESSION_NOT_ESTABLISHED");
      }

      // Remove one-time credentials only after Supabase confirms the session.
      const cleanUrl = new URL(window.location.href);
      cleanUrl.search = "";
      cleanUrl.searchParams.set("next", payload.next);
      cleanUrl.hash = "";
      window.history.replaceState(null, "", cleanUrl.pathname + cleanUrl.search);

      router.replace(payload.next);
      router.refresh();
    } catch (error) {
      const retryable = isRetryableVerificationError(error);
      setState("error");
      setCanRetry(retryable);
      setMessage(retryable
        ? "We couldn't reach the secure verification service. Check your connection and try again. Your invitation link has been kept for another attempt."
        : "We couldn't verify this invitation. It may have expired or already been used. Ask the school administrator who invited you to send a new invitation.");
    }
  }

  return (
    <div>
      {state === "loading" ? <p className="auth-intro" role="status">{message}</p> : null}
      {state === "ready" ? (
        <>
          <p className="auth-intro">{message}</p>
          <button className="primary-button" type="button" onClick={verifyInvitation}>
            Accept invitation
          </button>
        </>
      ) : null}
      {state === "verifying" ? <p className="auth-intro" role="status">{message}</p> : null}
      {state === "error" ? (
        <>
          <p className="form-alert" role="alert">{message}</p>
          {canRetry ? (
            <button className="primary-button" type="button" onClick={verifyInvitation}>
              Try again
            </button>
          ) : (
            <p className="auth-footnote"><Link href="/login">Return to sign in</Link></p>
          )}
        </>
      ) : null}
    </div>
  );
}
