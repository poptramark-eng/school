import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCouncilAssessmentWorkspace } from "@/lib/assessments/server";
import { CouncilWorkbookUploadForm } from "./CouncilWorkbookUploadForm";

export const metadata: Metadata = { title: "Council workbook import" };

export default async function NewCouncilWorkbookImportPage({params}:{params:Promise<{councilId:string;assessmentId:string}>}) {
  const {councilId,assessmentId}=await params;
  const result=await getCouncilAssessmentWorkspace(councilId,assessmentId);
  if(result.kind==="unauthenticated") redirect("/login");
  if(result.kind==="profile_missing") redirect("/workspace");
  if(result.kind==="forbidden"||result.kind==="not_found") notFound();
  if(result.kind==="unavailable") return <main className="page-shell"><h1>Workbook import unavailable</h1><p>The council assessment could not be loaded.</p></main>;
  if(!result.canImportWorkbooks) notFound();
  const open=result.assessment.status==="OPEN" && !!result.assessment.closesAt && result.assessment.closesAt>new Date();
  return (
    <main className="page-shell">
      <header className="topbar"><Link className="wordmark" href="/">SOFTFLIX</Link><span className="product-label">Council workbook intake</span></header>
      <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span>/</span><Link href={"/workspace/councils/"+councilId}>{result.council.name}</Link><span>/</span><Link href={"/workspace/councils/"+councilId+"/assessments/"+assessmentId}>{result.assessment.title}</Link><span>/</span><span>Workbook import</span></nav>
      <section className="page-heading"><p className="eyebrow">COUNCIL ASSESSMENT INTAKE</p><h1>Upload consolidated workbook</h1><p className="intro">Upload one council workbook containing results for multiple participating schools. The workbook will be preserved as source evidence before any worksheet is mapped or reconciled.</p></section>
      <section className="workspace-section">
        <div className="section-heading"><h2>Assessment context</h2><span className="status-pill">{result.assessment.status.toLowerCase().replaceAll("_"," ")}</span></div>
        <div className="table-scroll"><table className="overview-table"><tbody>
          <tr><th scope="row">Council</th><td>{result.council.name}</td></tr>
          <tr><th scope="row">Assessment</th><td>{result.assessment.title}</td></tr>
          <tr><th scope="row">Period</th><td>{result.assessment.periodLabel}</td></tr>
          <tr><th scope="row">Participating schools</th><td>{result.assessment.participations.length}</td></tr>
          <tr><th scope="row">Assessment grades</th><td>{result.assessment.grades.map(g=>g.gradeLabel).join(", ")||"None configured"}</td></tr>
        </tbody></table></div>
      </section>
      {open ? <section className="workspace-section workspace-section--spaced"><div className="section-heading"><h2>Workbook source</h2><p>Private XLSX · 8 MiB maximum</p></div><CouncilWorkbookUploadForm councilId={councilId} assessmentId={assessmentId}/></section>
      : <p className="form-alert" role="alert">This assessment is not open for submissions or its closing time has passed. Council workbook intake is unavailable.</p>}
      <footer className="page-footer"><Link href={"/workspace/councils/"+councilId+"/assessments/"+assessmentId}>Back to assessment</Link></footer>
    </main>
  );
}
