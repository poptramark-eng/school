"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { selectLearnersForAssessment } from "@/app/actions/school-learners";
import { useUnsavedChangesGuard } from "@/lib/client/use-unsaved-changes-guard";

type Learner = {
  id: string;
  learnerIdentifier: string;
  displayName: string;
};
type Grade = { id: string; gradeLabel: string };
type Stream = { id: string; name: string };

type Selection = {
  selected: boolean;
  gradeId: string;
  streamId: string;
};

const errors: Record<string, string> = {
  forbidden: "Your school membership does not permit learner selection for this assessment.",
  school_unavailable: "This school is no longer active. Refresh the page and contact your school administrator.",
  assessment_unavailable: "This assessment is no longer accepting learner selections. Refresh the page to see its current status.",
  candidate_selection_locked: "Learner selection is locked because draft result intake has already started.",
  grade_unavailable: "One or more selected grades are no longer available for this assessment. Your choices are preserved; review the grade assignments.",
  learner_not_enrolled: "One or more learners no longer have an active enrolment at this school. Refresh the register and review your choices.",
  stream_unavailable: "One or more selected class streams are no longer active at this school. Choose an active stream; your learner and grade choices are preserved.",
  already_selected: "At least one selected learner already belongs to this assessment. Refresh the page to update the available list; your remaining choices are preserved.",
  invalid_candidate_batch: "Choose at least one learner and assign every selected learner to an accepted assessment grade.",
  candidate_batch_too_large: "Select no more than 500 learners in one batch.",
  candidate_selection_failed: "The learner batch could not be saved. No success was recorded; your choices are preserved. Try again."
};

export function AssessmentLearnerSelectionForm({
  schoolId,
  assessmentId,
  learners,
  grades,
  streams
}: {
  schoolId: string;
  assessmentId: string;
  learners: Learner[];
  grades: Grade[];
  streams: Stream[];
}) {
  const router = useRouter();
  const [selections, setSelections] = useState<Record<string, Selection>>({});
  const [error, setError] = useState("");
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();

  const selectedCount = useMemo(
    () => Object.values(selections).filter((selection) => selection.selected).length,
    [selections]
  );
  const dirty = useMemo(
    () => Object.values(selections).some((selection) =>
      selection.selected || selection.gradeId.length > 0 || selection.streamId.length > 0
    ),
    [selections]
  );

  useUnsavedChangesGuard(dirty, pending, {
    guardOtherFormSubmissions: true,
    ignoreFormSelector: ".assessment-candidate-selection-form",
    message: "You have unsaved learner selections or grade assignments. Leave this page and discard them?"
  });

  function updateSelection(learnerId: string, patch: Partial<Selection>) {
    setSelections((current) => {
      const previous = current[learnerId];
      return {
        ...current,
        [learnerId]: {
          selected: patch.selected ?? previous?.selected ?? false,
          gradeId: patch.gradeId ?? previous?.gradeId ?? "",
          streamId: patch.streamId ?? previous?.streamId ?? ""
        }
      };
    });
    setError("");
    setSavedCount(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || selectedCount === 0) return;

    const missingGrade = learners.some((learner) => {
      const selection = selections[learner.id];
      return selection?.selected && !selection.gradeId;
    });
    if (missingGrade) {
      setError("Choose an assessment grade for every selected learner. Your choices are preserved.");
      return;
    }

    setError("");
    setSavedCount(null);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await selectLearnersForAssessment(formData);
        if (result.ok) {
          setSelections({});
          setSavedCount(result.count);
          router.refresh();
          return;
        }
        setError(errors[result.code] ?? errors.candidate_selection_failed);
      } catch {
        setError(errors.candidate_selection_failed);
      }
    });
  }

  return (
    <form className="admin-form assessment-candidate-selection-form" onSubmit={submit} aria-busy={pending}>
      <input type="hidden" name="schoolId" value={schoolId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <p className="field-hint">Select learners on this page, assign each a grade and optional class stream, then save this batch. You can move through the register in pages of 50 and repeat. The whole batch is checked before anything is added.</p>
      <p className="field-hint" aria-live="polite">{selectedCount} learner{selectedCount === 1 ? "" : "s"} selected on this page.</p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Select</th>
              <th scope="col">Learner identifier</th>
              <th scope="col">Learner name</th>
              <th scope="col">Assessment grade</th>
              <th scope="col">Class stream</th>
            </tr>
          </thead>
          <tbody>
            {learners.map((learner) => {
              const selection = selections[learner.id] ?? { selected: false, gradeId: "", streamId: "" };
              return (
                <tr key={learner.id}>
                  <td>
                    <input
                      type="checkbox"
                      name="learnerIds"
                      value={learner.id}
                      checked={selection.selected}
                      aria-label={"Select " + learner.displayName}
                      disabled={pending}
                      onChange={(event) => {
                        const selected = event.currentTarget.checked;
                        updateSelection(learner.id, selected ? { selected } : { selected, gradeId: "", streamId: "" });
                      }}
                    />
                  </td>
                  <td>{learner.learnerIdentifier}</td>
                  <th scope="row">{learner.displayName}</th>
                  <td>
                    <select
                      name={"grade_" + learner.id}
                      value={selection.gradeId}
                      required={selection.selected}
                      aria-label={"Assessment grade for " + learner.displayName}
                      disabled={pending || !selection.selected}
                      onChange={(event) => updateSelection(learner.id, { gradeId: event.currentTarget.value })}
                    >
                      <option value="">Choose grade</option>
                      {grades.map((grade) => <option key={grade.id} value={grade.id}>{grade.gradeLabel}</option>)}
                    </select>
                  </td>
                  <td>
                    <select
                      name={"stream_" + learner.id}
                      value={selection.streamId}
                      aria-label={"Class stream for " + learner.displayName}
                      disabled={pending || !selection.selected}
                      onChange={(event) => updateSelection(learner.id, { streamId: event.currentTarget.value })}
                    >
                      <option value="">No stream</option>
                      {streams.map((stream) => <option key={stream.id} value={stream.id}>{stream.name}</option>)}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      {savedCount !== null ? (
        <p className="form-notice" role="status">{savedCount} learner{savedCount === 1 ? "" : "s"} selected successfully. The selection has been recorded in the audit log.</p>
      ) : null}
      <button className="primary-button" type="submit" disabled={pending || selectedCount === 0}>
        {pending ? "Saving learner selections…" : "Select chosen learners"}
      </button>
    </form>
  );
}
