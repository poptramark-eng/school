"use client";

import { useMemo, useState } from "react";
import { stageSchoolWorkbookImport } from "@/app/actions/school-imports";

type Area = { id: string; code: string; name: string; maxMark: string; required: boolean };
type Grade = { id: string; code: string; label: string; areas: Area[] };
type PreviewSheet = { index: number; name: string; hidden: boolean; rows: Array<{ rowNumber: number; cells: Array<{ reference: string; value: string; type: string }> }> };
type SheetMapping = { enabled: boolean; gradeId: string; headerRow: number; dataStartRow: number; dataEndRow: number | ""; identifierColumn: string; learnerNameColumn: string; genderColumn: string; gradeCodeColumn: string; areaColumns: Record<string, string> };

type ColumnSuggestion = {
  headerRow: number;
  dataStartRow: number;
  dataEndRow: number | "";
  identifierColumn: string;
  learnerNameColumn: string;
  genderColumn: string;
};

function columnLabel(reference: string): string {
  return reference.replace(/[0-9]/g, "").toUpperCase();
}

function suggestSheetMapping(sheet: PreviewSheet): ColumnSuggestion {
  const rows = sheet.rows;
  const headerPattern = /student\\s*name|learner\\s*name|candidate\\s*name|admission|\\bupi\\b|student\\s*id|candidate\\s*(?:id|no|number)|learning\\s*area|subject|math|english|kisw|science|total|s\\s*\\/\\s*n/i;
  const headerCandidates = rows.filter((row) => row.rowNumber <= 20);
  const scored = headerCandidates.map((row) => ({
    row,
    score: row.cells.filter((cell) => cell.value.trim() && headerPattern.test(cell.value.trim())).length
  })).sort((a, b) => b.score - a.score || a.row.rowNumber - b.row.rowNumber);
  const headerRow = scored[0]?.score ? scored[0].row : rows[0];
  const headerValue = (column: string) => headerRow?.cells.find((cell) => columnLabel(cell.reference) === column)?.value.trim() ?? "";
  const headers = headerRow?.cells ?? [];
  const findHeaderColumn = (pattern: RegExp) => {
    const match = headers.find((cell) => pattern.test(cell.value.trim()));
    return match ? columnLabel(match.reference) : "";
  };
  const learnerNameColumn = findHeaderColumn(/student\\s*name|learner\\s*name|candidate\\s*name|^name$/i);
  const identifierColumn = findHeaderColumn(/\\bupi\\b|learner\\s*(?:id|no)|student\\s*(?:id|no)|admission|candidate\\s*(?:id|no|number)|registration\\s*(?:no|number)/i);
  let genderColumn = findHeaderColumn(/gender|sex|b\\s*\\/\\s*g|boys?\\s*\\/\\s*girls?/i);
  if (!genderColumn) {
    const columns = [...new Set(rows.flatMap((row) => row.cells.map((cell) => columnLabel(cell.reference))))];
    const genderValues = new Set(["B", "G", "M", "F", "BOY", "GIRL", "MALE", "FEMALE"]);
    const likely = columns.filter((column) => {
      const values = rows.filter((row) => row.rowNumber > headerRow.rowNumber && row.rowNumber <= headerRow.rowNumber + 40)
        .map((row) => row.cells.find((cell) => columnLabel(cell.reference) === column)?.value.trim().toUpperCase() ?? "")
        .filter(Boolean);
      const matches = values.filter((value) => genderValues.has(value)).length;
      return matches >= 3 && matches / values.length >= 0.8;
    });
    if (likely.length === 1) genderColumn = likely[0];
  }
  const dataStartRow = rows.find((row) => {
    if (row.rowNumber <= headerRow.rowNumber) return false;
    const name = learnerNameColumn ? row.cells.find((cell) => columnLabel(cell.reference) === learnerNameColumn)?.value.trim() ?? "" : "";
    const gender = genderColumn ? row.cells.find((cell) => columnLabel(cell.reference) === genderColumn)?.value.trim().toUpperCase() ?? "" : "";
    const hasMark = row.cells.some((cell) => cell.type === "number" && columnLabel(cell.reference) !== learnerNameColumn);
    return !!name && hasMark && (!genderColumn || ["B", "G", "M", "F", "BOY", "GIRL", "MALE", "FEMALE"].includes(gender));
  })?.rowNumber ?? headerRow.rowNumber + 1;
  const dataEndRow = genderColumn
    ? rows.filter((row) => {
        if (row.rowNumber < dataStartRow) return false;
        const name = learnerNameColumn ? row.cells.find((cell) => columnLabel(cell.reference) === learnerNameColumn)?.value.trim() ?? "" : "";
        const gender = row.cells.find((cell) => columnLabel(cell.reference) === genderColumn)?.value.trim().toUpperCase() ?? "";
        const hasMark = row.cells.some((cell) => cell.type === "number" && columnLabel(cell.reference) !== learnerNameColumn);
        return !!name && hasMark && ["B", "G", "M", "F", "BOY", "GIRL", "MALE", "FEMALE"].includes(gender);
      }).at(-1)?.rowNumber ?? ""
    : "";
  return {
    headerRow: headerRow?.rowNumber ?? 1,
    dataStartRow,
    dataEndRow,
    identifierColumn,
    learnerNameColumn: learnerNameColumn || "B",
    genderColumn
  };
}

export function WorkbookMappingForm({ schoolId, assessmentId, batchId, sheets, grades }:{
  schoolId: string; assessmentId: string; batchId: string; sheets: PreviewSheet[]; grades: Grade[];
}) {
  const initial = useMemo(() => Object.fromEntries(sheets.filter((sheet) => !sheet.hidden).map((sheet) => {
    const suggestion = suggestSheetMapping(sheet);
    return [String(sheet.index), {
      enabled: false, gradeId: grades[0]?.id ?? "", ...suggestion,
      gradeCodeColumn: "", areaColumns: {}
    } satisfies SheetMapping];
  })), [sheets, grades]);
  const [mappings, setMappings] = useState<Record<string, SheetMapping>>(initial);
  const enabled = Object.entries(mappings).filter(([, value]) => value.enabled && value.gradeId);
  const mappingJson = JSON.stringify({ sheets: enabled.map(([index, value]) => ({
    sheetIndex: Number(index), gradeId: value.gradeId, headerRow: value.headerRow, dataStartRow: value.dataStartRow,
    identifierColumn: value.identifierColumn, learnerNameColumn: value.learnerNameColumn,
    genderColumn: value.genderColumn, gradeCodeColumn: value.gradeCodeColumn,
    dataEndRow: value.dataEndRow || undefined,
    areas: Object.entries(value.areaColumns).map(([areaId, column]) => ({ areaId, column }))
  })) });
  function change(index: number, patch: Partial<SheetMapping>) {
    setMappings((current) => ({ ...current, [String(index)]: { ...current[String(index)], ...patch } }));
  }
  return (
    <form action={stageSchoolWorkbookImport} className="workspace-section workspace-section--spaced">
      <input type="hidden" name="schoolId" value={schoolId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <input type="hidden" name="batchId" value={batchId} />
      <input type="hidden" name="mappingJson" value={mappingJson} />
      <p className="field-hint">Enable each worksheet that contains your assigned results. Map the learner identifier and the learning areas you teach. Only candidates in your assigned class streams and learning areas are staged; existing results for other teachers are preserved.</p>
      {sheets.filter((sheet) => !sheet.hidden).map((sheet) => {
        const value = mappings[String(sheet.index)];
        const grade = grades.find((item) => item.id === value?.gradeId);
        const header = sheet.rows.find((row) => row.rowNumber === value?.headerRow);
        const previewRows = [...sheet.rows.slice(0, 8), ...sheet.rows.slice(-8)]
          .filter((row, index, rows) => rows.findIndex((item) => item.rowNumber === row.rowNumber) === index);
        const columns = [...new Set(sheet.rows.flatMap((row) => row.cells.map((cell) => cell.reference.toUpperCase())))].sort((a,b) => {
          const n=(v:string)=>[...v].reduce((x,c)=>x*26+c.charCodeAt(0)-64,0); return n(a)-n(b);
        });
        const previewColumns = [...new Set([
          value?.identifierColumn, value?.learnerNameColumn, value?.genderColumn, value?.gradeCodeColumn,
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
                  <tr><th scope="row">Gender / sex column</th><td><select value={value.genderColumn} onChange={(e)=>change(sheet.index,{genderColumn:e.target.value})}><option value="">Not provided</option>{columns.map((col)=><option key={col} value={col}>{col}{header?.cells.find((cell)=>cell.reference.toUpperCase()===col)?.value ? " — " + header.cells.find((cell)=>cell.reference.toUpperCase()===col)?.value : ""}</option>)}</select></td></tr>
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
      <p className="field-hint">Formula cells use their cached workbook values. Required learning areas must be mapped. A unique learner identifier is preferred; if the workbook has none, the system matches exact learner name and gender only when the match is unique. Ambiguous identities require manual confirmation. Use the last-row field to exclude worksheet summaries.</p>
      <button className="primary-button" type="submit" disabled={enabled.length === 0}>Validate and stage workbook</button>
    </form>
  );
}
