import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCouncilWorkbookMappingWorkspace } from "@/lib/imports/council-workspace";
import { CouncilWorkbookMappingForm } from "./CouncilWorkbookMappingForm";

export const metadata: Metadata = { title: "Council workbook review" };

export default async function CouncilWorkbookImportPage({
  params, searchParams
}:{params:Promise<{councilId:string;assessmentId:string;batchId:string}>;searchParams:Promise<{error?:string}>}) {
  const [{councilId,assessmentId,batchId},query]=await Promise.all([params,searchParams]);
  const result=await getCouncilWorkbookMappingWorkspace(councilId,assessmentId,batchId);
  if(result.kind==="unauthenticated") redirect("/login");
  if(result.kind==="profile_missing") redirect("/workspace");
  if(result.kind==="forbidden"||result.kind==="not_found") notFound();
  if(result.kind==="unavailable") return <main className="page-shell"><h1>Workbook review unavailable</h1><p>The source workbook could not be loaded. No import was committed.</p></main>;
  const openIssues=result.batch.children.flatMap(child=>child.issues.filter(issue=>issue.status==="OPEN"));
  const issueMessages:Record<string,string>={
    invalid_mapping:"The worksheet mapping is invalid. Check the school, grade, row and column selections.",
    school_unavailable:"One or more mapped schools are no longer eligible for this assessment.",
    grade_not_enabled_for_school:"A mapped grade is not enabled for that participating school.",
    grade_has_no_learning_areas:"A mapped grade has no active learning areas.",
    required_area_unmapped:"Map every required learning area before staging.",
    learning_area_unavailable:"A mapped learning area is not active for this assessment grade.",
    duplicate_column_mapping:"A workbook column cannot be used for more than one field in the same worksheet.",
    mapped_header_missing:"A selected column has no header value in the configured header row.",
    no_data_rows:"No candidate result rows were found in the included worksheets.",
    row_limit:"The workbook exceeds the council import row limit.",
    cell_limit:"The mapped workbook exceeds the council import cell limit.",
    duplicate_sheet_mapping:"A worksheet can only be mapped once.",
    file_unavailable:"The source workbook could not be retrieved from private storage.",
    file_size_mismatch:"The stored workbook size did not match its recorded size.",
    staging_failed:"The workbook could not be staged. No school submission was changed."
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
      {query.error&&issueMessages[query.error]?<p className="form-alert" role="alert">{issueMessages[query.error]}</p>:null}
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
          {result.batch.children.map(child=>(
            <section className="workspace-section workspace-section--spaced" key={child.id}>
              <div className="section-heading"><h2>{child.schoolName}</h2><p>{child.stagedCount} source rows · {child.status.toLowerCase().replaceAll("_"," ")}</p></div>
              <div className="table-scroll"><table><thead><tr><th>Source row</th><th>Grade</th><th>Learner identifier</th><th>Learner name</th><th>Identity status</th></tr></thead><tbody>
                {child.stagedCandidates.map(row=><tr key={row.id}><td>{row.rowReference}</td><td>{row.gradeCode}</td><td>{row.learnerIdentifier||"Missing"}</td><td>{row.learnerName||"—"}</td><td>{row.identityStatus.toLowerCase().replaceAll("_"," ")}</td></tr>)}
              </tbody></table></div>
              {child.issues.length?<div className="table-scroll"><table><thead><tr><th>Source row</th><th>Issue</th><th>Severity</th><th>Resolution status</th></tr></thead><tbody>
                {child.issues.map(issue=><tr key={issue.id}><td>{issue.rowReference??"School/grade coverage"}</td><td><strong>{issue.code}</strong><span className="table-secondary">{issue.message}</span></td><td>{issue.severity.toLowerCase()}</td><td>{issue.status.toLowerCase()}</td></tr>)}
              </tbody></table></div>:<p className="empty-state">No validation issues recorded for this school.</p>}
            </section>
          ))}
          {result.batch.status==="NEEDS_REVIEW"?<p className="form-alert" role="alert">This workbook has unresolved validation issues. No school draft revisions have been created. Resolve the issues or reject this import and upload a corrected workbook.</p>
          :result.batch.status==="READY_TO_COMMIT"?<p className="form-notice" role="status">All mapped rows passed the current validation checks. The atomic multi-school commit step is the next implementation increment; no results have been committed yet.</p>
          :<p className="form-notice" role="status">This import is {result.batch.status.toLowerCase().replaceAll("_"," ")}. School submission states remain unchanged unless an audited commit record exists.</p>}
        </>
      )}
      <footer className="page-footer"><Link href={"/workspace/councils/"+councilId+"/assessments/"+assessmentId}>Back to assessment</Link></footer>
    </main>
  );
}
