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

export default async function PlatformGeographyPage() {
  const result = await getPlatformGeographyWorkspace();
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
          <section className="page-heading"><p className="eyebrow">PLATFORM ADMINISTRATION</p><h1>Administrative geography</h1><p className="intro">Kenya’s Region → County → school sub-county reference is fixed and shared across councils. Platform administrators maintain operational zones and clusters and assign schools to the five-level path. Reference edition KE-KNBS-SCHOOL-CENSUS-2024 contains 8 regions, 47 counties and 381 school sub-counties. Changes affect future assessment snapshots only; previously captured snapshots remain unchanged.</p><p className="muted-line">School sub-county source: <a href="https://www.knbs.or.ke/wp-content/uploads/2026/11/2024-Kenya-School-Census-Report.pdf" target="_blank" rel="noreferrer">KNBS 2024 Kenya School Census, Table 2.3</a> · CC BY-NC 4.0 · non-commercial use only.</p></section>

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
            <div className="section-heading"><h2 id="import-title">Assign school geography</h2><p>CSV or manual entry · all-or-nothing transaction</p></div>
            <GeographyImportForm />
          </section>

          <section className="workspace-section workspace-section--spaced" aria-labelledby="assignments-title">
            <div className="section-heading"><h2 id="assignments-title">Current school assignments</h2><p>First {result.schools.length} active schools, ordered by name</p></div>
            {result.schools.length ? (
              <div className="table-scroll"><table><thead><tr><th scope="col">School</th><th scope="col">Official code</th><th scope="col">Region</th><th scope="col">County</th><th scope="col">Subcounty</th><th scope="col">Zone</th><th scope="col">Cluster</th></tr></thead><tbody>
                {result.schools.map((school) => <tr key={school.id}>
                  <th scope="row">{school.name}</th><td>{school.officialCode ?? "—"}</td>
                  {levels.map(([key]) => <td key={key}>{school.levels[key]?.name ?? "—"}</td>)}
                </tr>)}
              </tbody></table></div>
            ) : <p className="empty-state">No active schools are registered.</p>}
          </section>
          <section className="workspace-message workspace-message--subtle"><h2>Geography safeguards</h2><p>National regions, counties and sub-counties come from the pinned Kenya reference edition and cannot be created, renamed or deleted by platform, council or school users. Only operational zones and clusters are maintained as editable geography. School codes must match active registered schools, and the complete parent path is validated. Effective-date ranges are start-inclusive and end-exclusive. A later school assignment automatically closes the prior overlapping assignment at the new start date. Invalid or conflicting rows roll back the entire import.</p><p className="muted-line">Signed in as {result.actorName}</p></section>
        </>
      )}
      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href="/workspace/platform">Back to platform administration</Link></footer>
    </main>
  );
}
