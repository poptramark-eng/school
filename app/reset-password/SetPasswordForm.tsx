import Link from "next/link";
import { saveAccountPassword } from "@/app/actions/auth";

type Props = {
  isAuthenticated: boolean;
  error?: string;
};

function errorMessage(error?: string): string | null {
  switch (error) {
    case "password_mismatch":
      return "Your passwords must match and contain at least 12 characters.";
    case "password_update_failed":
      return "We couldn't save your password. Check your connection and try again.";
    case "invalid_session":
      return "This secure link is invalid, expired or has already been used. Request a fresh account setup or password reset email.";
    case "activation_failed":
      return "Your password was saved, but your organisation access could not be activated. Contact your platform administrator so the membership can be reviewed.";
    default:
      return null;
  }
}

export function SetPasswordForm({ isAuthenticated, error }: Props) {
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
