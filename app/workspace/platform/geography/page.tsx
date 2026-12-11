import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { GeographyImportForm } from "@/app/workspace/platform/geography/GeographyImportForm";
import { getPlatformGeographyWorkspace } from "@/lib/authz/platform";

export const metadata: Metadata = { title: "Administrative geography" };

const levels = [
  ["REGION", "Region"], ["COUNTY", "County"], ["SUBCOUNTY", "Subcounty"], ["ZONE", "Zone"], ["CLUSTER", "Cluster"]
] as const;

export default async function PlatformGeographyPage({ searchParams }: { searchParams: Promise<{ page?: string; search?: string }> }) {
  const query = await searchParams;
  const result = await getPlatformGeographyWorkspace({ page: query.page, search: query.search });
  if (result.kind === "unauthenticated") redirect("/login");
  if (result.kind === "forbidden") notFound();

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Administrative geography</span>
        <form className="topbar-action" action={signOut}><button className="text-button" type="submit">Sign out</button></form>
      </header>
      {result.kind === "unavailable" ? (
        <>
          <section className="page-heading"><p className="eyebrow">PLATFORM ADMINISTRATION</p><h1>Geography workspace unavailable</h1><p className="intro">Geography records could not be loaded. No administrative data has been displayed.</p></section>
          <section className="workspace-message workspace-message--error" role="alert"><h2>Application data unavailable</h2><p>Check the database connection and try again.</p></section>
        </>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span aria-hidden="true">/</span><Link href="/workspace/platform">Platform administration</Link><span aria-hidden="true">/</span><span>Administrative geography</span></nav>
          <section className="page-heading"><p className="eyebrow">PLATFORM ADMINISTRATION</p><h1>Administrative geography</h1><p className="intro">Maintain the shared Region → County → Subcounty → Zone → Cluster hierarchy and each school&apos;s effective-dated location. Changes affect future assessment snapshots only; previously captured snapshots remain unchanged.</p></section>

          <section className="workspace-section" aria-labelledby="coverage-title">
            <div className="section-heading"><h2 id="coverage-title">Current school coverage</h2><p>Active schools and assignments effective now</p></div>
            <div className="table-scroll"><table><thead><tr><th scope="col">Measure</th><th scope="col">Schools / nodes</th></tr></thead><tbody>
              <tr><th scope="row">Active schools</th><td>{result.schoolCount.toLocaleString("en-KE")}</td></tr>
              <tr><th scope="row">Complete five-level assignments</th><td>{result.fullyAssignedSchoolCount.toLocaleString("en-KE")}</td></tr>
              <tr><th scope="row">Partial assignments</th><td>{result.partiallyAssignedSchoolCount.toLocaleString("en-KE")}</td></tr>
              <tr><th scope="row">Invalid parent hierarchy</th><td>{result.invalidAssignedSchoolCount.toLocaleString("en-KE")}</td></tr>
              <tr><th scope="row">No current assignment</th><td>{result.unassignedSchoolCount.toLocaleString("en-KE")}</td></tr>
            </tbody></table></div>
            <div className="table-scroll"><table><thead><tr><th scope="col">Hierarchy level</th><th scope="col">Registered nodes</th></tr></thead><tbody>
              {levels.map(([key, label]) => <tr key={key}><th scope="row">{label}</th><td>{(result.nodesByLevel[key] ?? 0).toLocaleString("en-KE")}</td></tr>)}
            </tbody></table></div>
          </section>

          <section className="workspace-section workspace-section--spaced" aria-labelledby="import-title">
            <div className="section-heading"><h2 id="import-title">Import school geography</h2><p>CSV · all-or-nothing transaction</p></div>
            <GeographyImportForm />
          </section>

          <section className="workspace-section workspace-section--spaced" aria-labelledby="assignments-title">
            <div className="section-heading"><h2 id="assignments-title">Current school assignments</h2><p>{result.matchedSchoolCount.toLocaleString("en-KE")} matching active schools</p></div>
            <form className="inline-admin-form" method="get" role="search" aria-label="Search school geography assignments">
              <label htmlFor="geographySchoolSearch">Search by school name or official code</label>
              <input id="geographySchoolSearch" name="search" maxLength={80} defaultValue={result.schoolSearch} placeholder="Enter a school name or code" autoComplete="off" />
              <button className="secondary-button" type="submit">Search</button>
              {result.schoolSearch ? <Link className="text-button" href="/workspace/platform/geography">Clear search</Link> : null}
            </form>
            <p className="field-hint">Showing {result.matchedSchoolCount === 0 ? 0 : (result.schoolPage - 1) * result.schoolPageSize + 1}–{Math.min(result.schoolPage * result.schoolPageSize, result.matchedSchoolCount)} of {result.matchedSchoolCount} matching active schools.</p>
            {result.schools.length ? (
              <div className="table-scroll"><table><thead><tr><th scope="col">School</th><th scope="col">Official code</th><th scope="col">Region</th><th scope="col">County</th><th scope="col">Subcounty</th><th scope="col">Zone</th><th scope="col">Cluster</th></tr></thead><tbody>
                {result.schools.map((school) => <tr key={school.id}>
                  <th scope="row">{school.name}</th><td>{school.officialCode ?? "—"}</td>
                  {levels.map(([key]) => <td key={key}>{school.levels[key]?.name ?? "—"}</td>)}
                </tr>)}
              </tbody></table></div>
            ) : <p className="empty-state">{result.schoolSearch ? "No active schools match that search." : "No active schools are registered."}</p>}
            {result.schoolPageCount > 1 ? (
              <nav className="inline-admin-form" aria-label="School geography pages">
                {result.schoolPage > 1 ? <Link className="secondary-button" href={"/workspace/platform/geography?" + new URLSearchParams({ ...(result.schoolSearch ? { search: result.schoolSearch } : {}), page: String(result.schoolPage - 1) }).toString()}>Previous</Link> : <span className="muted-line">Previous</span>}
                <span aria-current="page">Page {result.schoolPage} of {result.schoolPageCount}</span>
                {result.schoolPage < result.schoolPageCount ? <Link className="secondary-button" href={"/workspace/platform/geography?" + new URLSearchParams({ ...(result.schoolSearch ? { search: result.schoolSearch } : {}), page: String(result.schoolPage + 1) }).toString()}>Next</Link> : <span className="muted-line">Next</span>}
              </nav>
            ) : null}
          </section>
          <section className="workspace-message workspace-message--subtle"><h2>Import safeguards</h2><p>School codes must match active registered schools. All five hierarchy levels and parent relationships are required. Geography codes and names are immutable within a source version; use a new source_version for a changed hierarchy. Effective-date ranges are start-inclusive and end-exclusive. A later assignment automatically closes the prior overlapping assignment at the new start date. Invalid or conflicting rows roll back the entire import.</p><p className="muted-line">Signed in as {result.actorName}</p></section>
        </>
      )}
      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href="/workspace/platform">Back to platform administration</Link></footer>
    </main>
  );
}
