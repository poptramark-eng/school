import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSchoolImportWorkspace } from "@/lib/imports/workspace";
import { WorkbookMappingForm } from "./WorkbookMappingForm";
import { commitSchoolWorkbookImport, correctSchoolWorkbookResult, resolveSchoolWorkbookCandidate } from "@/app/actions/school-imports";

export const metadata: Metadata = { title: "Workbook import review" };

const errorMessages: Record<string, string> = {
  invalid_mapping: "Complete a valid worksheet mapping before staging.",
  forbidden: "Your school membership does not permit this import action.",
  batch_unavailable: "This import batch is no longer available for staging.",
  file_unavailable: "The private source workbook could not be read.",
  file_size_mismatch: "The stored workbook size does not match its verified upload record.",
  sheet_unavailable: "A selected worksheet is unavailable or hidden.",
  row_limit: "The workbook exceeds the 1,000-row staging limit for one import batch.",
  cell_limit: "The mapped workbook exceeds the 30,000 result-cell staging limit. Remove unused mapped columns or reduce the selected rows before retrying.",
  grade_unavailable: "A selected grade is no longer available to this school assessment.",
  no_learning_areas: "The selected grade has no active learning areas configured.",
  required_area_unmapped: "Map every required learning area before staging.",
  area_unavailable: "A mapped learning area does not belong to the selected grade.",
  duplicate_column_mapping: "A workbook column is mapped more than once. Use a distinct column for each field.",
  header_row_unavailable: "The selected header row could not be found.",
  mapped_header_missing: "A mapped column has no header value in the selected header row.",
  no_selected_candidates: "There are no selected learners in your assigned learning areas or class streams for this assessment.",
  no_assigned_learning_areas: "No active learning areas are assigned to your account for the selected grade.",
  no_selected_candidates_for_grade: "A worksheet is mapped to a grade with no selected learners.",
  duplicate_sheet_or_grade: "Map each worksheet and grade only once per import batch.",
  no_data_rows: "No data rows were found below the selected header.",
  staging_failed: "The workbook could not be staged. No draft results were changed.",
  ambiguous_name: "More than one selected learner has this name and gender. Choose the correct learner from the list before continuing.",
  gender_mismatch: "The workbook gender differs from the learner register. Confirm the correct learner before importing.",
  candidate_unavailable: "Choose a learner already selected for this assessment and grade.",
  candidate_already_matched: "That learner is already matched to another workbook row.",
  result_unavailable: "The staged result is no longer available for correction.",
  invalid_mark: "Enter a valid mark or a supported non-numeric state.",
  validation_issues: "Resolve all blocking issues before committing the workbook.",
  candidate_coverage: "Every selected learner must appear exactly once in the staged import.",
  duplicate_candidate: "A selected learner is mapped more than once. Resolve duplicate rows.",
  required_results_incomplete: "Complete every required learning-area result before committing.",
  submission_locked: "The school submission is no longer editable, or a school administrator must resolve the existing draft before importing a complete school workbook.",
  existing_result_conflict: "One or more assigned learning-area results already contain marks. This import was not committed so existing results cannot be overwritten. Review the current draft first.",
  batch_not_ready: "This import batch is not ready to commit.",
  commit_failed: "The workbook could not be committed. The draft revision was not partially changed."
};

function dateLabel(value: Date) {
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(value);
}

export default async function SchoolImportPage({
  params, searchParams
}: {
  params: Promise<{ schoolId: string; assessmentId: string; batchId: string }>;
  searchParams: Promise<{ error?: string; committed?: string }>;
}) {
  const [{ schoolId, assessmentId, batchId }, query] = await Promise.all([params, searchParams]);
  const result = await getSchoolImportWorkspace(schoolId, assessmentId, batchId);
  if (result.kind !== "ready" && result.kind !== "unavailable") {
    if (result.kind === "unauthenticated") redirect("/login");
    if (result.kind === "profile_missing") redirect("/workspace");
    notFound();
  }
  const base = "/workspace/schools/" + schoolId + "/assessments/" + assessmentId;
  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Workbook import</span>
      </header>
      {result.kind === "unavailable" ? (
        <section className="workspace-message workspace-message--error" role="alert"><h1>Import unavailable</h1><p>The workbook or assessment records could not be loaded.</p></section>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span>/</span><Link href={base}>{result.assessment.title}</Link><span>/</span><span>Workbook import</span></nav>
          <section className="page-heading">
            <p className="eyebrow">SCHOOL RESULT INTAKE</p>
            <h1>Workbook import</h1>
            <p className="intro">{result.school.name} · {result.batch.originalName}</p>
          </section>
          <section className="workspace-section">
            <div className="table-scroll"><table className="overview-table"><tbody>
              <tr><th scope="row">Batch status</th><td>{result.batch.status.toLowerCase().replaceAll("_", " ")}</td></tr>
              <tr><th scope="row">Uploaded</th><td>{dateLabel(result.batch.createdAt)}</td></tr>
              <tr><th scope="row">File size</th><td>{(Number(result.batch.byteSize) / 1024).toFixed(1)} KiB</td></tr>
              <tr><th scope="row">Worksheets</th><td>{result.batch.sheetCount}</td></tr>
            </tbody></table></div>
          </section>
          {query.committed === "1" ? <p className="form-notice" role="status">Workbook results were imported atomically into the school draft revision. The school submission remains a draft and must still pass the existing submission readiness checks.</p> : null}
          {query.error ? <p className="form-alert" role="alert">{errorMessages[query.error] ?? "The requested import operation could not be completed."}</p> : null}

          {result.batch.status === "RECEIVED" ? (
            <>
              <section className="workspace-section workspace-section--spaced">
                <h2>Worksheet preview and mapping</h2>
                <p className="field-hint">Choose the worksheet and grade for each sheet containing results. Map the learner identifier and each configured learning area. A single import batch can include several grade worksheets and will commit as one operation.</p>
              </section>
              <WorkbookMappingForm schoolId={schoolId} assessmentId={assessmentId} batchId={batchId} sheets={result.sheets} grades={result.grades} />
            </>
          ) : (
            <>
              <section className="workspace-section workspace-section--spaced">
                <div className="section-heading"><h2>Staged learner rows</h2><p>{result.stagedCandidates.length} rows</p></div>
                <p className="field-hint">Learner identity and marks are staged separately from the current draft revision. Only your assigned learning areas and class streams are included. Correct every blocking issue before committing.</p>
                <div className="table-scroll"><table><thead><tr><th>Source row</th><th>Learner identifier</th><th>Learner name</th><th>Gender</th><th>Grade</th><th>Identity</th><th>Correction</th></tr></thead>
                  <tbody>{result.stagedCandidates.map((candidate) => (
                    <tr key={candidate.id}>
                      <td>{candidate.rowReference}</td><td>{candidate.learnerIdentifier || "—"}</td><td>{candidate.learnerName || "—"}</td><td>{candidate.genderCode || "—"}</td><td>{candidate.gradeCode}</td><td>{candidate.identityStatus === "MATCHED" && candidate.matchMethod ? (candidate.matchMethod === "NAME_AND_GENDER" ? "matched by name + gender" : candidate.matchMethod === "NAME" ? "matched by name" : "matched by identifier") : candidate.identityStatus.toLowerCase().replaceAll("_", " ")}</td>
                      <td>
                        {candidate.identityStatus !== "MATCHED" && candidate.identityStatus !== "IGNORED_DUPLICATE" && result.batch.status === "NEEDS_REVIEW" ? (
                          <div className="admin-form">
                            <form action={resolveSchoolWorkbookCandidate}>
                              <input type="hidden" name="schoolId" value={schoolId}/><input type="hidden" name="assessmentId" value={assessmentId}/>
                              <input type="hidden" name="batchId" value={batchId}/><input type="hidden" name="stagedCandidateId" value={candidate.id}/>
                              <select name="candidateId" defaultValue="" required aria-label={"Match " + (candidate.learnerName || candidate.learnerIdentifier || "source row") + " to selected learner"}>
                                <option value="">Match selected learner…</option>
                                {result.candidates.filter((item) => item.gradeCode === candidate.gradeCode).map((item) => <option key={item.id} value={item.id}>{item.learnerIdentifier} — {item.displayName}{item.genderCode ? " (" + item.genderCode + ")" : ""}</option>)}
                              </select>
                              <button className="secondary-button" type="submit" name="action" value="MATCH">Confirm match</button>
                            </form>
                            <form action={resolveSchoolWorkbookCandidate}>
                              <input type="hidden" name="schoolId" value={schoolId}/><input type="hidden" name="assessmentId" value={assessmentId}/>
                              <input type="hidden" name="batchId" value={batchId}/><input type="hidden" name="stagedCandidateId" value={candidate.id}/>
                              <button className="text-button" type="submit" name="action" value="IGNORE">Ignore this source row</button>
                            </form>
                          </div>
                        ) : candidate.identityStatus === "IGNORED_DUPLICATE" ? "Ignored" : "Matched"}
                      </td>
                    </tr>
                  ))}</tbody>
                </table></div>
              </section>

              <section className="workspace-section workspace-section--spaced">
                <h2>Staged learning-area results</h2>
                <div className="table-scroll"><table><thead><tr><th>Source row</th><th>Learner</th><th>Learning area</th><th>Maximum</th><th>State</th><th>Mark</th><th>Correction</th></tr></thead>
                  <tbody>{result.stagedCandidates.filter((candidate) => candidate.identityStatus !== "IGNORED_DUPLICATE").flatMap((candidate) => candidate.results.map((item) => (
                    <tr key={item.id}>
                      <td>{candidate.rowReference}</td><td>{candidate.learnerName || candidate.learnerIdentifier || "Manual correction"}</td><td>{item.areaName}{item.required ? <span className="table-secondary">Required</span> : null}</td>
                      <td>{item.maxMark}</td><td>{item.markState.toLowerCase().replaceAll("_", " ")}</td><td>{item.numericMark ?? "—"}</td>
                      <td>{result.batch.status === "NEEDS_REVIEW" ? (
                        <form className="inline-result-form" action={correctSchoolWorkbookResult}>
                          <input type="hidden" name="schoolId" value={schoolId}/><input type="hidden" name="assessmentId" value={assessmentId}/>
                          <input type="hidden" name="batchId" value={batchId}/><input type="hidden" name="stagedResultId" value={item.id}/>
                          <select name="markState" defaultValue={item.markState === "INVALID" ? "MISSING" : item.markState}>
                            <option value="RECORDED">Recorded</option><option value="MISSING">Missing</option><option value="EXEMPT">Exempt</option><option value="NOT_ASSESSED">Not assessed</option>
                          </select>
                          <input name="numericMark" type="number" min="0" max={item.maxMark} step="0.001" defaultValue={item.numericMark ?? ""} placeholder="Mark" aria-label={"Correct " + item.areaName}/>
                          <button className="secondary-button" type="submit">Save correction</button>
                        </form>
                      ) : "—"}</td>
                    </tr>
                  )))}</tbody>
                </table></div>
              </section>

              <section className="workspace-section workspace-section--spaced">
                <div className="section-heading"><h2>Validation issues</h2><p>{result.issues.filter((item) => item.status === "OPEN" && item.severity === "ERROR").length} open errors</p></div>
                {result.issues.length ? <div className="table-scroll"><table><thead><tr><th>Source row</th><th>Code</th><th>Severity</th><th>Issue</th><th>Status</th></tr></thead>
                  <tbody>{result.issues.map((issue) => <tr key={issue.id}><td>{issue.rowReference ?? "Workbook"}</td><td>{issue.code}</td><td>{issue.severity.toLowerCase()}</td><td>{issue.message}</td><td>{issue.status.toLowerCase()}</td></tr>)}</tbody>
                </table></div> : <p className="empty-state">No validation issues remain.</p>}
              </section>

              {result.canCommit ? (
                <section className="workspace-section workspace-section--spaced">
                  <h2>Commit to school draft</h2>
                  <p className="form-help">This action creates or fills the current DRAFT revision in one database transaction. It does not submit the school results or publish them to the council.</p>
                  <form action={commitSchoolWorkbookImport}>
                    <input type="hidden" name="schoolId" value={schoolId}/><input type="hidden" name="assessmentId" value={assessmentId}/>
                    <input type="hidden" name="batchId" value={batchId}/>
                    <button className="primary-button" type="submit">Commit validated results to draft revision</button>
                  </form>
                </section>
              ) : result.batch.status === "COMMITTED" ? (
                <p className="workspace-message workspace-message--subtle">This batch has been committed. The imported revision remains a school draft until the existing school submission workflow is completed.</p>
              ) : (
                <p className="empty-state">Commit becomes available after every selected learner is matched exactly once and all required results are valid.</p>
              )}
            </>
          )}
          <footer className="page-footer"><Link href={base}>Back to school assessment</Link></footer>
        </>
      )}
    </main>
  );
}
