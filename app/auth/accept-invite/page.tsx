import type { Metadata } from "next";
import Link from "next/link";
import { acceptInvitationToken } from "@/app/actions/auth";

export const metadata: Metadata = { title: "Accept invitation" };

type InvitationSearchParams = {
  token_hash?: string;
  type?: string;
  next?: string;
  error?: string;
};

function safeNextPath(value: string | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes(String.fromCharCode(92))) {
    return "/reset-password";
  }
  return value;
}

export default async function AcceptInvitationPage({
  searchParams
}: {
  searchParams: Promise<InvitationSearchParams>;
}) {
  const query = await searchParams;
  const tokenHash = query.token_hash?.trim() ?? "";
  const validToken = (query.type === "invite" || query.type === "recovery") &&
    tokenHash.length >= 16 &&
    tokenHash.length <= 512 &&
    /^[A-Za-z0-9_-]+$/.test(tokenHash);
  const next = safeNextPath(query.next);
  const isRecovery = query.type === "recovery";
  const heading = isRecovery ? "Continue account setup" : "Accept your invitation";
  const message = query.error === "verification_unavailable"
    ? "We couldn't reach the secure verification service. Your account setup link is still available. Try again."
    : query.error === "invalid_invitation"
      ? "This account setup link is invalid, expired or has already been used. Ask the administrator who invited you to send a fresh link."
      : isRecovery
        ? "Your invitation was already verified, but account setup was not completed. Continue securely to set your password and activate your access."
        : "You have been invited to join an organisation on Softflix. Accept the invitation to verify your email and continue setting up your account.";

  return (
    <main className="auth-shell">
      <section className="auth-panel" aria-labelledby="invite-title">
        <p className="eyebrow">SECURE ACCOUNT SETUP</p>
        <h1 id="invite-title">{heading}</h1>
        <p className={query.error === "invalid_invitation" || !validToken ? "form-alert" : "auth-intro"} role={query.error === "invalid_invitation" || !validToken ? "alert" : "status"}>
          {query.error === "invalid_invitation" || query.error === "verification_unavailable" ? message : validToken ? message : "This invitation link is missing its verification details or has expired. Ask the administrator who invited you to send a new invitation."}
        </p>
        {validToken ? (
          <form className="auth-form" action={acceptInvitationToken}>
            <input type="hidden" name="tokenHash" value={tokenHash} />
            <input type="hidden" name="next" value={next} />
            <input type="hidden" name="type" value={query.type} />
            <button className="primary-button" type="submit">{isRecovery ? "Continue account setup" : "Accept invitation"}</button>
          </form>
        ) : null}
        <p className="auth-footnote"><Link href="/login">Return to sign in</Link></p>
      </section>
    </main>
  );
}
