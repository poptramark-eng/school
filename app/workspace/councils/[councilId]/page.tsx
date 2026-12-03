import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { getCouncilWorkspace } from "@/lib/authz/server";

export const metadata: Metadata = { title: "Council workspace" };

function formatDate(value: Date | null, timeZone: string): string {
  if (!value) return "Not scheduled";
  return new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeZone
  }).format(value);
}

export default async function CouncilWorkspacePage({
  params
}: {
  params: Promise<{ councilId: string }>;
}) {
  const { councilId } = await params;
  const result = await getCouncilWorkspace(councilId);

  if (result.kind === "unauthenticated") redirect("/login");
  if (result.kind === "profile_missing") redirect("/workspace");
  if (result.kind === "forbidden" || result.kind === "not_found") notFound();

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Council administration</span>
        <form className="topbar-action" action={signOut}>
          <button className="text-button" type="submit">Sign out</button>
        </form>
      </header>

      {result.kind === "unavailable" ? (
        <>
          <section className="page-heading">
            <p className="eyebrow">COUNCIL WORKSPACE</p>
            <h1>Workspace unavailable</h1>
            <p className="intro">The council workspace could not be loaded. No council records have been displayed.</p>
          </section>
          <section className="workspace-message workspace-message--error" role="alert">
            <h2>Application data unavailable</h2>
            <p>Check the application database connection and try again. If the database has not yet been initialised, the workspace will become available after the approved migration and provisioning steps.</p>
          </section>
        </>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link href="/workspace">Your workspaces</Link>
            <span aria-hidden="true">/</span>
            <span>{result.council.name}</span>
          </nav>

          <section className="page-heading" aria-labelledby="page-title">
            <p className="eyebrow">COUNCIL ADMINISTRATION</p>
            <h1 id="page-title">{result.council.name}</h1>
            <p className="intro">Council operations, participating schools and assessment activity.</p>
          </section>

          <section className="workspace-section" aria-labelledby="overview-title">
            <div className="section-heading">
              <h2 id="overview-title">Council overview</h2>
              <span className="status-pill">Active</span>
            </div>
            <div className="table-scroll">
              <table className="overview-table">
                <tbody>
                  <tr><th scope="row">Council name</th><td>{result.council.name}</td></tr>
                  <tr><th scope="row">Council reference</th><td>{result.council.slug}</td></tr>
                  <tr><th scope="row">Time zone</th><td>{result.council.timezone}</td></tr>
                  <tr><th scope="row">Active affiliated schools</th><td>{result.council.schoolCount.toLocaleString("en-KE")}</td></tr>
                  <tr><th scope="row">Assessments created</th><td>{result.council.assessmentCount.toLocaleString("en-KE")}</td></tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="workspace-section workspace-section--spaced" aria-labelledby="assessments-title">
            <div className="section-heading">
              <h2 id="assessments-title">Recent assessments</h2>
              <p>Most recently created by this council</p>
            </div>
            {result.council.assessments.length > 0 ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr><th scope="col">Assessment</th><th scope="col">Period</th><th scope="col">Status</th><th scope="col">Opens</th><th scope="col">Closes</th></tr>
                  </thead>
                  <tbody>
                    {result.council.assessments.map((assessment) => (
                      <tr key={assessment.id}>
                        <th scope="row">{assessment.title}</th>
                        <td>{assessment.periodLabel}</td>
                        <td><span className="status-text">{assessment.status.replaceAll("_", " ").toLowerCase()}</span></td>
                        <td>{formatDate(assessment.startsAt, result.council.timezone)}</td>
                        <td>{formatDate(assessment.closesAt, result.council.timezone)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="empty-state">No assessments have been created for this council yet.</p>
            )}
          </section>

          <section className="workspace-message workspace-message--subtle">
            <h2>Administration workspace</h2>
            <p>This is the first operational council view. Assessment creation, school affiliation management, staff administration and workbook intake will be added as protected workflows. No inactive or other-council records are included here.</p>
            <p className="muted-line">Signed in as {result.displayName}{result.email ? ` · ${result.email}` : ""}</p>
          </section>
        </>
      )}

      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href="/workspace">Back to your workspaces</Link></footer>
    </main>
  );
}
