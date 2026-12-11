import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SchoolRegistrationForm } from "@/app/register-school/SchoolRegistrationForm";

export const metadata: Metadata = { title: "Register a school" };

export default async function RegisterSchoolPage({
  searchParams
}: { searchParams: Promise<{ submitted?: string; verification?: string }> }) {
  const query = await searchParams;
  if (query.submitted === "1") {
    return (
      <main className="auth-shell">
        <header className="topbar"><Link className="wordmark" href="/">SOFTFLIX</Link><span className="product-label">Assessment Platform</span></header>
        <section className="auth-panel" aria-labelledby="register-title">
          <p className="eyebrow">SCHOOL ONBOARDING</p>
          <h1 id="register-title">Registration submitted</h1>
          <div className="workspace-message" role="status">
            {query.verification === "required" ? (
              <>
                <p><strong>Check your email.</strong> We sent a verification link to the email address you provided. Open that message and follow the link before signing in. If it is not in your inbox, check your spam or junk folder.</p>
                <p>Email verification confirms your administrator account; it does not approve the school registration. The school must still be reviewed and approved by the platform team before the school workspace becomes available.</p>
              </>
            ) : (
              <p>Your administrator account was created without an email-verification step. Your school registration is now awaiting platform review. You will be able to access the school workspace after approval.</p>
            )}
            <p><Link className="primary-link" href="/login">Return to sign in</Link></p>
          </div>
        </section>
        <footer className="page-footer"><span>Softflix Assessment Platform</span><span>School registration and approval</span></footer>
      </main>
    );
  }
  return (
    <main className="auth-shell">
      <header className="topbar"><Link className="wordmark" href="/">SOFTFLIX</Link><span className="product-label">Assessment Platform</span></header>
      <section className="auth-panel" aria-labelledby="register-title">
        <p className="eyebrow">SCHOOL ONBOARDING</p>
        <h1 id="register-title">Register your school</h1>
        <p className="auth-intro">Submit your school details and create the initial School Administrator account. The school must be approved before assessment access is enabled.</p>
        <SchoolRegistrationForm />
        <p className="auth-footnote">Already registered? <Link href="/login">Sign in</Link></p>
      </section>
      <footer className="page-footer"><span>Softflix Assessment Platform</span><span>School registration and approval</span></footer>
    </main>
  );
}
