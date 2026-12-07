import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSchoolPublishedResults } from "@/lib/schools/published-results";
import { signOut } from "@/app/actions/auth";

export const metadata: Metadata = { title: "Published assessment results" };
function formatDate(value: Date | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(value);
}
function mark(value: number | null): string { return value === null ? "—" : Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""); }

export default async function SchoolPublishedResultsPage({ params }: { params: Promise<{ schoolId: string; assessmentId: string }> }) {
  const { schoolId, assessmentId } = await params;
  const result = await getSchoolPublishedResults(schoolId, assessmentId);
  if (result.kind === "unauthenticated") redirect("/login");
  if (result.kind === "profile_missing") redirect("/workspace");
  if (result.kind === "forbidden" || result.kind === "not_found") notFound();

  return <main className="page-shell">
    <header className="topbar"><Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link><span className="product-label">Published results</span><form className="topbar-action" action={signOut}><button className="text-button" type="submit">Sign out</button></form></header>
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href={"/workspace/schools/" + schoolId}>School workspace</Link><span>/</span><span>Published results</span></nav>
    {result.kind === "unavailable" ? <section className="workspace-message workspace-message--error"><h1>Results unavailable</h1><p>Published assessment results could not be loaded. No result data has been displayed.</p></section>
      : result.kind === "not_published" ? <section className="page-heading"><p className="eyebrow">ASSESSMENT RESULTS</p><h1>Results are not published yet</h1><p className="intro">The council has not released the official results for this assessment. Results will appear here after publication.</p></section>
      : <>
        <section className="page-heading"><p className="eyebrow">OFFICIAL PUBLISHED RESULTS</p><h1>{result.assessmentTitle}</h1><p className="intro">{result.schoolName} · {result.periodLabel}</p><p className="table-secondary">Publication v{result.publicationVersion} · Published {formatDate(result.publishedAt)}</p></section>
        {result.teacherView ? <p className="workspace-message workspace-message--subtle">This view contains only the learning areas and class streams assigned to your teacher account. Candidate totals and school-wide rankings are not shown.</p> : <p className="workspace-message workspace-message--subtle">These results belong to this school only. Council-wide rankings and other schools’ candidate records are not displayed.</p>}
        {result.grades.length ? result.grades.map((grade) => <section className="workspace-section workspace-section--spaced" key={grade.gradeId}>
          <div className="section-heading"><h2>{grade.gradeLabel}</h2><p>{grade.candidates.length} candidates</p></div>
          <div className="table-scroll"><table>
            <thead><tr><th scope="col">Candidate</th><th scope="col">Candidate no.</th>{grade.areas.map((area) => <th scope="col" key={area.id} title={area.name}>{area.code.slice(0,3).toUpperCase()}</th>)}{!result.teacherView ? <th scope="col">Total</th> : null}</tr></thead>
            <tbody>{grade.candidates.map((candidate) => <tr key={candidate.id}><th scope="row">{candidate.learnerName}</th><td>{candidate.candidateNumber ?? "—"}</td>{grade.areas.map((area) => <td key={area.id}>{mark(candidate.marks[area.id] ?? null)}</td>)}{!result.teacherView ? <td>{mark(candidate.total)}</td> : null}</tr>)}</tbody>
          </table></div>
        </section>) : <p className="empty-state">There are no published candidates or assigned learning areas available in this view.</p>}
      </>}
    <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href={"/workspace/schools/" + schoolId}>Back to school workspace</Link></footer>
  </main>;
}
