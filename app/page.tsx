import Link from "next/link";
import { redirect } from "next/navigation";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const params = await searchParams;
  if (params.code) {
    redirect("/auth/callback?code=" + encodeURIComponent(params.code) + "&next=/reset-password");
  }
  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Assessment Platform</span>
        <nav className="topbar-action" aria-label="Account">
          <Link className="text-button" href="/login">Sign in</Link>
          <Link className="primary-link" href="/register-school">Register school</Link>
        </nav>
      </header>

      <section className="page-heading" aria-labelledby="page-title">
        <p className="eyebrow">ASSESSMENT OPERATIONS</p>
        <h1 id="page-title">From school marks to council results.</h1>
        <p className="intro">Softflix brings school assessment submissions, council consolidation and reporting into one shared workspace.</p>
        <p><Link className="primary-link" href="/register-school">Register your school</Link></p>
      </section>

      <section className="workspace-section" aria-labelledby="school-work-title">
        <div className="section-heading"><h2 id="school-work-title">For schools</h2><p>Prepare and submit assessment results</p></div>
        <ol className="workflow-list">
          <li>Register your school and initial administrator account.</li>
          <li>After approval, maintain your learner register.</li>
          <li>Accept assessment invitations from affiliated councils.</li>
          <li>Select candidates, enter marks manually or upload an Excel workbook.</li>
          <li>Review and submit the school&apos;s results to the council.</li>
        </ol>
      </section>

      <section className="workspace-section workspace-section--spaced" aria-labelledby="council-work-title">
        <div className="section-heading"><h2 id="council-work-title">For councils</h2><p>Coordinate assessment collection and reporting</p></div>
        <ol className="workflow-list">
          <li>Create an assessment and select participating grades.</li>
          <li>Configure learning areas, schools and submission dates.</li>
          <li>Open the assessment and track school submissions.</li>
          <li>Review and accept submissions, then consolidate results.</li>
          <li>Prepare candidate, school and council reports.</li>
        </ol>
      </section>

      <section className="workspace-message workspace-message--subtle">
        <h2>One assessment record, from entry to report</h2>
        <p>School submissions remain attributable to their source. Councils work with accepted school revisions when preparing consolidated results.</p>
        <p><Link className="table-link" href="/login">Sign in to your workspace</Link></p>
      </section>

      <footer className="page-footer"><span>Softflix Assessment Platform</span><span>Assessment collection · Consolidation · Reporting</span></footer>
    </main>
  );
}
