import Link from "next/link";
import { saveAccountPassword } from "@/app/actions/auth";

type Props = {
  isAuthenticated: boolean;
  error?: string;
  invitationId?: string;
};

function errorMessage(error?: string): string | null {
  switch (error) {
    case "password_mismatch":
      return "Your passwords must match and contain at least 12 characters.";
    case "password_update_failed":
      return "We couldn't save your password. Check your connection and try again.";
    case "invalid_session":
      return "This secure link is invalid, expired or has already been used. Request a fresh account setup or password reset email.";
    case "invitation_expired":
      return "Your account setup invitation has expired. Ask the administrator who invited you to send a fresh link.";
    case "membership_unavailable":
      return "Your password was saved, but your organisation membership could not be activated. Contact your platform administrator so the access can be reviewed.";
    case "organisation_unavailable":
      return "Your password was saved, but this organisation is currently unavailable. Contact your platform administrator for help.";
    case "activation_failed":
      return "Your password was saved, but your access could not be activated. Contact your platform administrator for help.";
    case "invitation_required":
      return "Your password was saved, but we could not determine which organisation invitation this link belongs to. No membership was activated. Ask the administrator of the organisation you intend to join to send a fresh invitation link.";
    default:
      return null;
  }
}

export function SetPasswordForm({ isAuthenticated, error, invitationId }: Props) {
  const message = errorMessage(error);

  return (
    <section className="auth-panel" aria-labelledby="password-title">
      <p className="eyebrow">ACCOUNT SECURITY</p>
      <h1 id="password-title">Set your password</h1>

      {!isAuthenticated ? (
        <div>
          <p className="form-alert" role="alert">
            {message ?? "This secure account setup link is no longer available. Request a fresh invitation or password reset email."}
          </p>
          <p className="auth-footnote"><Link href="/login">Return to sign in</Link></p>
        </div>
      ) : (
        <>
          {message ? <p className="form-alert" role="alert">{message}</p> : null}
          <p className="auth-intro">Choose a strong password with at least 12 characters.</p>
          <form className="auth-form" action={saveAccountPassword}>
            {invitationId ? <input type="hidden" name="invitationId" value={invitationId} /> : null}
            <label htmlFor="password">New password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={1024}
              required
            />
            <label htmlFor="confirmation">Confirm new password</label>
            <input
              id="confirmation"
              name="confirmation"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={1024}
              required
            />
            <button className="primary-button" type="submit">Save password</button>
          </form>
        </>
      )}

      <p className="auth-footnote"><Link href="/login">Return to sign in</Link></p>
    </section>
  );
}
