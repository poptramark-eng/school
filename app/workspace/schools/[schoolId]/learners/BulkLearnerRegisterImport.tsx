"use client";

import { useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import {
  commitSchoolLearnerRegisterImport,
  previewSchoolLearnerRegisterImport
} from "@/app/actions/school-learner-register-import";
import type {
  LearnerRegisterImportRowInput,
  LearnerRegisterImportPreview,
  LearnerRegisterImportPreviewRow
} from "@/lib/modules/learner-registry";

const statusLabels: Record<LearnerRegisterImportPreviewRow["status"], string> = {
  INVALID: "Invalid",
  DUPLICATE_IDENTIFIER: "Duplicate identifier",
  IDENTITY_CONFLICT: "Name conflict",
  ENROLMENT_CONFLICT: "Enrolment conflict",
  ALREADY_ENROLLED: "Already enrolled",
  MATCHED_EXISTING: "Existing learner",
  NEW_LEARNER: "New learner",
  EXCLUDED: "Excluded"
};

const statusIsBlocking = (status: LearnerRegisterImportPreviewRow["status"]) =>
  ["INVALID", "DUPLICATE_IDENTIFIER", "IDENTITY_CONFLICT", "ENROLMENT_CONFLICT"].includes(status);

export function BulkLearnerRegisterImport({ schoolId }: { schoolId: string }) {
  const router = useRouter();
  const [rows, setRows] = useState<LearnerRegisterImportRowInput[]>([]);
  const [preview, setPreview] = useState<LearnerRegisterImportPreview | null>(null);
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [fileName, setFileName] = useState("");

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setPending(true);
    setError("");
    setNotice("");
    setPreview(null);
    setRows([]);
    setFileName(file.name);
    try {
      const formData = new FormData();
      formData.set("schoolId", schoolId);
      formData.set("file", file);
      const response = await fetch("/api/school-learners/register-import/preview", {
        method: "POST",
        body: formData
      });
      const parsed = await response.json() as
        | { ok: true; rows: LearnerRegisterImportRowInput[] }
        | { ok: false; code: string; message: string };
      if (!response.ok || !parsed.ok) {
        if (!parsed.ok && parsed.code === "unauthenticated") router.push("/login");
        setError(parsed.ok ? "The workbook could not be processed." : parsed.message);
        return;
      }
      setRows(parsed.rows);
      const checked = await previewSchoolLearnerRegisterImport(schoolId, parsed.rows);
      if (!checked.ok) {
        if (checked.code === "unauthenticated") router.push("/login");
        setError(checked.message);
        return;
      }
      setPreview(checked.preview);
    } catch {
      setError("The workbook could not be processed. Check the file and try again.");
    } finally {
      setPending(false);
      input.value = "";
    }
  }

  function updateRow(index: number, patch: Partial<LearnerRegisterImportRowInput>) {
    setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
    setDirty(true);
    setNotice("");
  }

  async function revalidate() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const checked = await previewSchoolLearnerRegisterImport(schoolId, rows);
      if (!checked.ok) {
        if (checked.code === "unauthenticated") router.push("/login");
        setError(checked.message);
        return;
      }
      setPreview(checked.preview);
      setRows(checked.preview.rows);
      setDirty(false);
    } catch {
      setError("Validation could not be completed. Your edits are preserved; try again.");
    } finally {
      setPending(false);
    }
  }

  async function commit() {
    if (pending || dirty || !preview?.canCommit) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await commitSchoolLearnerRegisterImport(schoolId, preview.rows);
      if (!result.ok) {
        setError(result.message);
        if (result.preview) {
          setPreview(result.preview);
          setRows(result.preview.rows);
          setDirty(false);
        }
        if (result.code === "unauthenticated") router.push("/login");
        return;
      }
      setNotice(`Import completed. ${result.created} new learner identities created, ${result.enrolled} enrolments created, ${result.matched} existing learners matched, ${result.alreadyEnrolled} already enrolled, and ${result.excluded} rows excluded.`);
      setRows([]);
      setPreview(null);
      setFileName("");
      router.refresh();
    } catch {
      setError("The import could not be completed. No partial changes were saved; try again.");
    } finally {
      setPending(false);
    }
  }

  function reset() {
    if (pending) return;
    setRows([]);
    setPreview(null);
    setDirty(false);
    setError("");
    setNotice("");
    setFileName("");
  }

  return (
    <section className="workspace-section" aria-labelledby="bulk-register-import-title">
      <div className="section-heading">
        <h2 id="bulk-register-import-title">Import learner register</h2>
        <p>Optional bulk onboarding</p>
      </div>
      <p className="field-hint">Use the XLSX template. Required columns are Learner Identifier and Learner Name; Gender is optional. Imports are limited to 1,000 learner rows and 8 MiB. Formula cells are not accepted.</p>
      <p><a className="text-button" href="/api/school-learners/template">Download XLSX template</a></p>
      <label htmlFor="learner-register-workbook">Choose learner register workbook</label>
      <input
        id="learner-register-workbook"
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={upload}
        disabled={pending}
      />
      {fileName ? <p className="field-hint">Selected file: {fileName}</p> : null}
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      {notice ? <p className="form-notice" role="status">{notice}</p> : null}
      {pending ? <p className="field-hint" role="status">Processing learner register…</p> : null}
      {preview ? (
        <>
          <div className="section-heading">
            <h3>Validation preview</h3>
            <p>{preview.rows.length} rows</p>
          </div>
          <p className="field-hint">
            New: {preview.counts.NEW_LEARNER} · Existing: {preview.counts.MATCHED_EXISTING} · Already enrolled: {preview.counts.ALREADY_ENROLLED} · Duplicate: {preview.counts.DUPLICATE_IDENTIFIER} · Name conflicts: {preview.counts.IDENTITY_CONFLICT} · Enrolment conflicts: {preview.counts.ENROLMENT_CONFLICT} · Invalid: {preview.counts.INVALID} · Excluded: {preview.counts.EXCLUDED}
          </p>
          <p className="field-hint">Correct invalid values or exclude rows you do not want to import, then revalidate. Existing learner names and recorded demographic values are never overwritten.</p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr><th scope="col">Include</th><th scope="col">Row</th><th scope="col">Learner identifier</th><th scope="col">Learner name</th><th scope="col">Gender</th><th scope="col">Validation</th></tr>
              </thead>
              <tbody>
                {preview.rows.map((row, index) => (
                  <tr key={row.rowNumber}>
                    <td><input aria-label={`Include worksheet row ${row.rowNumber}`} type="checkbox" checked={row.included} onChange={(event) => updateRow(index, { included: event.currentTarget.checked })} disabled={pending} /></td>
                    <td>{row.rowNumber}</td>
                    <td><input aria-label={`Learner identifier in row ${row.rowNumber}`} value={row.learnerIdentifier} maxLength={64} onChange={(event) => updateRow(index, { learnerIdentifier: event.currentTarget.value })} disabled={pending || !row.included} /></td>
                    <td><input aria-label={`Learner name in row ${row.rowNumber}`} value={row.displayName} maxLength={160} onChange={(event) => updateRow(index, { displayName: event.currentTarget.value })} disabled={pending || !row.included} /></td>
                    <td>
                      <select aria-label={`Gender in row ${row.rowNumber}`} value={String(row.genderCode ?? "")} onChange={(event) => updateRow(index, { genderCode: event.currentTarget.value || null })} disabled={pending || !row.included}>
                        <option value="">Not recorded</option><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option>
                      </select>
                    </td>
                    <td>
                      <strong>{statusLabels[row.status]}</strong>
                      {row.message ? <div className="field-hint">{row.message}</div> : null}
                      {statusIsBlocking(row.status) && row.included ? <span className="sr-only">Action required</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="inline-admin-form">
            <button className="secondary-button" type="button" onClick={revalidate} disabled={pending || !dirty}>
              {pending ? "Validating…" : "Revalidate changes"}
            </button>
            <button className="primary-button" type="button" onClick={commit} disabled={pending || dirty || !preview.canCommit}>
              {pending ? "Committing…" : "Commit learner register"}
            </button>
            <button className="text-button" type="button" onClick={reset} disabled={pending}>Discard import</button>
          </div>
          {!preview.canCommit ? <p className="form-alert" role="alert">Resolve or exclude all blocking rows before committing. No learner records have been changed.</p> : null}
          {dirty ? <p className="field-hint" role="status">You have unsaved preview edits. Revalidate before committing.</p> : null}
        </>
      ) : null}
    </section>
  );
}
