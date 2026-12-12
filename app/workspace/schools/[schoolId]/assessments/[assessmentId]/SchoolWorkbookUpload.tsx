"use client";

import { useState } from "react";
import { useUnsavedChangesGuard } from "@/lib/client/use-unsaved-changes-guard";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import { createSchoolWorkbookUpload, completeSchoolWorkbookUpload } from "@/app/actions/school-imports";

const MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MAX_BYTES = 8 * 1024 * 1024;

export function SchoolWorkbookUpload({ schoolId, assessmentId }: { schoolId: string; assessmentId: string }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useUnsavedChangesGuard(Boolean(file), false, {
    guardOtherFormSubmissions: true,
    ignoreFormSelector: ".school-workbook-upload-form",
    message: "You have a selected or uploading workbook. Leave this page and discard the current upload?"
  });

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true); setError(""); setMessage("Checking school access…");
    let cleanupUploadedFile: (() => Promise<unknown>) | undefined;
    try {
      if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > MAX_BYTES || file.size < 22) {
        setError("Choose a valid .xlsx workbook no larger than 8 MiB.");
        return;
      }
      const signed = await createSchoolWorkbookUpload({
        schoolId, assessmentId, originalName: file.name, byteSize: file.size, mimeType: file.type
      });
      if (!signed.ok) {
        setError(signed.error === "forbidden_or_locked" ? "Workbook import is unavailable for this school or assessment." :
          signed.error === "storage_unavailable" ? "Private file storage is temporarily unavailable." :
          "The workbook could not be prepared for upload.");
        return;
      }
      setMessage("Uploading workbook securely…");
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if (!url || !key) throw new Error("Storage client configuration is unavailable.");
      const supabase = createBrowserClient(url, key);
      const uploaded = await supabase.storage.from("school-assessment-imports")
        .uploadToSignedUrl(signed.path, signed.token, file, { contentType: MIME });
      if (uploaded.error) throw new Error("The workbook upload did not complete.");
      cleanupUploadedFile = () => supabase.storage.from("school-assessment-imports").remove([signed.path]);
      setMessage("Checking workbook structure…");
      const completed = await completeSchoolWorkbookUpload({
        schoolId, assessmentId, storageKey: signed.path, originalName: file.name, byteSize: file.size
      });
      if (!completed.ok) {
        await cleanupUploadedFile().catch(() => undefined);
        cleanupUploadedFile = undefined;
        throw new Error(completed.error === "file_size_mismatch" ? "The uploaded file size did not match the selected file." :
          completed.error === "no_visible_sheets" ? "The workbook has no visible worksheets with data." :
          completed.error === "forbidden_or_locked" ? "The assessment is no longer open for workbook import." :
          "The workbook is invalid or could not be registered.");
      }
      setMessage("Workbook received. Opening its worksheet preview…");
      setFile(null);
      router.push("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + completed.batchId);
      router.refresh();
    } catch (caught) {
      if (cleanupUploadedFile) await cleanupUploadedFile().catch(() => undefined);
      setError(caught instanceof Error ? caught.message : "The upload failed. Try again.");
    } finally {
      setBusy(false);
      setMessage("");
    }
  }

  return (
    <form className="admin-form school-workbook-upload-form" onSubmit={submit}>
      <label htmlFor="school-workbook-file">Excel workbook (.xlsx)</label>
      <input id="school-workbook-file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(event) => setFile(event.target.files?.[0] ?? null)} disabled={busy} required />
      <p className="field-hint">Private upload · Maximum 8 MiB · XLSX only. Macro-enabled and externally linked workbooks are rejected.</p>
      {message ? <p role="status" className="form-notice">{message}</p> : null}
      {error ? <p role="alert" className="form-alert">{error}</p> : null}
      <button className="primary-button" type="submit" disabled={!file || busy}>{busy ? "Processing…" : "Upload workbook"}</button>
    </form>
  );
}
