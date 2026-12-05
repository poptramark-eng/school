import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCouncilWorkbookMappingWorkspace } from "@/lib/imports/council-workspace";
import { CouncilWorkbookMappingForm } from "./CouncilWorkbookMappingForm";
import { commitCouncilWorkbookImport, rejectCouncilWorkbookImport, resolveCouncilWorkbookRow } from "@/app/actions/council-imports";

export const metadata: Metadata = { title: "Council workbook review" };

export default async function CouncilWorkbookImportPage({
  params, searchParams
}:{params:Promise<{councilId:string;assessmentId:string;batchId:string}>;searchParams:Promise<{error?:string;staged?:string;committed?:string}>}) {
  const [{councilId,assessmentId,batchId},query]=await Promise.all([params,searchParams]);
  const result=await getCouncilWorkbookMappingWorkspace(councilId,assessmentId,batchId);
  if(result.kind==="unauthenticated") redirect("/login");
  if(result.kind==="profile_missing") redirect("/workspace");
  if(result.kind==="forbidden"||result.kind==="not_found") notFound();
  if(result.kind==="unavailable") return <main className="page-shell"><h1>Workbook review unavailable</h1><p>The source workbook could not be loaded. No import was committed.</p></main>;
  const openIssues=result.batch.children.flatMap(child=>child.issues.filter(issue=>issue.status==="OPEN"));
  const errorMessages:Record<string,string>={
    invalid_mapping:"The worksheet mapping is invalid. Check the school, grade, row and column selections.",
    school_unavailable:"One or more mapped schools are no longer eligible for this assessment.",
    grade_not_enabled_for_school:"A mapped grade is not enabled for that participating school.",
    school_grade_not_mapped:"Map every grade containing selected candidates for each included school.",
    grade_has_no_learning_areas:"A mapped grade has no active learning areas.",
    required_area_unmapped:"Map every required learning area before staging.",
    learning_area_unavailable:"A mapped learning area is not active for this assessment grade.",
    duplicate_column_mapping:"A workbook column cannot be used for more than one field in the same worksheet.",
    mapped_header_missing:"A selected column has no header value in the configured header row.",
    no_data_rows:"No candidate result rows were found in the included worksheets.",
    row_limit:"The workbook exceeds the council import row limit.",
    cell_limit:"The mapped workbook exceeds the council import cell limit.",
    duplicate_sheet_mapping:"A worksheet can only be mapped once.",
    sheet_classification_required:"Classify every visible worksheet exactly once as included or ignored before staging.",
    file_unavailable:"The source workbook could not be retrieved from private storage.",
    file_size_mismatch:"The stored workbook size did not match its recorded size.",
    candidate_already_matched:"This candidate is already matched to another source row in this council workbook. Ignore or resolve that row first.",
    resolution_reason_required:"Enter a reason of at least 10 characters for this reconciliation decision.",
    rejection_reason_required:"Enter a rejection reason of at least 10 characters.",
    match_not_allowed:"This row is already matched or explicitly ignored and cannot be matched again.",
    candidate_unavailable:"The selected candidate does not belong to this school and grade.",
    batch_unavailable:"The import is no longer available for this action.",
    validation_issues:"Open validation errors still block commit.",
    candidate_coverage:"Every selected candidate must have exactly one reconciled source row.",
    required_results_incomplete:"Required learning-area results are missing or invalid.",
    submission_locked:"At least one school already has a non-empty or locked submission revision.",
    cross_school_duplicate_candidate:"A learner cannot be committed to more than one school in the same council workbook.",
    staging_failed:"The workbook could not be staged. No school submission was changed.",
    reconciliation_failed:"The source row could not be reconciled. Refresh and try again.",
    commit_failed:"The atomic multi-school commit failed. No partial school commits were retained."
  };
  return (
    <main className="page-shell">
      <header className="topbar"><Link className="wordmark" href="/">SOFTFLIX</Link><span className="product-label">Council workbook review</span></header>
      <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span>/</span><Link href={"/workspace/councils/"+councilId}>Council</Link><span>/</span><Link href={"/workspace/councils/"+councilId+"/assessments/"+assessmentId}>{result.assessment.title}</Link><span>/</span><span>Workbook review</span></nav>
      <section className="page-heading"><p className="eyebrow">COUNCIL IMPORT · RECONCILIATION</p><h1>{result.batch.originalName}</h1><p className="intro">The original workbook remains private and immutable. Each selected worksheet is mapped to one participating school and grade; source rows and cells are retained for traceability.</p></section>
      <section className="workspace-section"><div className="section-heading"><h2>Import record</h2><span className="status-pill">{result.batch.status.toLowerCase().replaceAll("_"," ")}</span></div>
        <div className="table-scroll"><table className="overview-table"><tbody>
          <tr><th scope="row">Assessment</th><td>{result.assessment.title} · {result.assessment.periodLabel}</td></tr>
          <tr><th scope="row">Uploaded</th><td>{result.batch.createdAt.toLocaleString("en-KE",{timeZone:"Africa/Nairobi"})}</td></tr>
          <tr><th scope="row">File size</th><td>{(Number(result.batch.byteSize)/1024/1024).toFixed(2)} MiB</td></tr>
          <tr><th scope="row">Worksheets</th><td>{result.sheets.length}</td></tr>
          <tr><th scope="row">School batches</th><td>{result.batch.children.length}</td></tr>
          <tr><th scope="row">Open issues</th><td>{openIssues.length}</td></tr>
        </tbody></table></div>
      </section>
      {query.error&&errorMessages[query.error]?<p className="form-alert" role="alert">{errorMessages[query.error]}</p>:null}
      {query.staged==="1"?<p className="form-notice" role="status">The workbook was staged. Review each school batch and resolve every blocking issue before committing.</p>:null}
      {query.committed==="1"?<p className="form-notice" role="status">The workbook was committed atomically. Each participating school now has a DRAFT revision. Schools must review and submit their own revisions; council verification and acceptance remain separate.</p>:null}
      {result.batch.status==="RECEIVED"?(
        <section className="workspace-section workspace-section--spaced"><div className="section-heading"><h2>Classify and map worksheets</h2><p>Explicit mapping required</p></div>
          {result.schools.length?<CouncilWorkbookMappingForm councilId={councilId} assessmentId={assessmentId} batchId={batchId} sheets={result.sheets} schools={result.schools}/>
          :<p className="form-alert" role="alert">No eligible participating schools with configured grades are available for this assessment.</p>}
        </section>
      ):(
        <>
          <section className="workspace-section workspace-section--spaced"><div className="section-heading"><h2>School reconciliation</h2><p>School-scoped child batches</p></div>
            <div className="table-scroll"><table><thead><tr><th>School</th><th>Staged rows</th><th>Open issues</th><th>Status</th></tr></thead><tbody>
              {result.batch.children.map(child=><tr key={child.id}><th scope="row">{child.schoolName}</th><td>{child.stagedCount}</td><td>{child.issues.filter(issue=>issue.status==="OPEN").length}</td><td>{child.status.toLowerCase().replaceAll("_"," ")}</td></tr>)}
            </tbody></table></div>
          </section>
          {result.batch.children.map(child=>{
            const school=result.schools.find(item=>item.participationId===child.participationId);
            return <section className="workspace-section workspace-section--spaced" key={child.id}>
              <div className="section-heading"><h2>{child.schoolName}</h2><p>{child.stagedCount} source rows · {child.status.toLowerCase().replaceAll("_"," ")}</p></div>
              <div className="table-scroll"><table><thead><tr><th>Source row</th><th>Grade</th><th>Learner identifier</th><th>Learner name</th><th>Identity status</th><th>Resolution</th></tr></thead><tbody>
                {child.stagedCandidates.map(row=>{
                  const candidates=(school?.candidates??[]).filter(candidate=>candidate.gradeCode===row.gradeCode);
                  const canResolve=!["MATCHED","IGNORED_DUPLICATE"].includes(row.identityStatus);
                  return <tr key={row.id}><td>{row.rowReference}</td><td>{row.gradeCode}</td><td>{row.learnerIdentifier||"Missing"}</td><td>{row.learnerName||"—"}</td><td>{row.identityStatus.toLowerCase().replaceAll("_"," ")}</td><td>
                    {canResolve?<div className="inline-admin-form">
                      {row.identityStatus!=="IGNORED_DUPLICATE"?<form action={resolveCouncilWorkbookRow}>
                        <input type="hidden" name="councilId" value={councilId}/><input type="hidden" name="assessmentId" value={assessmentId}/><input type="hidden" name="batchId" value={batchId}/><input type="hidden" name="childBatchId" value={child.id}/><input type="hidden" name="stagedCandidateId" value={row.id}/><input type="hidden" name="action" value="MATCH"/>
                        <select name="candidateId" defaultValue="" required><option value="">Match to selected candidate</option>{candidates.map(candidate=><option key={candidate.id} value={candidate.id}>{candidate.learnerIdentifier} · {candidate.displayName}</option>)}</select>
                        <input name="reason" aria-label="Reason for matching" placeholder="Reason (min. 10 characters)" minLength={10} maxLength={500} required/>
                        <button className="secondary-button" type="submit">Match</button>
                      </form>:null}
                      {row.identityStatus!=="IGNORED_DUPLICATE"?<form action={resolveCouncilWorkbookRow}>
                        <input type="hidden" name="councilId" value={councilId}/><input type="hidden" name="assessmentId" value={assessmentId}/><input type="hidden" name="batchId" value={batchId}/><input type="hidden" name="childBatchId" value={child.id}/><input type="hidden" name="stagedCandidateId" value={row.id}/><input type="hidden" name="action" value="IGNORE"/>
                        <input name="reason" aria-label="Reason for ignoring source row" placeholder="Reason (min. 10 characters)" minLength={10} maxLength={500} required/>
                        <button className="text-button" type="submit">Ignore source row</button>
                      </form>:<span>Ignored with audit reason</span>}
                    </div>:<span>—</span>}
                  </td></tr>;
                })}
              </tbody></table></div>
              {child.issues.length?<div className="table-scroll"><table><thead><tr><th>Source row</th><th>Issue</th><th>Severity</th><th>Resolution status</th></tr></thead><tbody>
                {child.issues.map(issue=><tr key={issue.id}><td>{issue.rowReference??"School/grade coverage"}</td><td><strong>{issue.code}</strong><span className="table-secondary">{issue.message}</span></td><td>{issue.severity.toLowerCase()}</td><td>{issue.status.toLowerCase()}</td></tr>)}
              </tbody></table></div>:<p className="empty-state">No validation issues recorded for this school.</p>}
            </section>;
          })}
          {result.batch.status==="NEEDS_REVIEW"?<p className="form-alert" role="alert">Unresolved validation issues block commit. Identity mismatches and duplicate rows can be reconciled above. Missing candidates or invalid marks require a corrected workbook: reject this import and upload the corrected source.</p>
          :result.batch.status==="READY_TO_COMMIT"?<section className="workspace-section workspace-section--spaced"><p className="form-notice" role="status">All current validation checks passed. Commit creates a DRAFT revision for each school in one database transaction. It does not submit or accept any school results.</p><form action={commitCouncilWorkbookImport}><input type="hidden" name="councilId" value={councilId}/><input type="hidden" name="assessmentId" value={assessmentId}/><input type="hidden" name="batchId" value={batchId}/><button className="primary-button" type="submit">Commit all school drafts atomically</button></form></section>
          :result.batch.status==="COMMITTED"?<p className="form-notice" role="status">All school draft revisions were committed atomically. Each school must review and submit its own revision before council verification and acceptance.</p>
          :<p className="form-alert" role="alert">This import is {result.batch.status.toLowerCase().replaceAll("_"," ")}.</p>}
        </>
      )}
      {["RECEIVED","NEEDS_REVIEW","READY_TO_COMMIT"].includes(result.batch.status)?<section className="workspace-section workspace-section--spaced"><form action={rejectCouncilWorkbookImport}><input type="hidden" name="councilId" value={councilId}/><input type="hidden" name="assessmentId" value={assessmentId}/><input type="hidden" name="batchId" value={batchId}/><p className="form-help">Rejecting this import preserves the source file and audit history, marks its child batches as rejected, and allows a corrected workbook to be uploaded. It does not change school submissions.</p><label htmlFor="reject-reason">Reason for rejection</label><input id="reject-reason" name="reason" minLength={10} maxLength={500} placeholder="Explain why this workbook is being rejected" required/><button className="text-button" type="submit">Reject this workbook import</button></form></section>:null}
      <footer className="page-footer"><Link href={"/workspace/councils/"+councilId+"/assessments/"+assessmentId}>Back to assessment</Link></footer>
    </main>
  );
}
