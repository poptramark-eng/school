"use client";

import { useActionState, useState } from "react";
import { importSchoolGeography } from "@/app/actions/geography";
import { getGeographyCsvPreview, parseGeographyCsv, type GeographyImportRow } from "@/lib/geography/import";
import { INITIAL_GEOGRAPHY_IMPORT_STATE } from "@/lib/geography/import-state";

type Preview = {
  rowCount: number;
  schoolCount: number;
  sourceVersion: string;
  nodeCounts: Record<string, number>;
  rows: GeographyImportRow[];
  error: string | null;
};

export function GeographyImportForm() {
  const [state, formAction, pending] = useActionState(importSchoolGeography, INITIAL_GEOGRAPHY_IMPORT_STATE);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [fileKey, setFileKey] = useState(0);

  async function inspectFile(file: File | undefined) {
    setPreview(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") || file.size === 0 || file.size > 1 * 1024 * 1024) {
      setPreview({ rowCount: 0, schoolCount: 0, sourceVersion: "", nodeCounts: {}, rows: [], error: "Choose a non-empty CSV file no larger than 1 MiB and no more than 250 school rows." });
      return;
    }
    try {
      const parsed = parseGeographyCsv(await file.text());
      if (parsed.issues.length) {
        setPreview({ rowCount: parsed.rows.length, schoolCount: 0, sourceVersion: "", nodeCounts: {}, rows: [], error: parsed.issues.slice(0, 3).map((issue) => "Row " + (issue.rowNumber ?? "header") + ": " + issue.message).join(" ") });
        return;
      }
      const summary = getGeographyCsvPreview(parsed.rows);
      setPreview({
        rowCount: summary.rowCount,
        schoolCount: summary.schoolCount,
        sourceVersion: summary.sourceVersion,
        nodeCounts: summary.nodeCounts,
        rows: parsed.rows.slice(0, 10),
        error: null
      });
    } catch {
      setPreview({ rowCount: 0, schoolCount: 0, sourceVersion: "", nodeCounts: {}, rows: [], error: "The file could not be read as UTF-8 CSV." });
    }
  }

  return (
    <div className="admin-form-wrap">
      <p className="form-help">Upload one row per active school. The importer matches school_code to the registered official code, validates all five hierarchy levels, and records effective dates. Existing assignments that overlap a later change are end-dated at the new valid_from date. Each file is limited to 250 school rows. The CSV is processed in memory and is not retained as an uploaded file.</p>
      <p><a className="text-button" href="/templates/school-geography-import.csv" download>Download CSV template</a></p>
      <form action={formAction} className="admin-form">
        <label htmlFor="geographyCsv">Geography CSV file</label>
        <input key={fileKey} id="geographyCsv" name="file" type="file" accept=".csv,text/csv" required onChange={(event) => void inspectFile(event.currentTarget.files?.[0])} />
        {preview ? (
          <section className="workspace-section" aria-labelledby="geography-preview-title">
            <div className="section-heading"><h3 id="geography-preview-title">Import preview</h3><p>{preview.error ? "Needs correction" : preview.rowCount + " school rows"}</p></div>
            {preview.error ? <p className="form-alert" role="alert">{preview.error}</p> : (
              <>
                <div className="table-scroll"><table className="overview-table"><tbody>
                  <tr><th scope="row">Source version</th><td>{preview.sourceVersion}</td></tr>
                  <tr><th scope="row">Schools</th><td>{preview.schoolCount.toLocaleString("en-KE")}</td></tr>
                  <tr><th scope="row">Distinct regions / counties / subcounties / zones / clusters</th><td>{["REGION", "COUNTY", "SUBCOUNTY", "ZONE", "CLUSTER"].map((level) => preview.nodeCounts[level] ?? 0).join(" / ")}</td></tr>
                </tbody></table></div>
                <p className="form-help">First {preview.rows.length} rows are shown below. The server will repeat all checks against the live school and geography records before committing anything.</p>
                <div className="table-scroll"><table><thead><tr><th scope="col">School code</th><th scope="col">School</th><th scope="col">Region</th><th scope="col">County</th><th scope="col">Subcounty</th><th scope="col">Zone</th><th scope="col">Cluster</th><th scope="col">Valid from</th></tr></thead><tbody>
                  {preview.rows.map((row) => <tr key={row.rowNumber}><th scope="row">{row.schoolCode}</th><td>{row.schoolName || "—"}</td><td>{row.levels.REGION.name}</td><td>{row.levels.COUNTY.name}</td><td>{row.levels.SUBCOUNTY.name}</td><td>{row.levels.ZONE.name}</td><td>{row.levels.CLUSTER.name}</td><td>{row.validFrom}</td></tr>)}
                </tbody></table></div>
              </>
            )}
          </section>
        ) : null}
        {state.status === "error" ? (
          <section className="workspace-message workspace-message--error" role="alert">
            <h3>Import not completed</h3><p>{state.message}</p>
            {state.issues.length ? <ul>{state.issues.slice(0, 20).map((issue, index) => <li key={issue.code + index}>{issue.rowNumber ? "Row " + issue.rowNumber + ": " : ""}{issue.message}</li>)}</ul> : null}
          </section>
        ) : null}
        {state.status === "success" && state.summary ? (
          <section className="workspace-message workspace-message--subtle" role="status">
            <h3>Geography import completed</h3><p>{state.message}</p>
            <div className="table-scroll"><table className="overview-table"><tbody>
              <tr><th scope="row">Schools processed</th><td>{state.summary.schools.toLocaleString("en-KE")}</td></tr>
              <tr><th scope="row">New geography nodes</th><td>{state.summary.nodesCreated.toLocaleString("en-KE")}</td></tr>
              <tr><th scope="row">New school assignments</th><td>{state.summary.assignmentsCreated.toLocaleString("en-KE")}</td></tr>
              <tr><th scope="row">Previous assignments end-dated</th><td>{state.summary.assignmentsClosed.toLocaleString("en-KE")}</td></tr>
              <tr><th scope="row">Unchanged assignments</th><td>{state.summary.unchanged.toLocaleString("en-KE")}</td></tr>
            </tbody></table></div>
          </section>
        ) : null}
        <button className="primary-button" type="submit" disabled={pending || !preview || Boolean(preview.error)}>
          {pending ? "Validating and importing…" : "Validate and import geography"}
        </button>
        <p className="form-help">The import is all-or-nothing. If any school, hierarchy, source-version or effective-date conflict is found, no records are committed.</p>
      </form>
    </div>
  );
}
