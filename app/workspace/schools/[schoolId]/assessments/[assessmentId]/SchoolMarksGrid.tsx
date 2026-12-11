"use client";

import { useActionState, useEffect, useState, useTransition, type FormEvent } from "react";
import { saveSchoolMarksGrid } from "@/app/actions/school-results-batch";

type GridState = { status: "idle" | "saved" | "error"; message: string; errors: Record<string, string>; savedVersion?: number; saveToken?: string };
const initialSchoolMarksGridState: GridState = { status: "idle", message: "", errors: {}, savedVersion: 0 };

type Area = { id: string; name: string; maxMark: string; required: boolean };
type SavedResult = { areaId: string; markState: string; numericMark: string | null };
type CandidateRow = { id: string; learnerName: string; results: SavedResult[] };

function MarkCell({
  candidateId,
  area,
  saved,
  error,
  disabled,
  onDirty
}: {
  candidateId: string;
  area: Area;
  saved?: SavedResult;
  error?: string;
  disabled: boolean;
  onDirty: () => void;
}) {
  const initialState = saved?.markState ?? "MISSING";
  const [markState, setMarkState] = useState(initialState);
  const [numericMark, setNumericMark] = useState(saved?.numericMark ?? "");
  const state = ["RECORDED", "MISSING", "EXEMPT", "NOT_ASSESSED", "INVALID"].includes(markState) ? markState : "MISSING";
  const cellKey = candidateId + ":" + area.id;

  return (
    <div className="marks-grid-cell">
      <input type="hidden" name="candidateId" value={candidateId} />
      <input type="hidden" name="areaId" value={area.id} />
      <input type="hidden" name="originalMarkState" value={initialState} />
      <input type="hidden" name="originalNumericMark" value={saved?.numericMark ?? ""} />
      <label className="sr-only" htmlFor={"state-" + cellKey}>Mark state for {area.name}</label>
      <select
        id={"state-" + cellKey}
        name="markState"
        value={state}
        disabled={disabled}
        aria-invalid={!!error}
        aria-describedby={error ? "error-" + cellKey : undefined}
        onChange={(event) => {
          const nextState = event.target.value;
          setMarkState(nextState);
          if (nextState !== "RECORDED") setNumericMark("");
          onDirty();
        }}
      >
        <option value="RECORDED">Recorded</option>
        <option value="MISSING">Missing</option>
        <option value="EXEMPT">Exempt</option>
        <option value="NOT_ASSESSED">Not assessed</option>
        <option value="INVALID">Invalid — choose a valid state</option>
      </select>
      <label className="sr-only" htmlFor={"mark-" + cellKey}>Numeric mark for {area.name}, maximum {area.maxMark}</label>
      <input
        id={"mark-" + cellKey}
        name="numericMark"
        type="number"
        min="0"
        max={area.maxMark}
        step="0.001"
        value={numericMark}
        disabled={disabled}
        onChange={(event) => { setNumericMark(event.target.value); onDirty(); }}
        required={state === "RECORDED"}
        readOnly={state !== "RECORDED"}
        placeholder={"0–" + area.maxMark}
        aria-describedby={"hint-" + cellKey + (error ? " error-" + cellKey : "")}
        aria-invalid={!!error}
      />
      <span id={"hint-" + cellKey} className="sr-only">
        {area.required ? "Required learning area. " : "Optional learning area. "}
        {state === "RECORDED" ? "Enter a numeric mark, including zero if earned." : "No numeric mark is used for this state."}
      </span>
    </div>
  );
}

export function SchoolMarksGrid({
  schoolId,
  assessmentId,
  participationId,
  gradeId,
  gradeLabel,
  streamId,
  streamLabel,
  areas,
  candidates,
  batchLabel
}: {
  schoolId: string;
  assessmentId: string;
  participationId: string;
  gradeId: string;
  gradeLabel: string;
  streamId: string | null;
  streamLabel: string;
  areas: Area[];
  candidates: CandidateRow[];
  batchLabel: string;
}) {
  const [state, formAction, actionPending] = useActionState(saveSchoolMarksGrid, initialSchoolMarksGridState);
  const [transitionPending, startTransition] = useTransition();
  const pending = actionPending || transitionPending;
  const [editVersion, setEditVersion] = useState(0);
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  };
  const dirty = editVersion !== (state.savedVersion ?? 0);

  useEffect(() => {
    if (!dirty || pending) return;
    const message = "You have unsaved marks. Leave this page and discard your changes?";
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const guardLinkNavigation = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      if (new URL(link.href, window.location.href).href === window.location.href) return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    const guardOtherFormSubmissions = (event: SubmitEvent) => {
      if (!(event.target instanceof HTMLFormElement) || event.target.matches("form.marks-grid-form")) return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    document.addEventListener("click", guardLinkNavigation, true);
    document.addEventListener("submit", guardOtherFormSubmissions, true);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeLeaving);
      document.removeEventListener("click", guardLinkNavigation, true);
      document.removeEventListener("submit", guardOtherFormSubmissions, true);
    };
  }, [dirty, pending]);

  if (!areas.length || !candidates.length) return null;

  return (
    <section className="workspace-section marks-grid-section" aria-label={gradeLabel + ", " + streamLabel + " marks grid"}>
      <div className="section-heading">
        <h3>{gradeLabel} · {streamLabel}</h3>
        <p>{candidates.length} learners · {areas.length} learning areas · {batchLabel}</p>
      </div>
      <p className="field-hint">
        Move through the cells with Tab and Shift+Tab. Choose a mark state for each learning area; recorded zero is a valid numeric mark. Save applies every changed cell in this batch together.
      </p>
      <form onSubmit={handleSubmit} className="marks-grid-form" data-grade-id={gradeId} data-stream-id={streamId ?? "none"}>
        <input type="hidden" name="schoolId" value={schoolId} />
        <input type="hidden" name="assessmentId" value={assessmentId} />
        <input type="hidden" name="participationId" value={participationId} />
        <input type="hidden" name="gradeId" value={gradeId} />
        <input type="hidden" name="streamId" value={streamId ?? ""} />
        <input type="hidden" name="editVersion" value={editVersion} />
        <div className="table-scroll">
          <table className="marks-grid-table">
            <thead>
              <tr>
                <th scope="col">Learner</th>
                {areas.map((area) => (
                  <th scope="col" key={area.id}>
                    {area.name}
                    <span className="table-secondary">{area.required ? "Required" : "Optional"} · max {area.maxMark}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {candidates.map((candidate) => (
                <tr key={candidate.id}>
                  <th scope="row">{candidate.learnerName}</th>
                  {areas.map((area) => (
                    <td key={area.id}>
                      <MarkCell
                        key={candidate.id + ":" + area.id + ":" + (state.saveToken ?? "")}
                        candidateId={candidate.id}
                        area={area}
                        saved={candidate.results.find((result) => result.areaId === area.id)}
                        error={state.errors[candidate.id + ":" + area.id]}
                        disabled={pending}
                        onDirty={() => setEditVersion((version) => version + 1)}
                      />
                      {state.errors[candidate.id + ":" + area.id] ? (
                        <span id={"error-" + candidate.id + ":" + area.id} className="field-error" role="alert">{state.errors[candidate.id + ":" + area.id]}</span>
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {state.status === "error" ? <p className="form-alert" role="alert">{state.message}</p> : null}
        {state.status === "saved" && !dirty ? <p className="form-notice" role="status">{state.message}</p> : null}
        <div className="marks-grid-actions" aria-busy={pending}>
          <div className="marks-grid-feedback" aria-live="polite">
            {pending ? <p className="form-help">Saving this batch…</p> : dirty ? <p className="form-help">Unsaved changes — save the batch to keep them.</p> : state.status === "saved" ? <p className="form-help">Saved to the draft.</p> : <p className="form-help">No unsaved changes.</p>}
            <p className="form-help">Only changed cells are written. If any cell is invalid, the entire batch is rejected and your entries remain here.</p>
          </div>
          <button className="primary-button" type="submit" disabled={pending}>
            {pending ? "Saving draft…" : "Save draft results"}
          </button>
        </div>
      </form>
    </section>
  );
}
