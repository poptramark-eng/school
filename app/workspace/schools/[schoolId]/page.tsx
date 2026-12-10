import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { respondToAssessmentInvitation } from "@/app/actions/school-assessments";
import { getSchoolWorkspace } from "@/lib/schools/server";

export const metadata: Metadata = { title: "School workspace" };

function formatWindow(value: Date | null, timeZone: string): string {
  if (!value) return "Not scheduled";
  return new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone
  }).format(value);
}

const errorMessages: Record<string, string> = {
  forbidden: "Your school membership or invitation-response permission is not active.",
  school_unavailable: "This school is no longer active.",
  invitation_unavailable: "This invitation is no longer available for a response. It may have been withdrawn, the assessment may have opened, or its response window may have passed.",
  already_responded: "This invitation has already received a response.",
  invitation_response_failed: "Your response could not be saved. No success was recorded; try again or contact support."
};

export default async function SchoolWorkspacePage({
  params,
  searchParams
}: {
  params: Promise<{ schoolId: string }>;
  searchParams: Promise<{ error?: string; responded?: string }>;
}) {
  const [{ schoolId }, query] = await Promise.all([params, searchParams]);
  const result = await getSchoolWorkspace(schoolId);
  if (result.kind === "unauthenticated") redirect("/login");
  if (result.kind === "profile_missing") redirect("/workspace");
  if (result.kind === "forbidden" || result.kind === "not_found") notFound();

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">{result.kind === "ready" && (result.canManageStaff || result.canManageLearners || result.canManageStreams) ? "School administration" : "School workspace"}</span>
        <form className="topbar-action" action={signOut}><button className="text-button" type="submit">Sign out</button></form>
      </header>
      {result.kind === "unavailable" ? (
        <>
          <section className="page-heading"><p className="eyebrow">SCHOOL WORKSPACE</p><h1>Workspace unavailable</h1><p className="intro">School assessment records could not be loaded. No school data has been displayed.</p></section>
          <section className="workspace-message workspace-message--error" role="alert"><h2>Application data unavailable</h2><p>Check the application database connection and try again.</p></section>
        </>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span>/</span><span>{result.school.name}</span></nav>
          <section className="page-heading">
            <p className="eyebrow">{result.canManageStaff || result.canManageLearners || result.canManageStreams ? "SCHOOL ADMINISTRATION" : "ASSESSMENT WORKSPACE"}</p>
            <h1>{result.school.name}</h1>
            <p className="intro">
              {result.canManageStaff || result.canManageLearners || result.canManageStreams
                ? "Review configured assessments issued by your affiliated councils, manage permitted school records and prepare accepted assessment results."
                : "Open accepted assessments to work with your assigned candidates and learning areas."}
            </p>
            {result.canManageStaff || result.canManageLearners || result.canManageStreams ? (
              <p className="workspace-actions">
                {result.canManageLearners ? <Link className="text-button" href={"/workspace/schools/" + schoolId + "/learners"}>Manage learner register</Link> : null}
                {result.canManageStreams ? <Link className="text-button" href={"/workspace/schools/" + schoolId + "/streams"}>Manage class streams</Link> : null}
                {result.canManageStaff ? <Link className="text-button" href={"/workspace/schools/" + schoolId + "/staff"}>Manage staff and teachers</Link> : null}
                {result.canManageStaff ? <Link className="text-button" href={"/workspace/schools/" + schoolId + "/teaching-assignments"}>Manage teaching assignments</Link> : null}
              </p>
            ) : null}
          </section>
          <section className="workspace-section" aria-label="School details">
            <div className="table-scroll"><table className="overview-table"><tbody>
              <tr><th scope="row">School</th><td>{result.school.name}</td></tr>
              <tr><th scope="row">Official code</th><td>{result.school.officialCode ?? "Not recorded"}</td></tr>
              <tr><th scope="row">Signed-in member</th><td>{result.actorName}</td></tr>
            </tbody></table></div>
          </section>
          {query.responded === "accepted" ? <p className="form-notice" role="status">The school accepted the assessment invitation. The decision has been recorded in the audit log.</p> : null}
          {query.responded === "declined" ? <p className="form-notice" role="status">The school declined the assessment invitation. The decision has been recorded in the audit log.</p> : null}
          {query.error && errorMessages[query.error] ? <p className="form-alert" role="alert">{errorMessages[query.error]}</p> : null}
          {!result.canManageStaff ? (
            <section className="workspace-section workspace-section--spaced" aria-labelledby="my-assignments-title">
              <div className="section-heading">
                <h2 id="my-assignments-title">My teaching assignments</h2>
                <p>{result.teacherAssignments.length} active assignment{result.teacherAssignments.length === 1 ? "" : "s"}</p>
              </div>
              {result.teacherAssignments.length ? (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th scope="col">Assessment</th><th scope="col">Grade</th><th scope="col">Learning area</th><th scope="col">Class stream</th><th scope="col">Assessment status</th><th scope="col">Workspace</th></tr></thead>
                    <tbody>{result.teacherAssignments.map((assignment) => (
                      <tr key={assignment.id}>
                        <th scope="row">{assignment.title}<span className="table-secondary">{assignment.periodLabel}</span></th>
                        <td>{assignment.grade}</td>
                        <td>{assignment.area}</td>
                        <td>{assignment.stream ?? "All streams"}</td>
                        <td><span className="status-text">{assignment.assessmentStatus.toLowerCase().replaceAll("_", " ")}</span>{assignment.closesAt ? <span className="table-secondary">Closes: {formatWindow(assignment.closesAt, "Africa/Nairobi")}</span> : null}</td>
                        <td><Link className="text-button" href={"/workspace/schools/" + schoolId + "/assessments/" + assignment.assessmentId}>Open assessment</Link></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : (
                <div className="workspace-message workspace-message--subtle">
                  <h3>No teaching assignments yet</h3>
                  <p>Your school administrator needs to assign you to the relevant assessment learning areas and, where applicable, class streams. Once assigned, your assessments will appear here.</p>
                </div>
              )}
            </section>
          ) : null}
          <section className="workspace-section workspace-section--spaced" aria-labelledby="invitations-title">
            <div className="section-heading"><h2 id="invitations-title">Council assessment invitations</h2><p>{result.invitations.length} assessment record{result.invitations.length === 1 ? "" : "s"}</p></div>
            {result.invitations.length ? (
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Assessment</th><th scope="col">Council</th><th scope="col">Grades</th><th scope="col">Assessment window</th><th scope="col">Participation</th><th scope="col">Decision</th></tr></thead>
                  <tbody>
                    {result.invitations.map((invitation) => (
                      <tr key={invitation.id}>
                        <th scope="row">{invitation.assessment.title}<span className="table-secondary">{invitation.assessment.periodLabel}</span></th>
                        <td>{invitation.assessment.councilName}</td>
                        <td>{invitation.grades.map((grade) => grade.gradeLabel).join(", ") || "No grades assigned"}</td>
                        <td><span className="membership-line">Opens: {formatWindow(invitation.assessment.startsAt, invitation.assessment.timezone)}</span><span className="membership-line">Closes: {formatWindow(invitation.assessment.closesAt, invitation.assessment.timezone)}</span></td>
                        <td><span className="status-text">{invitation.status.toLowerCase().replaceAll("_", " ")}</span>{invitation.requiredSubmission ? <span className="table-secondary">Required submission</span> : <span className="table-secondary">Optional participation</span>}</td>
                        <td>
                          {invitation.canRespond ? (
                            <div className="invitation-actions">
                              <form action={respondToAssessmentInvitation}>
                                <input type="hidden" name="schoolId" value={result.school.id} />
                                <input type="hidden" name="participationId" value={invitation.id} />
                                <input type="hidden" name="response" value="ACCEPTED" />
                                <button className="primary-button" type="submit">Accept</button>
                              </form>
                              <form action={respondToAssessmentInvitation}>
                                <input type="hidden" name="schoolId" value={result.school.id} />
                                <input type="hidden" name="participationId" value={invitation.id} />
                                <input type="hidden" name="response" value="DECLINED" />
                                <button className="secondary-button" type="submit">Decline</button>
                              </form>
                            </div>
                           ) : <span className="status-text">{invitation.status === "INVITED" ? "Response unavailable" : invitation.status === "ACCEPTED" || invitation.status === "ACTIVE" ? "Response recorded" : "No further action"}</span>}
                          {(invitation.status === "ACCEPTED" || invitation.status === "ACTIVE") && invitation.assessment.status === "OPEN" ? <Link className="text-button" href={"/workspace/schools/" + schoolId + "/assessments/" + invitation.assessment.id}>Manage learners and results</Link> : null}
                          {result.publishedAssessmentIds.includes(invitation.assessment.id) ? <Link className="text-button" href={"/workspace/schools/" + schoolId + "/assessments/" + invitation.assessment.id + "/results"}>View published results</Link> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : result.canManageStaff ? (
              <div className="workspace-message workspace-message--subtle">
                <h3>No assessment invitations yet</h3>
                <p>Ask your affiliated council administrator to invite this school to an assessment. When an invitation appears here, review the participating grades and accept or decline it.</p>
              </div>
            ) : <p className="empty-state">There are no council assessment records available for this school.</p>}
          </section>
          {result.canManageStaff || result.canManageLearners || result.canManageStreams ? (
            <section className="workspace-message workspace-message--subtle">
              <h2>Participation controls</h2>
              <p>Only a school administrator with the appropriate school membership can respond. Responses are accepted only while the assessment remains CONFIGURED and before its scheduled closing time. This allows schools to respond after the scheduled start if the council has not yet opened the assessment. Once a response is recorded, it cannot be changed through this workflow. After the council opens an accepted assessment, use its learner and result workspace to select enrolled learners and save draft marks. School submission, workbook upload and council review remain separate steps.</p>
            </section>
          ) : null}
        </>
      )}
      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href="/workspace">Back to your workspaces</Link></footer>
    </main>
  );
}
