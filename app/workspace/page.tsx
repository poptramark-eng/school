import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Account access" };

export default async function WorkspacePage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) redirect("/login");

  const displayName =
    user.user_metadata?.full_name ??
    user.user_metadata?.name ??
    user.email ??
    "Authenticated user";

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Assessment Platform</span>
        <form className="topbar-action" action={signOut}>
          <button className="text-button" type="submit">Sign out</button>
        </form>
      </header>

      <section className="page-heading" aria-labelledby="page-title">
        <p className="eyebrow">ACCOUNT ACCESS</p>
        <h1 id="page-title">Identity verified</h1>
        <p className="intro">You are signed in to the Softflix Assessment Platform.</p>
      </section>

      <section className="workspace-section" aria-labelledby="account-title">
        <div className="section-heading">
          <h2 id="account-title">Signed-in account</h2>
          <span className="status-pill">Authenticated</span>
        </div>
        <div className="account-details">
          <dl>
            <div><dt>Account</dt><dd>{displayName}</dd></div>
            <div><dt>Email</dt><dd>{user.email ?? "Not supplied"}</dd></div>
            <div><dt>Identity provider</dt><dd>Supabase Auth</dd></div>
          </dl>
        </div>
      </section>

      <section className="access-notice" aria-labelledby="access-notice-title">
        <h2 id="access-notice-title">Application permissions are a separate step</h2>
        <p>Signing in confirms your identity; it does not grant access to council, school, assessment or learner records. Those permissions must be assigned through an active application membership.</p>
        <p>The organisation and membership administration workflow is the next implementation step. No assessment records are exposed on this page.</p>
      </section>

      <footer className="page-footer"><span>Softflix Assessment Platform</span><span>Private account area</span></footer>
    </main>
  );
}
