import type { Metadata } from "next";
import Link from "next/link";
import { registerSchool } from "@/app/actions/school-registration";

export const metadata: Metadata = { title: "Register a school" };

const errors: Record<string, string> = {
  invalid_input: "Check the school and administrator details. Passwords must contain at least 10 characters.",
  setup_unavailable: "School registration is temporarily unavailable. Please contact the platform team.",
  school_code_exists: "A school with that official code is already registered.",
  registration_failed: "We could not complete the registration. Check the details or contact the platform team."
};

export default async function RegisterSchoolPage({
  searchParams
}: { searchParams: Promise<{ error?: string; submitted?: string }> }) {
  const query = await searchParams;
  return (
    <main className="auth-shell">
      <header className="topbar">
        <Link className="wordmark" href="/">SOFTFLIX</Link>
        <span className="product-label">Assessment Platform</span>
      </header>
      <section className="auth-panel" aria-labelledby="register-title">
        <p className="eyebrow">SCHOOL ONBOARDING</p>
        <h1 id="register-title">Register your school</h1>
        {query.submitted === "1" ? (
          <div className="workspace-message" role="status">
            <h2>Registration submitted</h2>
            <p>Your school and administrator account have been registered for platform review. You will be able to access the school workspace after approval.</p>
            <p><Link className="primary-link" href="/login">Return to sign in</Link></p>
          </div>
        ) : (
          <>
            <p className="auth-intro">Submit your school details and create the initial School Administrator account. The school must be approved before assessment access is enabled.</p>
            {query.error && errors[query.error] ? <p className="form-alert" role="alert">{errors[query.error]}</p> : null}
            <form className="auth-form" action={registerSchool}>
              <label htmlFor="schoolName">Official school name</label>
              <input id="schoolName" name="schoolName" required minLength={3} maxLength={180} autoComplete="organization" />
              <label htmlFor="schoolType">School type</label>
              <select id="schoolType" name="schoolType" required defaultValue="">
                <option value="" disabled>Select school type</option>
                <option value="PUBLIC">Public</option>
                <option value="PRIVATE">Private</option>
              </select>
              <label htmlFor="officialCode">Official school code <span className="muted-line">(optional)</span></label>
              <input id="officialCode" name="officialCode" maxLength={40} autoComplete="off" />
              <label htmlFor="displayName">Your full name</label>
              <input id="displayName" name="displayName" required minLength={2} maxLength={120} autoComplete="name" />
              <label htmlFor="email">Email address</label>
              <input id="email" name="email" type="email" required maxLength={254} autoComplete="email" />
              <label htmlFor="password">Create password</label>
              <input id="password" name="password" type="password" required minLength={10} maxLength={1024} autoComplete="new-password" />
              <button className="primary-button" type="submit">Submit school registration</button>
            </form>
          </>
        )}
        <p className="auth-footnote">Already registered? <Link href="/login">Sign in</Link></p>
      </section>
      <footer className="page-footer"><span>Softflix Assessment Platform</span><span>School registration and approval</span></footer>
    </main>
  );
}
