import Link from "next/link";

const workAreas = [
  { name: "Assessment administration", description: "Set up council assessments, participating schools and assessment periods.", status: "Not configured" },
  { name: "Workbook intake", description: "Receive Excel submissions and preserve the original source files.", status: "Not configured" },
  { name: "Validation and consolidation", description: "Review staged results, resolve issues and produce controlled master data.", status: "Not configured" },
  { name: "Reports and analytics", description: "Produce reproducible learner, school, learning-area and council reports.", status: "Not configured" }
];

export default function HomePage() {
  return (
    <main className="page-shell">
      <header className="topbar"><Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link><span className="product-label">Assessment Platform</span></header>
      <section className="page-heading" aria-labelledby="page-title">
        <p className="eyebrow">COUNCIL OPERATIONS</p>
        <h1 id="page-title">Assessment workspace</h1>
        <p className="intro">A central workspace for receiving, validating, consolidating and reporting school assessment results.</p>
      </section>
      <section className="workspace-section" aria-labelledby="work-areas-title">
        <div className="section-heading"><h2 id="work-areas-title">Work areas</h2><p>Initial application scaffold</p></div>
        <div className="table-scroll"><table>
          <thead><tr><th scope="col">Work area</th><th scope="col">Purpose</th><th scope="col">Status</th></tr></thead>
          <tbody>{workAreas.map((area) => <tr key={area.name}><th scope="row">{area.name}</th><td>{area.description}</td><td><span className="status-text">{area.status}</span></td></tr>)}</tbody>
        </table></div>
      </section>
      <footer className="page-footer"><span>Softflix Assessment Platform</span><span>Foundation release · 0.1.0</span></footer>
    </main>
  );
}
