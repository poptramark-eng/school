import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

export const metadata: Metadata = { title: "Council workbook review" };

export default async function CouncilWorkbookImportPage({params}:{params:Promise<{councilId:string;assessmentId:string;batchId:string}>}) {
  const {councilId,assessmentId,batchId}=await params;
  const supabase=await createSupabaseServerClient();
  const identity=await supabase.auth.getUser();
  if(identity.error||!identity.data.user) redirect("/login");
  const prisma=createApplicationPrisma();
  try {
    const profile=await findAccessProfile(prisma,identity.data.user.id);
    if(!profile) redirect("/workspace");
    const context=resolveAccessContext(toAccessUser(profile),{type:"COUNCIL",councilId});
    if(!context||!hasPermission(context,"council.assessments.workbooks.import")) notFound();
    const batch=await prisma.importBatch.findFirst({
      where:{id:batchId,assessmentId,batchKind:"COUNCIL_WORKBOOK",assessment:{councilId}},
      include:{sourceFile:true,sheets:{orderBy:{sheetIndex:"asc"}},childBatches:{select:{id:true,assessmentSchoolId:true,status:true}}}
    });
    if(!batch) notFound();
    const open=batch.status==="RECEIVED";
    return (
      <main className="page-shell">
        <header className="topbar"><Link className="wordmark" href="/">SOFTFLIX</Link><span className="product-label">Council workbook review</span></header>
        <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span>/</span><Link href={"/workspace/councils/"+councilId}>Council</Link><span>/</span><Link href={"/workspace/councils/"+councilId+"/assessments/"+assessmentId}>{batch.assessment.title}</Link><span>/</span><span>Workbook review</span></nav>
        <section className="page-heading"><p className="eyebrow">COUNCIL IMPORT · SOURCE INVENTORY</p><h1>{batch.sourceFile.originalName}</h1><p className="intro">The source workbook is stored privately. This review records worksheet inventory only; no school results have been staged or committed.</p></section>
        <section className="workspace-section"><div className="section-heading"><h2>Import record</h2><span className="status-pill">{batch.status.toLowerCase().replaceAll("_"," ")}</span></div>
          <div className="table-scroll"><table className="overview-table"><tbody>
            <tr><th scope="row">Assessment</th><td>{batch.assessment.title}</td></tr>
            <tr><th scope="row">Uploaded</th><td>{batch.createdAt.toLocaleString("en-KE",{timeZone:"Africa/Nairobi"})}</td></tr>
            <tr><th scope="row">File size</th><td>{(Number(batch.sourceFile.byteSize)/1024/1024).toFixed(2)} MiB</td></tr>
            <tr><th scope="row">SHA-256</th><td><code>{batch.sourceFile.sha256}</code></td></tr>
            <tr><th scope="row">Worksheets</th><td>{batch.sheets.length}</td></tr>
            <tr><th scope="row">School batches</th><td>{batch.childBatches.length}</td></tr>
          </tbody></table></div>
        </section>
        <section className="workspace-section workspace-section--spaced"><div className="section-heading"><h2>Worksheet inventory</h2><p>Unmapped until explicit classification</p></div>
          <div className="table-scroll"><table><thead><tr><th>Index</th><th>Worksheet</th><th>Visibility</th><th>Rows detected</th><th>Classification</th></tr></thead><tbody>
            {batch.sheets.map(sheet=>{const meta=sheet.dimensions&&typeof sheet.dimensions==="object"&&!Array.isArray(sheet.dimensions)?sheet.dimensions as {hidden?:boolean;rowCount?:number}:{};return <tr key={sheet.id}><th scope="row">{sheet.sheetIndex+1}</th><td>{sheet.sheetName}</td><td>{meta.hidden?"Hidden":"Visible"}</td><td>{meta.rowCount??"—"}</td><td>Not yet mapped</td></tr>;})}
          </tbody></table></div>
        </section>
        {open?<p className="form-notice" role="status">Upload complete. Worksheet mapping and reconciliation are the next implementation increment. This batch cannot be committed in its current state.</p>:<p className="form-alert" role="alert">This batch is not in a mappable state.</p>}
        <footer className="page-footer"><Link href={"/workspace/councils/"+councilId+"/assessments/"+assessmentId}>Back to assessment</Link></footer>
      </main>
    );
  } finally {await prisma.$disconnect().catch(()=>undefined);}
}
