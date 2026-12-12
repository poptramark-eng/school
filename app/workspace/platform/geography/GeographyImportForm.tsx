"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { importSchoolGeography } from "@/app/actions/geography";
import { GEOGRAPHY_IMPORT_HEADERS, getGeographyCsvPreview, parseGeographyCsv, type GeographyImportRow } from "@/lib/geography/import";
import { INITIAL_GEOGRAPHY_IMPORT_STATE } from "@/lib/geography/import-state";
import {
  KENYA_COUNTIES,
  KENYA_GEOGRAPHY_SOURCE_VERSION,
  KENYA_REGIONS,
  KENYA_SUBCOUNTIES
} from "@/lib/geography/kenya-reference";

type Preview = {
  rowCount: number;
  schoolCount: number;
  sourceVersion: string;
  nodeCounts: Record<string, number>;
  rows: GeographyImportRow[];
  error: string | null;
};

type SelectOption = { value: string; label: string };

function SearchableSelect({
  id,
  label,
  value,
  inputValue,
  onInputChange,
  options,
  placeholder,
  disabled,
  onChange
}: {
  id: string;
  label: string;
  value: string;
  inputValue: string;
  onInputChange: (value: string) => void;
  options: SelectOption[];
  placeholder: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const selected = options.find((option) => option.value === value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const isDisabled = Boolean(disabled || options.length === 0);
  const normalizedInput = inputValue.trim().toLocaleLowerCase("en");
  const filterQuery = selected && normalizedInput === selected.label.toLocaleLowerCase("en")
    ? ""
    : normalizedInput;
  const matches = options.filter((option) =>
    (option.label + " " + option.value).toLocaleLowerCase("en").includes(filterQuery)
  );

  function choose(option: SelectOption) {
    onInputChange(option.label);
    setOpen(false);
    setActiveIndex(0);
    onChange(option.value);
  }

  return (
    <div className="searchable-select-row">
      <label htmlFor={id}>{label}</label>
      <div className="searchable-select-control">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && !isDisabled}
          aria-controls={id + "-options"}
          aria-activedescendant={open && matches[activeIndex] ? id + "-option-" + matches[activeIndex].value : undefined}
          value={inputValue}
          onFocus={() => {
            if (!isDisabled) {
              setOpen(true);
              setActiveIndex(0);
            }
          }}
          onChange={(event) => {
            onInputChange(event.currentTarget.value);
            setActiveIndex(0);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((current) => Math.min(current + 1, Math.max(matches.length - 1, 0)));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((current) => Math.max(current - 1, 0));
            } else if (event.key === "Enter" && open && matches[activeIndex]) {
              event.preventDefault();
              choose(matches[activeIndex]);
            } else if (event.key === "Escape") {
              setOpen(false);
            }
          }}
          onBlur={() => setOpen(false)}
          placeholder={placeholder}
          autoComplete="off"
          disabled={isDisabled}
          required
          aria-label={label}
        />
        {open && !isDisabled ? (
          <div className="searchable-select-options" id={id + "-options"} role="listbox" aria-label={label}>
            {matches.length ? matches.map((option, index) => (
              <button
                id={id + "-option-" + option.value}
                key={option.value}
                type="button"
                role="option"
                aria-selected={option.value === value}
                className="searchable-select-option"
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(option)}
              >
                <span>{option.label}</span>
                {option.value === value ? <span aria-hidden="true">Selected</span> : null}
              </button>
            )) : <p className="searchable-select-empty" role="status">No matching {label.toLocaleLowerCase("en")} found.</p>}
          </div>
        ) : null}
        <p className="field-hint">
          {disabled ? "Choose the parent location first." : options.length ? options.length.toLocaleString("en-KE") + " available. Type to search, then select a result." : "No locations are available for this selection."}
        </p>
      </div>
    </div>
  );
}

export function GeographyImportForm() {
  const [state, setState] = useState(INITIAL_GEOGRAPHY_IMPORT_STATE);
  const [pending, startTransition] = useTransition();
  const csvFormRef = useRef<HTMLFormElement>(null);
  const manualFormRef = useRef<HTMLFormElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [regionCode, setRegionCode] = useState("");
  const [countyCode, setCountyCode] = useState("");
  const [subcountyCode, setSubcountyCode] = useState("");
  const [regionInput, setRegionInput] = useState("");
  const [countyInput, setCountyInput] = useState("");
  const [subcountyInput, setSubcountyInput] = useState("");
  const [previewDirty, setPreviewDirty] = useState(false);
  const [manualDirty, setManualDirty] = useState(false);
  const dirty = previewDirty || manualDirty || Boolean(regionCode || countyCode || subcountyCode || regionInput || countyInput || subcountyInput);


  useEffect(() => {
    if (!dirty || pending) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, pending]);

  const selectedRegion = KENYA_REGIONS.find((item) => item.code === regionCode);
  const selectedCounty = KENYA_COUNTIES.find((item) => item.code === countyCode);
  const selectedSubcounty = KENYA_SUBCOUNTIES.find((item) => item.code === subcountyCode);
  const regionOptions = KENYA_REGIONS.map((item) => ({ value: item.code, label: item.name }));
  const countyOptions = KENYA_COUNTIES
    .filter((item) => item.regionCode === regionCode)
    .map((item) => ({ value: item.code, label: item.name + " (" + item.code + ")" }));
  const subcountyOptions = KENYA_SUBCOUNTIES
    .filter((item) => item.countyCode === countyCode)
    .map((item) => ({ value: item.code, label: item.name }));

  function submitImport(formData: FormData) {
    if (pending) return;
    startTransition(async () => {
      const result = await importSchoolGeography(state, formData);
      setState(result);
      if (result.status === "success") {
        setPreviewDirty(false);
        setManualDirty(false);
        setPreview(null);
        setRegionCode("");
        setCountyCode("");
        setSubcountyCode("");
        setRegionInput("");
        setCountyInput("");
        setSubcountyInput("");
        csvFormRef.current?.reset();
        manualFormRef.current?.reset();
      }
    });
  }

  function updateManualDirty(form: HTMLFormElement | null) {
    if (!form) return;
    const values = new FormData(form);
    setManualDirty([...values.entries()].some(([key, value]) => key !== "source_version" && String(value).trim().length > 0));
  }

  async function inspectFile(file: File | undefined) {
    setPreviewDirty(Boolean(file));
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
      <form ref={csvFormRef} className="admin-form" data-local-feedback="true" onSubmit={(event) => { event.preventDefault(); submitImport(new FormData(event.currentTarget)); }}>
        <label htmlFor="geographyCsv">Geography CSV file</label>
        <input id="geographyCsv" name="file" type="file" accept=".csv,text/csv" required onChange={(event) => void inspectFile(event.currentTarget.files?.[0])} />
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
        <p className="form-help">Use this when a school needs an initial assignment or a correction without preparing a CSV. The same server-side checks, effective-date rules and audit logging apply. The location lists contain 47 counties and 301 national-government administrative sub-counties. Region choices are the eight former provinces, retained only as legacy groupings; zones and clusters remain council-defined.</p>
        <form ref={manualFormRef} className="admin-form" onInput={(event) => {
          const values = new FormData(event.currentTarget);
          setManualDirty([...values.entries()].some(([key, value]) => key !== "source_version" && String(value).trim().length > 0));
        }} onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const csv = [
            GEOGRAPHY_IMPORT_HEADERS.join(","),
            GEOGRAPHY_IMPORT_HEADERS.map((header) => {
              const value = String(values.get(header) ?? "");
              return '"' + value.replace(/"/g, '""') + '"';
            }).join(",")
          ].join("\n");
          const payload = new FormData();
          payload.set("file", new File([csv], "manual-school-geography.csv", { type: "text/csv" }));
          submitImport(payload);
        }}>
          <label htmlFor="manual-school-code">Registered school code</label>
          <input id="manual-school-code" name="school_code" required maxLength={64} onChange={(event) => updateManualDirty(event.currentTarget.form)} />
          <label htmlFor="manual-school-name">Registered school name (optional check)</label>
          <input id="manual-school-name" name="school_name" maxLength={160} onChange={(event) => updateManualDirty(event.currentTarget.form)} />
          <label htmlFor="manual-source-version">Geography source version</label>
          <input id="manual-source-version" value={KENYA_GEOGRAPHY_SOURCE_VERSION} readOnly aria-label="Geography source version" />
          <input type="hidden" name="source_version" value={KENYA_GEOGRAPHY_SOURCE_VERSION} />
          <label htmlFor="manual-valid-from">Effective from</label>
          <input id="manual-valid-from" name="valid_from" type="date" required onChange={(event) => updateManualDirty(event.currentTarget.form)} />
          <label htmlFor="manual-valid-to">Effective until (optional, exclusive)</label>
          <input id="manual-valid-to" name="valid_to" type="date" onChange={(event) => updateManualDirty(event.currentTarget.form)} />
          <SearchableSelect
            id="manual-region"
            label="Region (former province grouping)"
            value={regionCode}
            inputValue={regionInput}
            onInputChange={(value) => {
              setRegionInput(value);
              const isSelected = regionOptions.some((option) => option.label.toLocaleLowerCase("en") === value.trim().toLocaleLowerCase("en"));
              if (!isSelected) {
                setRegionCode("");
                setCountyCode("");
                setCountyInput("");
                setSubcountyCode("");
                setSubcountyInput("");
              }
            }}
            options={regionOptions}
            placeholder="Select a region"
            onChange={(value) => {
              setRegionCode(value);
              setCountyCode("");
              setCountyInput("");
              setSubcountyCode("");
              setSubcountyInput("");
            }}
          />
          <input type="hidden" name="region_code" value={selectedRegion?.code ?? ""} />
          <input type="hidden" name="region_name" value={selectedRegion?.name ?? ""} />
          <SearchableSelect
            id="manual-county"
            label="County"
            value={countyCode}
            inputValue={countyInput}
            onInputChange={(value) => {
              setCountyInput(value);
              const isSelected = countyOptions.some((option) => option.label.toLocaleLowerCase("en") === value.trim().toLocaleLowerCase("en"));
              if (!isSelected) {
                setCountyCode("");
                setSubcountyCode("");
                setSubcountyInput("");
              }
            }}
            options={countyOptions}
            placeholder="Select a county"
            disabled={!selectedRegion}
            onChange={(value) => {
              setCountyCode(value);
              setSubcountyCode("");
              setSubcountyInput("");
            }}
          />
          <input type="hidden" name="county_code" value={selectedCounty?.code ?? ""} />
          <input type="hidden" name="county_name" value={selectedCounty?.name ?? ""} />
          <SearchableSelect
            id="manual-subcounty"
            label="Subcounty (administrative)"
            value={subcountyCode}
            inputValue={subcountyInput}
            onInputChange={(value) => {
              setSubcountyInput(value);
              const isSelected = subcountyOptions.some((option) => option.label.toLocaleLowerCase("en") === value.trim().toLocaleLowerCase("en"));
              if (!isSelected) setSubcountyCode("");
            }}
            options={subcountyOptions}
            placeholder="Select a subcounty"
            disabled={!selectedCounty}
            onChange={setSubcountyCode}
          />
          <input type="hidden" name="subcounty_code" value={selectedSubcounty?.code ?? ""} />
          <input type="hidden" name="subcounty_name" value={selectedSubcounty?.name ?? ""} />
          <fieldset className="school-grade-fieldset">
            <legend>Zone</legend>
            <label htmlFor="manual-zone-code">Code</label>
            <input id="manual-zone-code" name="zone_code" required maxLength={64} onChange={(event) => updateManualDirty(event.currentTarget.form)} />
            <label htmlFor="manual-zone-name">Name</label>
            <input id="manual-zone-name" name="zone_name" required maxLength={120} onChange={(event) => updateManualDirty(event.currentTarget.form)} />
            <p className="field-hint">Zones are council-defined groups within a subcounty.</p>
          </fieldset>
          <fieldset className="school-grade-fieldset">
            <legend>Cluster</legend>
            <label htmlFor="manual-cluster-code">Code</label>
            <input id="manual-cluster-code" name="cluster_code" required maxLength={64} onChange={(event) => updateManualDirty(event.currentTarget.form)} />
            <label htmlFor="manual-cluster-name">Name</label>
            <input id="manual-cluster-name" name="cluster_name" required maxLength={120} onChange={(event) => updateManualDirty(event.currentTarget.form)} />
            <p className="field-hint">Clusters are council-defined groups within a zone.</p>
          </fieldset>
          <button className="secondary-button" type="submit" disabled={pending || !regionCode || !countyCode || !subcountyCode}>
            {pending ? "Validating and saving…" : "Save school geography"}
          </button>
        </form>
      </section>
    </div>
  );
}
