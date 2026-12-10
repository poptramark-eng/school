import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { createCouncilAssessment } from "@/app/actions/assessments";
import { hasPermission } from "@/lib/authz/access";
import { ASSESSMENT_GRADE_OPTIONS } from "@/lib/assessments/validation";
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
  params,
  searchParams
}: {
  params: Promise<{ councilId: string }>;
  searchParams: Promise<{ created?: string; error?: string }>;
}) {
  const [{ councilId }, query] = await Promise.all([params, searchParams]);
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

          {result.council.schoolCount === 0 ? (
            <section className="workspace-message workspace-message--subtle" aria-labelledby="council-setup-title">
              <h2 id="council-setup-title">Complete your council setup</h2>
              <p>No schools are currently affiliated with this council. A platform administrator must link participating schools before you can configure school participation or receive assessment submissions. Contact the platform administrator and provide the schools that should be affiliated.</p>
            </section>
          ) : null}
          {query.created === "1" ? <p className="form-notice" role="status">Draft assessment created and recorded in the council audit log.</p> : null}
          {query.error === "duplicate_assessment" ? <p className="form-alert" role="alert">An assessment with the same title and period already exists in this council.</p> : null}
          {query.error === "forbidden" ? <p className="form-alert" role="alert">Your assessment creation permission is no longer active.</p> : null}
          {query.error === "council_unavailable" ? <p className="form-alert" role="alert">This council is not active and cannot create assessments.</p> : null}
          {query.error === "assessment_create_failed" ? <p className="form-alert" role="alert">The draft assessment could not be created. No success was recorded.</p> : null}

          {hasPermission(result.context, "council.assessments.create") ? (
            <section className="workspace-section workspace-section--spaced" aria-labelledby="create-assessment-title">
              <div className="section-heading">
                <h2 id="create-assessment-title">Create assessment</h2>
                <p>New assessments start as drafts</p>
              </div>
              <div className="admin-form-wrap">
                <p className="form-help">Create the assessment record and select the participating grade levels. Learning areas, school participation and submission windows can be configured in the next assessment setup steps.</p>
                <form className="admin-form" action={createCouncilAssessment}>
                  <input type="hidden" name="councilId" value={result.council.id} />
                  <label htmlFor="assessmentTitle">Assessment title</label>
                  <input id="assessmentTitle" name="title" required minLength={3} maxLength={120} placeholder="e.g. Term 1 Assessment" />
                  <label htmlFor="assessmentPeriod">Assessment period</label>
                  <input id="assessmentPeriod" name="periodLabel" required minLength={2} maxLength={80} placeholder="e.g. 2027 Term 1" />
                  <fieldset className="grade-fieldset">
                    <legend>Participating grades</legend>
                    <div className="grade-options">
                      {ASSESSMENT_GRADE_OPTIONS.map((grade) => (
                        <label className="grade-option" key={grade.code}>
                          <input type="checkbox" name="gradeCodes" value={grade.code} />
                          <span>{grade.label}</span>
                        </label>
                      ))}
                    </div>
                    <p className="field-hint">Select at least one grade. You can choose any combination from Grade 1 to Grade 9.</p>
                  </fieldset>
                  <button className="primary-button" type="submit">Create draft assessment</button>
                </form>
              </div>
            </section>
          ) : null}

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
                        <th scope="row"><Link className="table-link" href={`/workspace/councils/${councilId}/assessments/${assessment.id}`}>{assessment.title}</Link></th>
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
            <p>This is the first council administration increment. Draft assessment creation is available to users with the dedicated permission. School affiliation management, staff administration, learning-area configuration and workbook intake remain separate protected workflows. No inactive or other-council records are included here.</p>
            <p className="muted-line">Signed in as {result.displayName}{result.email ? ` · ${result.email}` : ""}</p>
          </section>
        </>
      )}

      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href="/workspace">Back to your workspaces</Link></footer>
    </main>
  );
}
