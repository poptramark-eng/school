"use client";

import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { stageSchoolWorkbookImport } from "@/app/actions/school-imports";
import { suggestWorkbookSheetMapping } from "@/lib/imports/mapping-suggestions";

type Area = { id: string; code: string; name: string; maxMark: string; required: boolean };
type Grade = { id: string; code: string; label: string; areas: Area[] };
type PreviewSheet = { index: number; name: string; hidden: boolean; rows: Array<{ rowNumber: number; cells: Array<{ reference: string; value: string; type: string }> }> };
type SheetMapping = { enabled: boolean; gradeId: string; headerRow: number; dataStartRow: number; dataEndRow: number | ""; identifierColumn: string; learnerNameColumn: string; gradeCodeColumn: string; areaColumns: Record<string, string> };

export function WorkbookMappingForm({ schoolId, assessmentId, batchId, sheets, grades }:{
  schoolId: string; assessmentId: string; batchId: string; sheets: PreviewSheet[]; grades: Grade[];
}) {
  const initial = useMemo(() => Object.fromEntries(sheets.filter((sheet) => !sheet.hidden).map((sheet) => {
    const suggestion = suggestWorkbookSheetMapping(sheet);
    return [String(sheet.index), {
      enabled: false, gradeId: grades[0]?.id ?? "", ...suggestion,
      gradeCodeColumn: "", areaColumns: {}
    } satisfies SheetMapping];
  })), [sheets, grades]);
  const [mappings, setMappings] = useState<Record<string, SheetMapping>>(initial);
  const router = useRouter();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(mappings) !== JSON.stringify(initial);
  useEffect(() => {
    if (!dirty || pending || success) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, pending, success]);
  const enabledSheets = Object.entries(mappings).filter(([, value]) => value.enabled);
  const readyToStage = enabledSheets.length > 0 && enabledSheets.every(([index, value]) => {
    const sheet = sheets.find((item) => String(item.index) === index);
    const grade = grades.find((item) => item.id === value.gradeId);
    const header = sheet?.rows.find((row) => row.rowNumber === value.headerRow);
    const availableColumns = new Set((header?.cells ?? []).map((cell) => cell.reference.toUpperCase()));
    const mappedColumns = [value.identifierColumn, value.learnerNameColumn, value.gradeCodeColumn, ...Object.values(value.areaColumns)].filter(Boolean);
    return Boolean(sheet && grade && Number.isInteger(value.headerRow) && value.headerRow >= 1 &&
      Number.isInteger(value.dataStartRow) && value.dataStartRow > value.headerRow &&
      (!value.dataEndRow || (Number.isInteger(value.dataEndRow) && value.dataEndRow >= value.dataStartRow)) &&
      (value.identifierColumn || value.learnerNameColumn) &&
      mappedColumns.every((column) => availableColumns.has(column.toUpperCase())) &&
      new Set(mappedColumns).size === mappedColumns.length &&
      grade.areas.filter((area) => area.required).every((area) => Boolean(value.areaColumns[area.id])));
  });
  const mappingJson = JSON.stringify({ sheets: enabledSheets.map(([index, value]) => ({
    sheetIndex: Number(index), gradeId: value.gradeId, headerRow: value.headerRow, dataStartRow: value.dataStartRow,
    identifierColumn: value.identifierColumn, learnerNameColumn: value.learnerNameColumn,
    gradeCodeColumn: value.gradeCodeColumn,
    dataEndRow: value.dataEndRow || undefined,
    areas: Object.entries(value.areaColumns).map(([areaId, column]) => ({ areaId, column }))
  })) });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !readyToStage) return;
    setError("");
    setSuccess(false);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await stageSchoolWorkbookImport(formData);
        if (result.ok) {
          setSuccess(true);
          router.refresh();
          return;
        }
        setError(result.code);
      } catch {
        setError("staging_failed");
      }
    });
  }

  function change(index: number, patch: Partial<SheetMapping>) {
    setMappings((current) => ({ ...current, [String(index)]: { ...current[String(index)], ...patch } }));
  }
  return (
    <form onSubmit={submit} className="workspace-section workspace-section--spaced" aria-busy={pending}>
      <input type="hidden" name="schoolId" value={schoolId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <input type="hidden" name="batchId" value={batchId} />
      <input type="hidden" name="mappingJson" value={mappingJson} />
      <p className="field-hint">Enable each worksheet that contains your assigned results. Map the learner identifier and the learning areas you teach. Only candidates in your assigned class streams and learning areas are staged; existing results for other teachers are preserved.</p>
      {sheets.filter((sheet) => !sheet.hidden).map((sheet) => {
        const value = mappings[String(sheet.index)];
        const grade = grades.find((item) => item.id === value?.gradeId);
        const header = sheet.rows.find((row) => row.rowNumber === value?.headerRow);
        const previewRows = [...sheet.rows.slice(0, 8), ...sheet.rows.slice(-12)]
          .filter((row, index, rows) => rows.findIndex((item) => item.rowNumber === row.rowNumber) === index);
        const columns = [...new Set(sheet.rows.flatMap((row) => row.cells.map((cell) => cell.reference.toUpperCase())))].sort((a,b) => {
          const n=(v:string)=>[...v].reduce((x,c)=>x*26+c.charCodeAt(0)-64,0); return n(a)-n(b);
        });
        const previewColumns = [...new Set([
          value?.identifierColumn, value?.learnerNameColumn, value?.gradeCodeColumn,
          ...Object.values(value?.areaColumns ?? {})
        ].filter((column): column is string => !!column))].sort((a,b) => {
          const n=(v:string)=>[...v].reduce((x,c)=>x*26+c.charCodeAt(0)-64,0); return n(a)-n(b);
        });
        return (
          <section className="workspace-section" key={sheet.index} aria-label={"Mapping for " + sheet.name}>
            <div className="section-heading">
              <h3>{sheet.name}</h3>
              <label><input type="checkbox" checked={value?.enabled ?? false} onChange={(e) => change(sheet.index,{enabled:e.target.checked})} /> Include worksheet</label>
            </div>
            {value?.enabled ? (
              <>
                <div className="table-scroll"><table className="overview-table"><tbody>
                  <tr><th scope="row">Assessment grade</th><td><select value={value.gradeId} onChange={(e)=>change(sheet.index,{gradeId:e.target.value,areaColumns:{}})} required>
                    <option value="">Choose grade</option>{grades.map((item)=><option key={item.id} value={item.id}>{item.label} ({item.code})</option>)}
                  </select></td></tr>
                  <tr><th scope="row">Header row</th><td><input type="number" min="1" max="50" value={value.headerRow} onChange={(e)=>change(sheet.index,{headerRow:Number(e.target.value)})}/></td></tr>
                  <tr><th scope="row">First learner data row</th><td><input type="number" min="2" max="10000" value={value.dataStartRow} onChange={(e)=>change(sheet.index,{dataStartRow:Number(e.target.value)})}/></td></tr>
                  <tr><th scope="row">Last learner data row</th><td><input type="number" min={value.dataStartRow} max="10000" value={value.dataEndRow} placeholder="Use remaining rows" onChange={(e)=>change(sheet.index,{dataEndRow:e.target.value ? Number(e.target.value) : ""})}/><span className="field-hint">Set this to exclude totals, averages and summary rows below the learner list.</span></td></tr>
                  <tr><th scope="row">Unique learner identifier column</th><td><select value={value.identifierColumn} onChange={(e)=>change(sheet.index,{identifierColumn:e.target.value})}><option value="">No unique identifier — match by name</option>{columns.map((col)=><option key={col} value={col}>{col}{header?.cells.find((cell)=>cell.reference.toUpperCase()===col)?.value ? " — " + header.cells.find((cell)=>cell.reference.toUpperCase()===col)?.value : ""}</option>)}</select></td></tr>
                  <tr><th scope="row">Learner name column</th><td><select value={value.learnerNameColumn} required={!value.identifierColumn} onChange={(e)=>change(sheet.index,{learnerNameColumn:e.target.value})}><option value="">Not provided</option>{columns.map((col)=><option key={col} value={col}>{col}{header?.cells.find((cell)=>cell.reference.toUpperCase()===col)?.value ? " — " + header.cells.find((cell)=>cell.reference.toUpperCase()===col)?.value : ""}</option>)}</select></td></tr>
                  <tr><th scope="row">Grade code column</th><td><select value={value.gradeCodeColumn} onChange={(e)=>change(sheet.index,{gradeCodeColumn:e.target.value})}><option value="">Use selected grade</option>{columns.map((col)=><option key={col} value={col}>{col}</option>)}</select></td></tr>
                </tbody></table></div>
                {grade ? (
                  <div className="table-scroll"><table><thead><tr><th>Learning area</th><th>Maximum</th><th>Column in workbook</th></tr></thead><tbody>
                    {grade.areas.map((area)=><tr key={area.id}><th scope="row">{area.name}{area.required ? <span className="table-secondary">Required</span> : <span className="table-secondary">Optional</span>}</th>
                      <td>{area.maxMark}</td><td><select value={value.areaColumns[area.id] ?? ""} onChange={(e)=>change(sheet.index,{areaColumns:{...value.areaColumns,[area.id]:e.target.value}})}>
                        <option value="">{area.required ? "Choose a column (required)" : "Not mapped"}</option>{columns.map((col)=><option key={col} value={col}>{col}</option>)}
                      </select></td></tr>)}
                  </tbody></table></div>
                ) : <p className="empty-state">Choose the grade to load its configured learning areas.</p>}
                <h4>Worksheet preview</h4>
                <div className="table-scroll"><table><thead><tr><th>Row</th>{previewColumns.map((col)=><th key={col}>{col}</th>)}</tr></thead>
                  <tbody>{previewRows.map((row)=><tr key={row.rowNumber}><th scope="row">{row.rowNumber}</th>{previewColumns.map((col)=>{const cell=row.cells.find((item)=>item.reference.toUpperCase()===col);return <td key={col}>{cell?.value ?? ""}</td>;})}</tr>)}</tbody>
                </table></div>
              </>
            ) : <p className="empty-state">This worksheet will be skipped.</p>}
          </section>
        );
      })}
      <p className="field-hint">Formula cells use their cached workbook values. Required learning areas must be mapped. A unique learner identifier is preferred; if the workbook has none, the system matches an exact learner name only when the match is unique. Duplicate names require manual confirmation. Use the last-row field to exclude worksheet summaries.</p>
      <p className="field-hint">{enabledSheets.length === 0 ? "Include at least one worksheet." : readyToStage ? "All included worksheets have valid mappings." : "Complete every included worksheet: choose its grade, valid header and data rows, a learner identifier or name, and all required learning-area columns. Do not map one source column more than once."}</p>
      {error ? <p className="form-alert" role="alert">The workbook could not be staged ({error.replaceAll("_", " ")}). Your worksheet mappings are preserved. Correct the mapping or try again.</p> : null}
      {success ? <p className="form-notice" role="status">Workbook staging completed. Refreshing the reconciliation review…</p> : null}
      <button className="primary-button" type="submit" disabled={!readyToStage || pending}>{pending ? "Validating and staging…" : "Validate and stage workbook"}</button>
    </form>
  );
}
