import type { Metadata } from "next";
import Link from "next/link";
import { signIn } from "@/app/actions/auth";

export const metadata: Metadata = { title: "Sign in" };

const messages: Record<string, string> = {
  invalid_input: "Enter a valid email address and password.",
  sign_in_failed: "The email address or password is incorrect. Check your details and try again.",
  missing_auth_code: "The sign-in link was incomplete. Please try signing in again.",
  auth_callback_failed: "We could not complete the sign-in link. Please try again.",
  invitation_link_invalid: "This invitation link is invalid or has expired. Ask an administrator to send a new invitation."
};

export default async function LoginPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; signed_out?: string }>;
}) {
  const params = await searchParams;
  const errorMessage = params.error ? messages[params.error] : undefined;

  return (
    <main className="auth-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Assessment Platform</span>
      </header>

      <section className="auth-panel" aria-labelledby="login-title">
        <p className="eyebrow">SECURE ACCESS</p>
        <h1 id="login-title">Sign in</h1>
        <p className="auth-intro">Use your authorised account to access assessment operations.</p>

        {errorMessage ? <p className="form-alert" role="alert">{errorMessage}</p> : null}
        {params.signed_out ? <p className="form-notice" role="status">You have been signed out.</p> : null}

        <form className="auth-form" action={signIn}>
          <label htmlFor="email">Email address</label>
          <input id="email" name="email" type="email" autoComplete="username" maxLength={254} required />
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" maxLength={1024} required />
          <p className="auth-form-help"><Link href="/forgot-password">Forgot your password?</Link></p>
          <button className="primary-button" type="submit">Sign in</button>
        </form>

        <p className="auth-footnote">School administrator? <Link href="/register-school">Register your school</Link>. Existing accounts are provisioned by the platform team or council administrator.</p>
      </section>
      <footer className="page-footer"><span>Softflix Assessment Platform</span><span>Authorised users only</span></footer>
    </main>
  );
}
