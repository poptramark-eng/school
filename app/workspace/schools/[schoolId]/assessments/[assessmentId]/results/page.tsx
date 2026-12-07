import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSchoolPublishedResults } from "@/lib/schools/published-results";
import { signOut } from "@/app/actions/auth";
import SchoolPublishedResultsView from "./SchoolPublishedResultsView";

export const metadata: Metadata = { title: "Published assessment results" };
function formatDate(value: Date | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(value);
}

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
        {result.grades.length ? <SchoolPublishedResultsView grades={result.grades} teacherView={result.teacherView} /> : <p className="empty-state">There are no published candidates or assigned learning areas available in this view.</p>}
      </>}
    <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href={"/workspace/schools/" + schoolId}>Back to school workspace</Link></footer>
  </main>;
}
