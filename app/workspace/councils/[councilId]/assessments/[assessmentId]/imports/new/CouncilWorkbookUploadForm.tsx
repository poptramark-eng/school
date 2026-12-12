"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createCouncilWorkbookUpload, completeCouncilWorkbookUpload } from "@/app/actions/council-imports";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MAX_BYTES = 8 * 1024 * 1024;

export function CouncilWorkbookUploadForm({ councilId, assessmentId }:{ councilId:string; assessmentId:string }) {
  const [file,setFile]=useState<File|null>(null);
  const [hydrated,setHydrated]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  const router=useRouter();

  useEffect(()=>{const frame=window.requestAnimationFrame(()=>setHydrated(true));return()=>window.cancelAnimationFrame(frame);},[]);

  useEffect(()=>{
    if(!file||busy)return;
    const warnBeforeLeaving=(event:BeforeUnloadEvent)=>{
      event.preventDefault();
      event.returnValue="";
    };
    window.addEventListener("beforeunload",warnBeforeLeaving);
    return ()=>window.removeEventListener("beforeunload",warnBeforeLeaving);
  },[file,busy]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if(!file){setError("Choose an Excel workbook first.");return;}
    if(!file.name.toLowerCase().endsWith(".xlsx") || file.size<22 || file.size>MAX_BYTES){
      setError("Choose a valid .xlsx workbook no larger than 8 MiB.");return;
    }
    setBusy(true);
    let cleanupUploadedFile: (() => Promise<unknown>) | undefined;
    setStatus("Preparing a secure upload…");
    try {
      const prepared=await createCouncilWorkbookUpload({
        councilId,assessmentId,originalName:file.name,byteSize:file.size,mimeType:file.type
      });
      if(!prepared.ok){setError(prepared.error.replaceAll("_"," "));return;}
      setStatus("Uploading workbook…");
      const supabase=createSupabaseBrowserClient();
      const uploaded=await supabase.storage.from("school-assessment-imports")
        .uploadToSignedUrl(prepared.path,prepared.token,file,{contentType:MIME,upsert:false});
      if(uploaded.error){setError("The workbook could not be uploaded. Try again.");return;}
      cleanupUploadedFile = () => supabase.storage.from("school-assessment-imports").remove([prepared.path]);
      setStatus("Checking workbook structure and registering the import…");
      const completed=await completeCouncilWorkbookUpload({
        councilId,assessmentId,storageKey:prepared.path,originalName:file.name,byteSize:file.size
      });
      if(!completed.ok){
        await cleanupUploadedFile().catch(() => undefined);
        cleanupUploadedFile = undefined;
        setError(completed.error.replaceAll("_"," "));
        return;
      }
      setFile(null);
      router.push("/workspace/councils/"+councilId+"/assessments/"+assessmentId+"/imports/"+completed.batchId);
      router.refresh();
    } catch {
      if (cleanupUploadedFile) await cleanupUploadedFile().catch(() => undefined);
      setError("The upload could not be completed. No import was confirmed.");
    } finally {setBusy(false);setStatus("");}
  }

  return (
    <form className="admin-form" onSubmit={submit} data-hydrated={hydrated}>
      <label htmlFor="council-workbook">Consolidated council workbook (.xlsx)</label>
      <input id="council-workbook" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(event)=>setFile(event.target.files?.[0]??null)} disabled={busy}/>
      <p className="field-hint">Limits: 8 MiB, 50 worksheets, 10,000 rows per worksheet, and 5,000 mapped candidate rows / 50,000 mapped cells per import. The original workbook is stored privately and its SHA-256 checksum is recorded. Upload does not import or publish results.</p>
      {status?<p className="form-notice" role="status" aria-live="polite">{status}</p>:null}
      {error?<p className="form-alert" role="alert">{error}</p>:null}
      <button className="primary-button" type="submit" disabled={busy||!file}>{busy?"Uploading workbook…":"Upload workbook"}</button>
    </form>
  );
}
