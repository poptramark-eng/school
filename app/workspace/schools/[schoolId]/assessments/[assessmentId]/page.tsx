import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { selectLearnersForAssessment } from "@/app/actions/school-learners";
import { SchoolMarksGrid } from "./SchoolMarksGrid";
import { startSchoolSubmissionCorrection, submitSchoolAssessment } from "@/app/actions/school-submission";
import { getSchoolAssessmentWorkspace } from "@/lib/schools/assessment-workspace";
import { SchoolWorkbookUpload } from "./SchoolWorkbookUpload";

export const metadata: Metadata = { title: "Assessment learner selection and results" };

const errors: Record<string, string> = {
  invalid_result: "The result values are invalid. Recorded marks must be numeric and within the learning-area maximum.",
  assessment_unavailable: "This assessment is no longer accepting learner selections.",
  candidate_or_area_unavailable: "The selected learner or learning area is not available for this assessment.",
  assignment_required: "Your teacher account is active, but it is not assigned to this learning area and class stream. Ask your school administrator to add the assignment under Teaching assignments before entering marks.",
  submission_locked: "This submission is no longer a draft and cannot be edited.",
  candidate_result_unavailable: "The draft result row could not be found.",
  result_row_unavailable: "The learning-area result row could not be found.",
  result_save_failed: "The result could not be saved. No success was recorded; try again or contact support.",
  candidate_selection_failed: "The learner could not be selected. No success was recorded; try again.",
  candidate_selection_locked: "Learner selection is locked because draft result intake has already started.",
  no_candidates: "Select at least one learner before submitting results.",
  candidate_results_missing: "The draft does not contain a result record for every selected learner.",
  incomplete_results: "Complete every required learning-area result for every selected learner before submitting.",
  submission_not_draft: "This submission is no longer an editable draft.",
  submission_failed: "The school submission could not be completed. No success was recorded; try again.",
  invalid_correction_reason: "Enter a correction reason between 10 and 500 characters.",
  correction_unavailable: "This returned submission is no longer available for correction.",
  correction_failed: "A correction revision could not be started. No success was recorded; try again.",
  forbidden: "Your school membership does not permit this action.",
  school_unavailable: "This school is no longer active.",
  grade_unavailable: "One or more selected grades are not available for this assessment. Review the grade selections.",
  learner_not_enrolled: "One or more selected learners no longer have an active enrolment at this school. Refresh the page and review the register.",
  stream_unavailable: "One or more selected class streams are no longer active at this school. Refresh the page and review the selections.",
  already_selected: "One or more selected learners already belong to this assessment. Refresh the list and remove them from the selection before trying again.",
  invalid_candidate_batch: "Choose one or more learners and assign each selected learner to an assessment grade.",
  candidate_batch_too_large: "Select no more than 500 learners in one batch."
};

function formatDate(value: Date | null): string {
  if (!value) return "Not scheduled";
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(value);
}

export default async function SchoolAssessmentPage({
  params,
  searchParams
}: {
  params: Promise<{ schoolId: string; assessmentId: string }>;
  searchParams: Promise<{ error?: string; candidate?: string; count?: string; result?: string; submission?: string; correction?: string; learnerPage?: string; learnerIdentifier?: string }>;
}) {
  const [{ schoolId, assessmentId }, query] = await Promise.all([params, searchParams]);
  const result = await getSchoolAssessmentWorkspace(schoolId, assessmentId, { learnerPage: query.learnerPage, learnerIdentifier: query.learnerIdentifier });
  if (result.kind !== "ready" && result.kind !== "unavailable") {
    if (result.kind === "unauthenticated") redirect("/login");
    if (result.kind === "profile_missing") redirect("/workspace");
    notFound();
  }

  type ReadyWorkspace = Extract<typeof result, { kind: "ready" }>;
  const marksGroups: Array<{
    key: string;
    gradeId: string;
    gradeLabel: string;
    streamId: string | null;
    streamLabel: string;
    candidates: ReadyWorkspace["candidates"];
  }> = [];
  if (result.kind === "ready") {
    const groups = new Map<string, {
      key: string;
      gradeId: string;
      gradeLabel: string;
      streamId: string | null;
      streamLabel: string;
      candidates: ReadyWorkspace["candidates"];
    }>();
    for (const candidate of result.candidates) {
      const key = candidate.gradeId + ":" + (candidate.streamId ?? "no-stream");
      const group = groups.get(key) ?? {
        key,
        gradeId: candidate.gradeId,
        gradeLabel: candidate.gradeLabel,
        streamId: candidate.streamId,
        streamLabel: candidate.streamName ?? "No stream",
        candidates: []
      };
      group.candidates.push(candidate);
      groups.set(key, group);
    }
    marksGroups.push(...groups.values());
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">School assessment</span>
        <form className="topbar-action" action={signOut}><button className="text-button" type="submit">Sign out</button></form>
      </header>
      {result.kind === "unavailable" ? (
        <>
          <section className="page-heading"><p className="eyebrow">SCHOOL ASSESSMENT</p><h1>Assessment unavailable</h1><p className="intro">Assessment records could not be loaded. No school data has been displayed.</p></section>
          <section className="workspace-message workspace-message--error" role="alert"><h2>Application data unavailable</h2><p>Check the application database connection and try again.</p></section>
        </>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span>/</span><Link href={"/workspace/schools/" + schoolId}>{result.school.name}</Link><span>/</span><span>{result.assessment.title}</span></nav>
          <section className="page-heading">
            <p className="eyebrow">SCHOOL ASSESSMENT</p>
            <h1>{result.assessment.title}</h1>
            <p className="intro">{result.school.name} · {result.assessment.periodLabel}</p>
          </section>
          <section className="workspace-section" aria-label="Assessment details">
            <div className="table-scroll"><table className="overview-table"><tbody>
              <tr><th scope="row">Assessment status</th><td>{result.assessment.status.toLowerCase().replaceAll("_", " ")}</td></tr>
              <tr><th scope="row">Participation</th><td>{result.participation.status.toLowerCase()}</td></tr>
              <tr><th scope="row">School submission</th><td>{result.submission?.status.toLowerCase() ?? "not started"}</td></tr>
              <tr><th scope="row">Submission deadline</th><td>{formatDate(result.assessment.closesAt)}</td></tr>
              <tr><th scope="row">Assigned grades</th><td>{result.grades.map((grade) => grade.gradeLabel).join(", ") || "No grades assigned"}</td></tr>
            </tbody></table></div>
          </section>
          {query.candidate === "success" ? <p className="form-notice" role="status">Learner selected for this assessment. The selection has been recorded in the audit log.</p> : null}
          {query.candidate === "bulk_success" ? <p className="form-notice" role="status">{Number(query.count) || 0} learners selected for this assessment. Each selection was recorded in the audit log.</p> : null}
          {query.candidate === "already_selected" ? <p className="form-notice" role="status">This learner is already selected for this assessment.</p> : null}
          {query.candidate && query.candidate !== "success" && query.candidate !== "already_selected" && errors[query.candidate] ? <p className="form-alert" role="alert">{errors[query.candidate]}</p> : null}
          {query.result === "success" ? <p className="form-notice" role="status">Draft result saved and audited. The school submission has not been submitted.</p> : null}
          {query.submission === "success" ? <p className="form-notice" role="status">School results submitted. The revision is now immutable and awaiting council verification.</p> : null}
          {query.correction === "success" ? <p className="form-notice" role="status">A new editable correction revision has been created from the returned submission. The previously submitted revision remains unchanged.</p> : null}
          {query.error && errors[query.error] ? <p className="form-alert" role="alert">{errors[query.error]}</p> : null}

          <section className="workspace-section workspace-section--spaced" aria-labelledby="candidate-title">
            <div className="section-heading"><h2 id="candidate-title">Learner selection</h2><p>{result.candidates.length} selected</p></div>
            {result.canSelectCandidates ? (
              <>
                <p className="field-hint">Select learners from this school&apos;s active register and assign each to one of the grades accepted for this assessment. Already-selected learners are excluded. Selection closes when draft result intake begins.</p>
                <form className="inline-admin-form" method="get" role="search" aria-label="Search available assessment learners">
                  <label htmlFor="assessmentLearnerIdentifier">Search by learner name or identifier</label>
                  <input id="assessmentLearnerIdentifier" name="learnerIdentifier" maxLength={100} defaultValue={result.learnerIdentifier} placeholder="Enter a name or identifier" autoComplete="off" />
                  <button className="secondary-button" type="submit">Search</button>
                  {result.learnerIdentifier ? <Link className="text-button" href={"/workspace/schools/" + schoolId + "/assessments/" + assessmentId}>Clear search</Link> : null}
                </form>
                <p className="field-hint">Showing {result.learnerTotal === 0 ? 0 : (result.learnerPage - 1) * result.learnerPageSize + 1}–{Math.min(result.learnerPage * result.learnerPageSize, result.learnerTotal)} of {result.learnerTotal} available learners. Search matches learner names or the beginning of learner identifiers.</p>
                <p className="field-hint">Save the current page&apos;s learner selections before changing the search or page. Unsubmitted checkbox, grade and stream choices are not carried to another page.</p>
                {result.learners.length ? (
                    <form className="admin-form" action={selectLearnersForAssessment}>
                      <input type="hidden" name="schoolId" value={schoolId} />
                      <input type="hidden" name="assessmentId" value={assessmentId} />
                      <p className="field-hint">Select learners on this page, assign each a grade and optional class stream, then save this batch. You can move through the register in pages of 50 and repeat. The whole batch is checked before anything is added.</p>
                    <div className="table-scroll">
                      <table>
                        <thead><tr><th scope="col">Select</th><th scope="col">Learner identifier</th><th scope="col">Learner name</th><th scope="col">Assessment grade</th><th scope="col">Class stream</th></tr></thead>
                        <tbody>{result.learners.map((learner) => (
                          <tr key={learner.id}>
                            <td><input type="checkbox" name="learnerIds" value={learner.id} aria-label={"Select " + learner.displayName} /></td>
                            <td>{learner.learnerIdentifier}</td><th scope="row">{learner.displayName}</th>
                            <td>
                              <select name={"grade_" + learner.id} defaultValue="" aria-label={"Assessment grade for " + learner.displayName}>
                                <option value="">Choose grade</option>
                                {result.grades.map((grade) => <option key={grade.id} value={grade.id}>{grade.gradeLabel}</option>)}
                              </select>
                            </td>
                            <td>
                              <select name={"stream_" + learner.id} defaultValue="" aria-label={"Class stream for " + learner.displayName}>
                                <option value="">No stream</option>
                                {result.streams.map((stream) => <option key={stream.id} value={stream.id}>{stream.name}</option>)}
                              </select>
                            </td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                    {result.learnerPageCount > 1 ? (
                      <nav className="inline-admin-form" aria-label="Available assessment learner pages">
                        {result.learnerPage > 1 ? <Link className="secondary-button" href={"/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?" + new URLSearchParams({ ...(result.learnerIdentifier ? { learnerIdentifier: result.learnerIdentifier } : {}), learnerPage: String(result.learnerPage - 1) }).toString()}>Previous</Link> : <span className="muted-line">Previous</span>}
                        <span aria-current="page">Page {result.learnerPage} of {result.learnerPageCount}</span>
                        {result.learnerPage < result.learnerPageCount ? <Link className="secondary-button" href={"/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?" + new URLSearchParams({ ...(result.learnerIdentifier ? { learnerIdentifier: result.learnerIdentifier } : {}), learnerPage: String(result.learnerPage + 1) }).toString()}>Next</Link> : <span className="muted-line">Next</span>}
                      </nav>
                    ) : null}
                    <button className="primary-button" type="submit">Select chosen learners</button>
                    </form>
                ) : (
                  <p className="empty-state">{result.learnerIdentifier ? "No available learners match that identifier." : "No available learners remain to select. The register may be empty or all active learners may already be selected."} <Link href={"/workspace/schools/" + schoolId + "/learners"}>Review the school register</Link>.</p>
                )}
              </>
            ) : (
              <p className="empty-state">{result.submission ? "Candidate selection is locked because draft result intake has started." : "Candidate selection is available only while the assessment is OPEN, the school participation is accepted and the deadline has not passed."}</p>
            )}
            {result.candidates.length ? (
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Learner</th><th scope="col">Grade</th><th scope="col">Stream</th><th scope="col">Result completeness</th></tr></thead>
                  <tbody>{result.candidates.map((candidate) => <tr key={candidate.id}><th scope="row">{candidate.learnerName}</th><td>{candidate.gradeLabel}</td><td>{candidate.streamName ?? "—"}</td><td>{candidate.completenessState?.toLowerCase().replaceAll("_", " ") ?? "Not entered"}</td></tr>)}</tbody>
                </table>
              </div>
            ) : <p className="empty-state">No learners have been selected for this assessment yet.</p>}
          </section>

          <section className="workspace-section workspace-section--spaced" aria-labelledby="results-title">
            <div className="section-heading"><h2 id="results-title">Manual result intake</h2><p>{result.submission ? "Draft revision " + (result.submission.revisionNumber ?? "—") : "No draft started"}</p></div>
            {result.canEnterResults ? (
              <>
                <p className="field-hint">Enter results in a grade- and stream-scoped grid. Use Tab and Shift+Tab to move between cells. A recorded zero is different from missing, exempt and not assessed. Each save changes the draft only.</p>
                {marksGroups.length ? marksGroups.map((group) => {
                  const grade = result.grades.find((item) => item.id === group.gradeId);
                  if (!grade) return null;
                  const areas = grade.areas.filter((area) => group.candidates.every((candidate) => candidate.assignedAreaIds.includes(area.id)));
                  if (!areas.length) return null;
                  const rowsPerBatch = Math.max(1, Math.floor(200 / areas.length));
                  const batches = Array.from({ length: Math.ceil(group.candidates.length / rowsPerBatch) }, (_, index) =>
                    group.candidates.slice(index * rowsPerBatch, (index + 1) * rowsPerBatch)
                  );
                  return batches.map((candidates, index) => (
                    <SchoolMarksGrid
                      key={group.key + ":" + index}
                      schoolId={schoolId}
                      assessmentId={assessmentId}
                      participationId={result.participation.id}
                      gradeId={group.gradeId}
                      gradeLabel={group.gradeLabel}
                      streamId={group.streamId}
                      streamLabel={group.streamLabel}
                      areas={areas}
                      candidates={candidates}
                      batchLabel={batches.length > 1 ? "Batch " + (index + 1) + " of " + batches.length : "One batch"}
                    />
                  ));
                }) : <p className="empty-state">No learners have assigned learning areas available for manual entry. Check teaching assignments or learner selection.</p>}
              </>
            ) : (
              <p className="empty-state">{result.submission ? "The current submission or revision is not editable. Submitted revisions remain immutable." : "Result entry becomes available after learners are selected, while the assessment remains OPEN and before its closing time."}</p>
            )}
            {result.submission ? <p className="workspace-message workspace-message--subtle">Submission status: {result.submission.status.toLowerCase()}. Revision status: {(result.submission.revisionStatus ?? "unavailable").toLowerCase()}. Saving marks does not submit the school&apos;s results or release them to the council.</p> : null}
          </section>
          <section className="workspace-section workspace-section--spaced" aria-labelledby="workbook-import-title">
            <div className="section-heading"><h2 id="workbook-import-title">Excel workbook import</h2><p>{result.imports.length} recent batches</p></div>
            {result.canImportResults ? (
              <>
                <p className="field-hint">Upload a workbook, preview its worksheets, map learner identifiers and your assigned learning areas, then correct staged rows before merging your results into the school draft.</p>
                <SchoolWorkbookUpload schoolId={schoolId} assessmentId={assessmentId} />
              </>
            ) : (
              <p className="empty-state">Workbook import is available to school administrators and teachers with active learning-area assignments while the assessment is open. Teacher imports merge only assigned results and do not replace other teachers&apos; marks.</p>
            )}
            {result.imports.length ? (
              <div className="table-scroll"><table><thead><tr><th>Workbook</th><th>Status</th><th>Uploaded</th><th>Action</th></tr></thead>
                <tbody>{result.imports.map((item) => (
                  <tr key={item.id}><th scope="row">{item.originalName}</th><td>{item.status.toLowerCase().replaceAll("_", " ")}</td><td>{formatDate(item.createdAt)}</td>
                    <td><Link href={"/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + item.id}>Open import</Link></td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="empty-state">No workbook imports have been uploaded for this assessment.</p>}
          </section>

          <section className="workspace-section workspace-section--spaced" aria-labelledby="submit-results-title">
            <div className="section-heading"><h2 id="submit-results-title">School submission</h2><p>{result.submission ? "Revision " + (result.submission.revisionNumber ?? "—") : "Not started"}</p></div>
            {result.canSubmitResults ? (
              <form className="admin-form" action={submitSchoolAssessment}>
                <input type="hidden" name="schoolId" value={schoolId} />
                <input type="hidden" name="assessmentId" value={assessmentId} />
                <p className="form-help">Submitting freezes this revision and sends it to the council&apos;s verification queue. You will not be able to edit it unless the council returns it.</p>
                <button className="primary-button" type="submit">Submit completed results to council</button>
              </form>
            ) : result.submission?.status === "DRAFT" && result.submission.revisionStatus === "DRAFT" ? (
              <p className="empty-state">Submission is not ready. Select learners and complete every required learning-area result for each selected learner. Missing required results prevent submission.</p>
            ) : result.submission?.status === "RETURNED" && result.submission.revisionStatus === "SUBMITTED" ? (
              <form className="admin-form" action={startSchoolSubmissionCorrection}>
                <input type="hidden" name="schoolId" value={schoolId} />
                <input type="hidden" name="assessmentId" value={assessmentId} />
                <p className="form-help">The council returned revision {result.submission.revisionNumber ?? "—"}. Starting a correction creates a new draft copied from the immutable returned revision. Corrections must be started before the assessment closes.</p>
                <label htmlFor="correctionReason">Correction reason</label>
                <textarea id="correctionReason" name="reason" required minLength={10} maxLength={500} rows={3} placeholder="Describe the correction you will make" />
                <button className="primary-button" type="submit">Start correction revision</button>
              </form>
            ) : result.submission ? (
              <p className="empty-state">Current submission status: {result.submission.status.toLowerCase()}. Revision status: {(result.submission.revisionStatus ?? "unavailable").toLowerCase()}. This revision is not editable.</p>
            ) : (
              <p className="empty-state">No draft submission exists yet. Saving the first result starts a draft; submit becomes available after every selected learner has complete required results.</p>
            )}
          </section>
          <section className="workspace-message workspace-message--subtle">
            <h2>Submission boundary</h2>
            <p>Manual intake writes only to the current DRAFT revision. It does not submit, verify, approve, publish or expose results to council analytics. Workbook upload, import staging and batch commit remain separate workflows. Published data is not changed by these actions.</p>
          </section>
        </>
      )}
      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href={"/workspace/schools/" + schoolId}>Back to school workspace</Link></footer>
    </main>
  );
}
