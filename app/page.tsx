import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Assessment results made clear",
  description: "A shared assessment workspace for schools and education councils to collect marks, review results and publish clear reports."
};

export default async function HomePage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const params = await searchParams;
  if (params.code) {
    redirect("/auth/callback?code=" + encodeURIComponent(params.code) + "&next=/reset-password");
  }

  let authenticated = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    authenticated = !error && Boolean(data.user);
  } catch {
    // Public information remains available if the identity provider is temporarily unavailable.
  }
  if (authenticated) redirect("/workspace");

  return (
    <main className="page-shell landing-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Assessment Platform</span>
        <nav className="topbar-action" aria-label="Account">
          <Link className="text-button" href="/login">Sign in</Link>
          <Link className="primary-link" href="/register-school">Register school</Link>
        </nav>
      </header>

      <section className="landing-hero" aria-labelledby="page-title">
        <div className="landing-hero-copy">
          <p className="eyebrow">CLEAR RESULTS. BETTER DECISIONS.</p>
          <h1 id="page-title">Every learner&apos;s effort deserves a clear result.</h1>
          <p className="intro">Bring school marks, council review and assessment reports together in one dependable workspace. Spend less time chasing spreadsheets and more time understanding performance.</p>
          <div className="landing-actions">
            <Link className="primary-link" href="/register-school">Register your school</Link>
            <Link className="secondary-button" href="/login">Sign in to your workspace</Link>
          </div>
          <ul className="landing-benefits" aria-label="Platform benefits">
            <li>Simple mark entry and Excel uploads</li>
            <li>Clear review and publication steps</li>
            <li>Readable learner and performance reports</li>
          </ul>
        </div>
        <div className="landing-hero-visuals" aria-label="Assessment work at schools and councils">
          <figure className="landing-visual-card landing-visual-card--school">
            <Image src="/school-assessment.svg" alt="Teacher reviewing learner assessment results at a school" width={900} height={620} priority />
            <figcaption><span>For schools</span><strong>Enter, review and submit marks</strong></figcaption>
          </figure>
          <figure className="landing-visual-card landing-visual-card--council">
            <Image src="/council-reporting.svg" alt="Council team comparing school assessment results in a clear report" width={900} height={620} priority />
            <figcaption><span>For councils</span><strong>Consolidate and publish reports</strong></figcaption>
          </figure>
        </div>
      </section>

      <section className="landing-value" aria-labelledby="value-title">
        <div className="landing-section-intro">
          <p className="eyebrow">ONE CONNECTED PROCESS</p>
          <h2 id="value-title">From the classroom to the council report.</h2>
          <p>Everyone sees the information they need, at the right stage of the assessment.</p>
        </div>
        <div className="landing-process-grid">
          <article><span className="landing-step">01</span><h3>Schools prepare results</h3><p>Maintain learner lists, enter marks and submit reviewed results securely.</p></article>
          <article><span className="landing-step">02</span><h3>Councils review results</h3><p>Check school submissions, resolve issues and consolidate accepted results.</p></article>
          <article><span className="landing-step">03</span><h3>Reports become available</h3><p>Review learner performance, compare learning areas and publish official reports.</p></article>
        </div>
      </section>

      <section className="landing-trust">
        <div><p className="eyebrow">BUILT FOR EDUCATION TEAMS</p><h2>Less spreadsheet confusion. More clarity.</h2></div>
        <p>School and council work stays connected, with clear responsibilities and controlled access to published results.</p>
      </section>

      <footer className="page-footer"><span>Softflix Assessment Platform</span><span>Assessment collection · Review · Consolidation · Reporting</span></footer>
    </main>
  );
}
