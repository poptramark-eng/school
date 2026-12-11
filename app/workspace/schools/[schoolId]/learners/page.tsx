import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { enrolSchoolLearner } from "@/app/actions/school-learners";
import { getSchoolLearnersWorkspace } from "@/lib/schools/learner-workspace";

export const metadata: Metadata = { title: "School learner register" };

const errors: Record<string, string> = {
  forbidden: "Your school membership does not permit learner-register management.",
  school_unavailable: "This school is no longer active.",
  identity_conflict: "That learner identifier is already associated with a different learner name. Verify the identifier and name before continuing.",
  enrolment_conflict: "This learner has an overlapping active enrolment. The school cannot create a second concurrent enrolment.",
  enrolment_failed: "The learner could not be added. No success was recorded; try again or contact support."
};

export default async function SchoolLearnersPage({
  params,
  searchParams
}: {
  params: Promise<{ schoolId: string }>;
  searchParams: Promise<{ error?: string; result?: string; page?: string; identifier?: string }>;
}) {
  const [{ schoolId }, query] = await Promise.all([params, searchParams]);
  const result = await getSchoolLearnersWorkspace(schoolId, { page: query.page, identifier: query.identifier });
  if (result.kind !== "ready" && result.kind !== "unavailable") {
    if (result.kind === "unauthenticated") redirect("/login");
    if (result.kind === "profile_missing") redirect("/workspace");
    notFound();
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">School administration</span>
        <form className="topbar-action" action={signOut}><button className="text-button" type="submit">Sign out</button></form>
      </header>
      {result.kind === "unavailable" ? (
        <>
          <section className="page-heading"><p className="eyebrow">SCHOOL LEARNER REGISTER</p><h1>Register unavailable</h1><p className="intro">Learner records could not be loaded. No school data has been displayed.</p></section>
          <section className="workspace-message workspace-message--error" role="alert"><h2>Application data unavailable</h2><p>Check the application database connection and try again.</p></section>
        </>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span>/</span><Link href={"/workspace/schools/" + schoolId}>{result.school.name}</Link><span>/</span><span>Learner register</span></nav>
          <section className="page-heading">
            <p className="eyebrow">SCHOOL LEARNER REGISTER</p>
            <h1>{result.school.name}</h1>
            <p className="intro">Maintain the school&apos;s active learner register. Learner identities are shared system-wide by identifier; each school sees only its own active enrolments.</p>
          </section>
          {query.result === "success" ? <p className="form-notice" role="status">Learner added to the active school register. The action was recorded in the audit log.</p> : null}
          {query.result === "already_enrolled" ? <p className="form-notice" role="status">This learner is already actively enrolled at this school.</p> : null}
          {query.result === "gender_recorded" ? <p className="form-notice" role="status">The learner was already enrolled. Their previously unrecorded gender has now been recorded and audited; existing recorded values cannot be changed here.</p> : null}
          {query.error && errors[query.error] ? <p className="form-alert" role="alert">{errors[query.error]}</p> : null}
          <section className="workspace-section" aria-labelledby="add-learner-title">
            <div className="section-heading"><h2 id="add-learner-title">Add or complete learner details</h2><p>New enrolment or missing gender</p></div>
            <p className="field-hint">Enter the learner identifier and exact registered name. If the learner is already enrolled here, this form can record gender only when it is currently missing; it will not create a duplicate enrolment or change an existing value.</p>
            <form className="workspace-form" action={enrolSchoolLearner}>
              <input type="hidden" name="schoolId" value={schoolId} />
              <label htmlFor="learnerIdentifier">Learner identifier</label>
              <input id="learnerIdentifier" name="learnerIdentifier" required maxLength={64} autoComplete="off" />
              <p className="field-hint">Whitespace is removed for matching. The original identifier is retained for display.</p>
              <label htmlFor="displayName">Learner full name</label>
              <input id="displayName" name="displayName" required minLength={2} maxLength={160} autoComplete="off" />
              <label htmlFor="genderCode">Gender <span className="muted-line">(optional)</span></label>
              <select id="genderCode" name="genderCode" defaultValue="">
                <option value="">Not recorded</option>
                <option value="FEMALE">Female</option>
                <option value="MALE">Male</option>
                <option value="OTHER">Other</option>
              </select>
              <p className="field-hint">Record only information confirmed by the learner or their authorised representative. Existing recorded values are never overwritten.</p>
              <button className="primary-button" type="submit">Add to school register</button>
            </form>
          </section>
          <section className="workspace-section workspace-section--spaced" aria-labelledby="register-title">
            <div className="section-heading"><h2 id="register-title">Active learners</h2><p>{result.total} learner record{result.total === 1 ? "" : "s"}</p></div>
            <form className="inline-admin-form" method="get" role="search" aria-label="Search learner register">
              <label htmlFor="learnerIdentifierSearch">Search by learner name or identifier</label>
              <input id="learnerIdentifierSearch" name="identifier" maxLength={64} defaultValue={result.identifier} placeholder="Enter a name or identifier" autoComplete="off" />
              <button className="secondary-button" type="submit">Search</button>
              {result.identifier ? <Link className="text-button" href={"/workspace/schools/" + schoolId + "/learners"}>Clear search</Link> : null}
            </form>
            <p className="field-hint">Showing {result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1}–{Math.min(result.page * result.pageSize, result.total)} of {result.total} active learners. Search matches learner names or the beginning of learner identifiers.</p>
            {result.learners.length ? (
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Learner identifier</th><th scope="col">Learner name</th><th scope="col">Gender</th><th scope="col">Enrolled from</th></tr></thead>
                  <tbody>{result.learners.map((learner) => <tr key={learner.enrolmentId}><td>{learner.learnerIdentifier}</td><th scope="row">{learner.displayName}</th><td>{learner.genderCode ? learner.genderCode.charAt(0) + learner.genderCode.slice(1).toLowerCase() : "Not recorded"}</td><td>{new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }).format(learner.startsOn)}</td></tr>)}</tbody>
                </table>
              </div>
            ) : <p className="empty-state">{result.identifier ? "No active learners match that name or identifier." : "No active learners are registered at this school."}</p>}
            {result.pageCount > 1 ? (
              <nav className="inline-admin-form" aria-label="Learner register pages">
                {result.page > 1 ? <Link className="secondary-button" href={"/workspace/schools/" + schoolId + "/learners?" + new URLSearchParams({ ...(result.identifier ? { identifier: result.identifier } : {}), page: String(result.page - 1) }).toString()}>Previous</Link> : <span className="muted-line">Previous</span>}
                <span aria-current="page">Page {result.page} of {result.pageCount}</span>
                {result.page < result.pageCount ? <Link className="secondary-button" href={"/workspace/schools/" + schoolId + "/learners?" + new URLSearchParams({ ...(result.identifier ? { identifier: result.identifier } : {}), page: String(result.page + 1) }).toString()}>Next</Link> : <span className="muted-line">Next</span>}
              </nav>
            ) : null}
          </section>
          <section className="workspace-message workspace-message--subtle">
            <h2>Identity and enrolment rules</h2>
            <p>Learner identifiers are unique across the platform. A matching existing learner is reused only when the name also matches; existing learner details are not overwritten here. A learner cannot have overlapping school enrolments. Gender is optional because some schools may not have a verified value at registration. A recorded value is shared with the learner identity and is never overwritten by another school. Date of birth and guardian details are not collected because they are not currently needed for assessment workflows.</p>
          </section>
        </>
      )}
      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href={"/workspace/schools/" + schoolId}>Back to school workspace</Link></footer>
    </main>
  );
}
