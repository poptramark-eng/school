"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { stageCouncilWorkbookImport } from "@/app/actions/council-imports";

type Area = { id:string; code:string; name:string; maxMark:string; required:boolean };
type Grade = { id:string; code:string; label:string; areas:Area[] };
type School = { participationId:string; schoolId:string; name:string; officialCode:string|null; grades:Grade[] };
type Sheet = { index:number; name:string; hidden:boolean; rows:Array<{rowNumber:number;cells:Array<{reference:string;value:string;type:string}>}> };
type Mapping = { classification:"UNCLASSIFIED"|"IGNORED"|"INCLUDED"; participationId:string; gradeId:string; headerRow:number; dataStartRow:number; identifierColumn:string; learnerNameColumn:string; gradeCodeColumn:string; areaColumns:Record<string,string> };

function columnNumber(value:string){return [...value].reduce((total,char)=>total*26+char.charCodeAt(0)-64,0);}

export function CouncilWorkbookMappingForm({councilId,assessmentId,batchId,sheets,schools}:{
  councilId:string;assessmentId:string;batchId:string;sheets:Sheet[];schools:School[];
}) {
  const initial=useMemo(()=>Object.fromEntries(sheets.filter(sheet=>!sheet.hidden).map(sheet=>{
    const first=sheet.rows[0]?.rowNumber??1;
    
    return [String(sheet.index),{
      classification:"UNCLASSIFIED" as const,participationId:"",gradeId:"",
      headerRow:first,dataStartRow:first+1,identifierColumn:"",learnerNameColumn:"",gradeCodeColumn:"",areaColumns:{}
    } satisfies Mapping];
  })),[sheets]);
  const [mappings,setMappings]=useState<Record<string,Mapping>>(initial);
  const router=useRouter();
  const [error,setError]=useState("");
  const [pending,startTransition]=useTransition();
  const dirty=JSON.stringify(mappings)!==JSON.stringify(initial);
  useEffect(()=>{
    if(!dirty||pending)return;
    const warnBeforeLeaving=(event:BeforeUnloadEvent)=>{
      event.preventDefault();
      event.returnValue="";
    };
    window.addEventListener("beforeunload",warnBeforeLeaving);
    return ()=>window.removeEventListener("beforeunload",warnBeforeLeaving);
  },[dirty,pending]);
  const hydrated=useSyncExternalStore(()=>()=>{},()=>true,()=>false);
  const entries=Object.entries(mappings);
  const included=entries.filter(([,value])=>value.classification==="INCLUDED");
  const ignoredSheetIndexes=entries.filter(([,value])=>value.classification==="IGNORED").map(([index])=>Number(index));
  const allClassified=entries.every(([,value])=>value.classification!=="UNCLASSIFIED");
  const readyToStage=allClassified&&included.length>0&&included.every(([index,value])=>{
    const sheet=sheets.find(item=>String(item.index)===index);
    const school=schools.find(item=>item.participationId===value.participationId);
    const grade=school?.grades.find(item=>item.id===value.gradeId);
    const header=sheet?.rows.find(row=>row.rowNumber===value.headerRow);
    const availableColumns=new Set((header?.cells??[]).map(cell=>cell.reference.toUpperCase()));
    const mappedColumns=[value.identifierColumn,value.learnerNameColumn,value.gradeCodeColumn,...Object.values(value.areaColumns)].filter(Boolean);
    return Boolean(sheet&&grade&&value.participationId&&value.gradeId&&value.identifierColumn&&
      Number.isInteger(value.headerRow)&&value.headerRow>=1&&Number.isInteger(value.dataStartRow)&&value.dataStartRow>value.headerRow&&
      sheet.rows.some(row=>row.rowNumber>=value.dataStartRow)&&
      mappedColumns.every(column=>availableColumns.has(column.toUpperCase()))&&
      new Set(mappedColumns).size===mappedColumns.length&&
      grade.areas.filter(area=>area.required).every(area=>Boolean(value.areaColumns[area.id])));
  });
  const mappingJson=JSON.stringify({ignoredSheetIndexes,sheets:included.map(([index,value])=>({
    sheetIndex:Number(index),participationId:value.participationId,gradeId:value.gradeId,
    headerRow:value.headerRow,dataStartRow:value.dataStartRow,identifierColumn:value.identifierColumn,
    ...(value.learnerNameColumn?{learnerNameColumn:value.learnerNameColumn}:{}),
    ...(value.gradeCodeColumn?{gradeCodeColumn:value.gradeCodeColumn}:{}),
    areas:Object.entries(value.areaColumns).map(([areaId,column])=>({areaId,column}))
  }))});
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(pending||!readyToStage)return;
    setError("");
    const formData=new FormData(event.currentTarget);
    startTransition(async()=>{
      try {
        const result=await stageCouncilWorkbookImport(formData);
        if(result.ok){
          router.push("/workspace/councils/"+councilId+"/assessments/"+assessmentId+"/imports/"+batchId+"?staged=1");
          router.refresh();
          return;
        }
        setError(result.code);
      } catch {
        setError("staging_failed");
      }
    });
  }
  function change(index:number,patch:Partial<Mapping>){
    setMappings(current=>({...current,[String(index)]:{...current[String(index)],...patch}}));
  }

  return (
    <form onSubmit={submit} className="workspace-section workspace-section--spaced" data-hydrated={hydrated?"true":"false"} aria-busy={pending}>
      <input type="hidden" name="councilId" value={councilId}/>
      <input type="hidden" name="assessmentId" value={assessmentId}/>
      <input type="hidden" name="batchId" value={batchId}/>
      <input type="hidden" name="mappingJson" value={mappingJson}/>
      <p className="form-help">Classify every visible worksheet as either ignored or data-bearing. Each included worksheet must map to one participating school and one eligible grade. Multiple worksheets may map to the same school and grade; duplicates will be flagged for review.</p>
      {sheets.map(sheet=>{
        const value=mappings[String(sheet.index)];
        if(sheet.hidden||!value)return <section className="grade-config" key={sheet.index}><h3>{sheet.name}</h3><p className="empty-state">Hidden worksheet — excluded from import mapping.</p></section>;
        const school=schools.find(item=>item.participationId===value.participationId);
        const grade=school?.grades.find(item=>item.id===value.gradeId);
        const header=sheet.rows.find(row=>row.rowNumber===value.headerRow);
        const columns=[...new Set((header?.cells??[]).map(cell=>cell.reference.toUpperCase()))].sort((a,b)=>columnNumber(a)-columnNumber(b));
        const preview=sheet.rows.filter(row=>row.rowNumber===value.headerRow||row.rowNumber>=value.dataStartRow).slice(0,7);
        return (
          <section className="grade-config" key={sheet.index} aria-label={"Mapping for "+sheet.name}>
            <div className="grade-config-heading"><h3>{sheet.name}</h3><label>Worksheet classification <select value={value.classification} onChange={event=>change(sheet.index,{classification:event.target.value as Mapping["classification"],participationId:"",gradeId:"",identifierColumn:"",areaColumns:{}})}><option value="UNCLASSIFIED">Choose classification</option><option value="IGNORED">Ignore worksheet</option><option value="INCLUDED">Map worksheet</option></select></label></div>
            {value.classification==="INCLUDED"?<>
              <div className="table-scroll"><table className="overview-table"><tbody>
                <tr><th scope="row">Participating school</th><td><select value={value.participationId} onChange={event=>change(sheet.index,{participationId:event.target.value,gradeId:"",areaColumns:{}})} required>
                  <option value="">Choose school</option>{schools.map(item=><option key={item.participationId} value={item.participationId}>{item.name}{item.officialCode?" · "+item.officialCode:""}</option>)}
                </select></td></tr>
                <tr><th scope="row">Assessment grade</th><td><select value={value.gradeId} onChange={event=>change(sheet.index,{gradeId:event.target.value,areaColumns:{}})} required>
                  <option value="">Choose grade</option>{(school?.grades??[]).map(item=><option key={item.id} value={item.id}>{item.label} ({item.code})</option>)}
                </select></td></tr>
                <tr><th scope="row">Header row</th><td><input type="number" min="1" max="10000" value={value.headerRow} onChange={event=>change(sheet.index,{headerRow:Number(event.target.value)})}/></td></tr>
                <tr><th scope="row">First data row</th><td><input type="number" min="2" max="10000" value={value.dataStartRow} onChange={event=>change(sheet.index,{dataStartRow:Number(event.target.value)})}/></td></tr>
                <tr><th scope="row">Stable learner identifier</th><td><select value={value.identifierColumn} onChange={event=>change(sheet.index,{identifierColumn:event.target.value})}><option value="">Choose column</option>{columns.map(col=><option key={col} value={col}>{col}</option>)}</select></td></tr>
                <tr><th scope="row">Learner name (review only)</th><td><select value={value.learnerNameColumn} onChange={event=>change(sheet.index,{learnerNameColumn:event.target.value})}><option value="">Not provided</option>{columns.map(col=><option key={col} value={col}>{col}</option>)}</select></td></tr>
                <tr><th scope="row">Grade code (optional check)</th><td><select value={value.gradeCodeColumn} onChange={event=>change(sheet.index,{gradeCodeColumn:event.target.value})}><option value="">Use mapped grade</option>{columns.map(col=><option key={col} value={col}>{col}</option>)}</select></td></tr>
              </tbody></table></div>
              {grade?<div className="table-scroll"><table><thead><tr><th>Learning area</th><th>Maximum</th><th>Workbook column</th></tr></thead><tbody>
                {grade.areas.map(area=><tr key={area.id}><th scope="row">{area.name}<span className="table-secondary">{area.required?"Required":"Optional"}</span></th><td>{area.maxMark}</td><td><select value={value.areaColumns[area.id]??""} onChange={event=>change(sheet.index,{areaColumns:{...value.areaColumns,[area.id]:event.target.value}})}><option value="">{area.required?"Choose column (required)":"Not mapped"}</option>{columns.map(col=><option key={col} value={col}>{col}</option>)}</select></td></tr>)}
              </tbody></table></div>:<p className="empty-state">Choose a school and grade to load configured learning areas.</p>}
              <h4>Worksheet preview</h4><div className="table-scroll"><table><thead><tr><th>Row</th>{columns.slice(0,12).map(col=><th key={col}>{col}</th>)}</tr></thead><tbody>
                {preview.map(row=><tr key={row.rowNumber}><th scope="row">{row.rowNumber}</th>{columns.slice(0,12).map(col=><td key={col}>{row.cells.find(cell=>cell.reference.toUpperCase()===col)?.value??""}</td>)}</tr>)}
              </tbody></table></div>
            </>:value.classification==="IGNORED"?<p className="empty-state">Explicitly classified as ignored. This worksheet will not be staged and its classification will be retained in the import record.</p>:<p className="empty-state">Choose whether this worksheet contains results for this assessment or should be excluded.</p>}
          </section>
        );
      })}
      <p className="field-hint">Learners are matched only within the mapped school and grade using their registered learner identifier. Names are used for mismatch warnings, never as an automatic identity key. Every unresolved duplicate or mismatch blocks commit.</p>
      <p className="field-hint">{allClassified?"All visible worksheets are classified.":"Classify every visible worksheet before continuing."} {allClassified&&!readyToStage?"Complete the school, grade, learner identifier, header/data rows and every required learning-area column. Each source column can be mapped only once.":""}</p>
      {error?<p className="form-alert" role="alert">The council workbook could not be staged ({error.replaceAll("_"," ")}). Your worksheet classifications and mappings are preserved. Correct the mapping or try again.</p>:null}
      <button className="primary-button" type="submit" disabled={!readyToStage||pending}>{pending?"Validating and reconciling…":"Validate and reconcile workbook"}</button>
    </form>
  );
}
