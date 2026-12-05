"use client";

import { useActionState, useState } from "react";
import { importSchoolGeography } from "@/app/actions/geography";
import { GEOGRAPHY_IMPORT_HEADERS, getGeographyCsvPreview, parseGeographyCsv, type GeographyImportRow } from "@/lib/geography/import";
import { INITIAL_GEOGRAPHY_IMPORT_STATE } from "@/lib/geography/import-state";
import { KENYA_COUNTIES, KENYA_REGIONS, KENYA_SUBCOUNTIES } from "@/lib/geography/kenya-reference";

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
      <p className="form-help">Upload one row per active school. Region, county and sub-county must match the fixed Kenya County Government reference list; they cannot be created or renamed here. This import manages operational zone and cluster values and each school’s effective-dated assignments. Existing assignments that overlap a later change are end-dated at the new valid_from date. Each file is limited to 250 school rows. The CSV is processed in memory and is not retained as an uploaded file.</p>
      <p><a className="text-button" href="/templates/school-geography-import.csv" download>Download CSV template</a></p>
      <form action={formAction} className="admin-form">
        <label htmlFor="geographyCsv">Geography CSV file</label>
        <input id="geographyCsv" name="file" type="file" accept=".csv,text/csv" required onChange={(event) => void inspectFile(event.currentTarget.files?.[0])} />
        {preview ? (
          <section className="workspace-section" aria-labelledby="geography-preview-title">
            <div className="section-heading"><h3 id="geography-preview-title">Import preview</h3><p>{preview.error ? "Needs correction" : preview.rowCount + " school rows"}</p></div>
            {preview.error ? <p className="form-alert" role="alert">{preview.error}</p> : (
              <>
                <div className="table-scroll"><table className="overview-table"><tbody>
                  <tr><th scope="row">Zone / cluster source version</th><td>{preview.sourceVersion}</td></tr>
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
            <h3>Geography update completed</h3><p>{state.message}</p>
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

      <section className="workspace-section workspace-section--spaced" aria-labelledby="manual-geography-title">
        <div className="section-heading"><h3 id="manual-geography-title">Enter one school manually</h3><p>One school and its five-level path</p></div>
        <p className="form-help">Use this when a school needs an initial assignment or a correction without preparing a CSV. Choose the County Government region, county and sub-county from the reference suggestions; only zone and cluster names are editable here. The same server-side checks, effective-date rules and audit logging apply.</p>
        <form className="admin-form" onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const csv = [
            GEOGRAPHY_IMPORT_HEADERS.join(","),
            GEOGRAPHY_IMPORT_HEADERS.map((header) => {
              const value = String(values.get(header) ?? "");
              return '"' + value.replace(/"/g, '""') + '"';
            }).join("\n")
          ].join("\n");
          const payload = new FormData();
          payload.set("file", new File([csv], "manual-school-geography.csv", { type: "text/csv" }));
          formAction(payload);
        }}>
          <label htmlFor="manual-school-code">Registered school code</label>
          <input id="manual-school-code" name="school_code" required maxLength={64} />
          <label htmlFor="manual-school-name">Registered school name (optional check)</label>
          <input id="manual-school-name" name="school_name" maxLength={160} />
          <label htmlFor="manual-source-version">Zone / cluster source version</label>
          <input id="manual-source-version" name="source_version" required maxLength={64} placeholder="e.g. NAVAKHOLO-2026" />
          <label htmlFor="manual-valid-from">Effective from</label>
          <input id="manual-valid-from" name="valid_from" type="date" required />
          <label htmlFor="manual-valid-to">Effective until (optional, exclusive)</label>
          <input id="manual-valid-to" name="valid_to" type="date" />
          {(["region", "county", "subcounty", "zone", "cluster"] as const).map((level) => (
            <fieldset className="school-grade-fieldset" key={level}>
              <legend>{level.charAt(0).toUpperCase() + level.slice(1)}</legend>
              <label htmlFor={"manual-" + level + "-code"}>Code</label>
              <input id={"manual-" + level + "-code"} name={level + "_code"} required maxLength={64} list={level === "region" ? "kenya-region-codes" : level === "county" ? "kenya-county-codes" : level === "subcounty" ? "kenya-subcounty-codes" : undefined} />
              <label htmlFor={"manual-" + level + "-name"}>Name</label>
              <input id={"manual-" + level + "-name"} name={level + "_name"} required maxLength={120} list={level === "region" ? "kenya-region-names" : level === "county" ? "kenya-county-names" : level === "subcounty" ? "kenya-subcounty-names" : undefined} />
              {level === "region" ? <p className="field-hint">Fixed County Government regions. Choose one of the eight listed values.</p> : null}
              {level === "county" ? <p className="field-hint">Fixed national counties. Choose one of the 47 listed values.</p> : null}
              {level === "subcounty" ? <p className="field-hint">Fixed County Government sub-counties (constituency-equivalent). Choose the entry belonging to the selected county.</p> : null}
            </fieldset>
          ))}
          <button className="secondary-button" type="submit" disabled={pending}>{pending ? "Validating and saving…" : "Save school geography"}</button>
          <datalist id="kenya-region-codes">{KENYA_REGIONS.map(({ code, name }) => <option key={code} value={code} label={name} />)}</datalist>
          <datalist id="kenya-region-names">{KENYA_REGIONS.map(({ code, name }) => <option key={code} value={name} label={code} />)}</datalist>
          <datalist id="kenya-county-codes">{KENYA_COUNTIES.map(({ code, name }) => <option key={code} value={code} label={name} />)}</datalist>
          <datalist id="kenya-county-names">{KENYA_COUNTIES.map(({ code, name }) => <option key={code} value={name} label={code} />)}</datalist>
          <datalist id="kenya-subcounty-codes">{KENYA_SUBCOUNTIES.map(({ code, name }) => <option key={code} value={code} label={name} />)}</datalist>
          <datalist id="kenya-subcounty-names">{KENYA_SUBCOUNTIES.map(({ code, name }) => <option key={code} value={name} label={code} />)}</datalist>
        </form>
      </section>
    </div>
  );
}
