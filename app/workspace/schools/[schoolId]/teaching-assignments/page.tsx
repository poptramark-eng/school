import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { deactivateSchoolTeacherAssignment } from "@/app/actions/school-teaching-assignments";
import { TeachingAssignmentForm } from "./TeachingAssignmentForm";
import { getSchoolTeachingAssignmentsWorkspace } from "@/lib/schools/teaching-assignments";

export const metadata: Metadata = { title: "Teaching assignments" };

const errors: Record<string, string> = {
  invalid_input: "Choose a teacher, learning area and valid class stream.",
  forbidden: "Your school membership does not permit teaching assignment management.",
  teacher_unavailable: "The selected teacher is not an active teacher at this school.",
  learning_area_unavailable: "The learning area is not available for an assessment accepted by this school.",
  stream_unavailable: "The selected class stream is not active at this school.",
  already_assigned: "This teacher already has an active assignment for that learning area and class stream.",
  assignment_unavailable: "The teaching assignment is no longer active.",
  assignment_failed: "The assignment could not be saved. No success was recorded; try again."
};

export default async function SchoolTeachingAssignmentsPage({
  params, searchParams
}: {
  params: Promise<{ schoolId: string }>;
  searchParams: Promise<{ error?: string; result?: string; assignmentPage?: string; assignmentSearch?: string }>;
}) {
  const [{ schoolId }, query] = await Promise.all([params, searchParams]);
  const result = await getSchoolTeachingAssignmentsWorkspace(schoolId, { assignmentPage: query.assignmentPage, assignmentSearch: query.assignmentSearch });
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
          <section className="page-heading"><p className="eyebrow">TEACHING ASSIGNMENTS</p><h1>Assignments unavailable</h1><p className="intro">Teaching assignment records could not be loaded.</p></section>
          <section className="workspace-message workspace-message--error" role="alert"><h2>Application data unavailable</h2><p>Check the application database connection and try again.</p></section>
        </>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link href="/workspace">Your workspaces</Link><span>/</span>
            <Link href={"/workspace/schools/" + schoolId}>{result.school.name}</Link><span>/</span>
            <Link href={"/workspace/schools/" + schoolId + "/staff"}>Staff</Link><span>/</span><span>Teaching assignments</span>
          </nav>
          <section className="page-heading">
            <p className="eyebrow">TEACHING ASSIGNMENTS</p>
            <h1>Assign teachers to learning areas</h1>
            <p className="intro">Choose the assessment subject and, when needed, a class stream. Leaving the stream unselected assigns the learning area across all streams for that assessment.</p>
          </section>
          {query.result === "assigned" ? <p className="form-notice" role="status">Teaching assignment saved. The teacher can now enter draft results only for the assigned learning area and stream.</p> : null}
          {query.result === "removed" ? <p className="form-notice" role="status">Teaching assignment removed. The teacher can no longer enter results through that assignment.</p> : null}
          {query.error && errors[query.error] ? <p className="form-alert" role="alert">{errors[query.error]}</p> : null}
          <section className="workspace-section" aria-labelledby="new-assignment-title">
            <div className="section-heading"><h2 id="new-assignment-title">New assignment</h2><p>{result.teachers.length} active teachers</p></div>
            {result.teachers.length && result.assessments.some((assessment) => assessment.grades.some((grade) => grade.areas.length)) ? (
              <TeachingAssignmentForm schoolId={schoolId} teachers={result.teachers} assessments={result.assessments} streams={result.streams} />
            ) : (
              <p className="empty-state">Add an active teacher and accept an assessment with configured learning areas before creating teaching assignments.</p>
            )}
          </section>
          <section className="workspace-section workspace-section--spaced" aria-labelledby="current-assignments-title">
            <div className="section-heading"><h2 id="current-assignments-title">Active teaching assignments</h2><p>{result.assignmentCount} active</p></div>
            <form className="inline-admin-form" method="get" role="search" aria-label="Search teaching assignments">
              <label htmlFor="teachingAssignmentSearch">Search by teacher, email, learning area, assessment or stream</label>
              <input id="teachingAssignmentSearch" name="assignmentSearch" maxLength={100} defaultValue={result.assignmentSearch} placeholder="Enter a teacher, subject, assessment or stream" autoComplete="off" />
              <button className="secondary-button" type="submit">Search</button>
              {result.assignmentSearch ? <Link className="text-button" href={"/workspace/schools/" + schoolId + "/teaching-assignments"}>Clear search</Link> : null}
            </form>
            <p className="field-hint">Showing {result.assignmentCount === 0 ? 0 : (result.assignmentPage - 1) * result.assignmentPageSize + 1}–{Math.min(result.assignmentPage * result.assignmentPageSize, result.assignmentCount)} of {result.assignmentCount} active assignments.</p>
            {result.assignments.length ? (
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Teacher</th><th scope="col">Assessment</th><th scope="col">Grade</th><th scope="col">Learning area</th><th scope="col">Stream</th><th scope="col">Action</th></tr></thead>
                  <tbody>{result.assignments.map((assignment) => (
                    <tr key={assignment.id}>
                      <th scope="row">{assignment.teacher}</th>
                      <td>{assignment.assessment}<span className="table-secondary">{assignment.periodLabel}</span></td>
                      <td>{assignment.grade}</td><td>{assignment.area}</td><td>{assignment.stream ?? "All streams"}</td>
                      <td>
                        <form action={deactivateSchoolTeacherAssignment}>
                          <input type="hidden" name="schoolId" value={schoolId} />
                          <input type="hidden" name="assignmentId" value={assignment.id} />
                          <button className="secondary-button" type="submit">Remove</button>
                        </form>
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="empty-state">{result.assignmentSearch ? "No active teaching assignments match that search." : "No active teaching assignments yet."}</p>}
            {result.assignmentPageCount > 1 ? (
              <nav className="inline-admin-form" aria-label="Teaching assignment pages">
                {result.assignmentPage > 1 ? <Link className="secondary-button" href={"/workspace/schools/" + schoolId + "/teaching-assignments?" + new URLSearchParams({ ...(result.assignmentSearch ? { assignmentSearch: result.assignmentSearch } : {}), assignmentPage: String(result.assignmentPage - 1) }).toString()}>Previous</Link> : <span className="muted-line">Previous</span>}
                <span aria-current="page">Page {result.assignmentPage} of {result.assignmentPageCount}</span>
                {result.assignmentPage < result.assignmentPageCount ? <Link className="secondary-button" href={"/workspace/schools/" + schoolId + "/teaching-assignments?" + new URLSearchParams({ ...(result.assignmentSearch ? { assignmentSearch: result.assignmentSearch } : {}), assignmentPage: String(result.assignmentPage + 1) }).toString()}>Next</Link> : <span className="muted-line">Next</span>}
              </nav>
            ) : null}
          </section>
        </>
      )}
      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href={"/workspace/schools/" + schoolId + "/staff"}>Back to school staff</Link></footer>
    </main>
  );
}
