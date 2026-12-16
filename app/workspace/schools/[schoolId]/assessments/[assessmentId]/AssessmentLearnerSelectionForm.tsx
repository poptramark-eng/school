"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  searchAvailableAssessmentLearners,
  selectLearnersForAssessment
} from "@/app/actions/school-learners";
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
  unauthenticated: "Your sign-in has expired. Sign in again to continue.",
  profile_missing: "Your application profile is unavailable. Contact your platform administrator.",
  not_found: "The assessment or school participation could not be found.",
  unavailable: "The learner list is temporarily unavailable. Try again.",
  invalid_search: "Enter a search term of no more than 100 characters.",
  school_unavailable: "This school is no longer active. Refresh the page and contact your school administrator.",
  assessment_unavailable: "This assessment is no longer accepting learner selections. Refresh the page to see its current status.",
  candidate_selection_locked: "Learner selection is locked because draft result intake has already started.",
  grade_unavailable: "One or more selected grades are no longer available for this assessment. Your choices are preserved; review the grade assignments.",
  learner_not_enrolled: "One or more learners no longer have an active enrolment at this school. Refresh the register and review your choices.",
  stream_unavailable: "One or more selected class streams are no longer active at this school. Choose an active stream; your learner and grade choices are preserved.",
  already_selected: "At least one selected learner already belongs to this assessment. Refresh the page to update the available list; your remaining choices are preserved.",
  invalid_candidate_batch: "Choose at least one learner and assign every selected learner to an accepted assessment grade.",
  candidate_batch_too_large: "Select no more than 500 learners in one batch.",
  candidate_selection_failed: "The learner batch could not be saved. No success was recorded; your choices are preserved. Try again.",
  search_failed: "The available learner list could not be searched. Your current selections remain unchanged."
};

export function AssessmentLearnerSelectionForm({
  schoolId,
  assessmentId,
  learners,
  grades,
  streams,
  initialPage,
  initialPageCount,
  initialTotal,
  pageSize
}: {
  schoolId: string;
  assessmentId: string;
  learners: Learner[];
  grades: Grade[];
  streams: Stream[];
  initialPage: number;
  initialPageCount: number;
  initialTotal: number;
  pageSize: number;
}) {
  const router = useRouter();
  const [visibleLearners, setVisibleLearners] = useState(learners);
  const [learnerPage, setLearnerPage] = useState(initialPage);
  const [learnerPageCount, setLearnerPageCount] = useState(initialPageCount);
  const [learnerTotal, setLearnerTotal] = useState(initialTotal);
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearchTerm, setAppliedSearchTerm] = useState("");
  const [selections, setSelections] = useState<Record<string, Selection>>({});
  const [error, setError] = useState("");
  const [refreshWarning, setRefreshWarning] = useState("");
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
    setRefreshWarning("");
    setSavedCount(null);
  }

  function loadLearners(nextSearchTerm: string, nextPage: number) {
    if (pending) return;
    setError("");
    setRefreshWarning("");
    setSavedCount(null);
    startTransition(async () => {
      try {
        const result = await searchAvailableAssessmentLearners({
          schoolId,
          assessmentId,
          searchTerm: nextSearchTerm,
          page: nextPage
        });
        if (result.ok) {
          setVisibleLearners(result.learners);
          setLearnerTotal(result.total);
          setLearnerPage(result.page);
          setLearnerPageCount(result.pageCount);
          setSearchInput(nextSearchTerm);
          setAppliedSearchTerm(nextSearchTerm);
          setSelections({});
          return;
        }
        if (result.code === "unauthenticated") {
          router.push("/login");
          return;
        }
        setError(errors[result.code] ?? errors.search_failed);
      } catch {
        setError(errors.search_failed);
      }
    });
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const nextSearchTerm = submitter instanceof HTMLButtonElement && submitter.name === "clearSearch"
      ? ""
      : searchInput;
    loadLearners(nextSearchTerm, 1);
  }

  function changePage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const nextPage = submitter instanceof HTMLButtonElement ? Number(submitter.value) : learnerPage;
    if (Number.isSafeInteger(nextPage) && nextPage >= 1 && nextPage <= learnerPageCount) {
      loadLearners(appliedSearchTerm, nextPage);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || selectedCount === 0) return;

    const missingGrade = visibleLearners.some((learner) => {
      const selection = selections[learner.id];
      return selection?.selected && !selection.gradeId;
    });
    if (missingGrade) {
      setError("Choose an assessment grade for every selected learner. Your choices are preserved.");
      return;
    }

    setError("");
    setRefreshWarning("");
    setSavedCount(null);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await selectLearnersForAssessment(formData);
        if (result.ok) {
          setSelections({});
          setSavedCount(result.count);
          const refreshed = await searchAvailableAssessmentLearners({
            schoolId,
            assessmentId,
            searchTerm: appliedSearchTerm,
            page: learnerPage
          });
          if (refreshed.ok) {
            setVisibleLearners(refreshed.learners);
            setLearnerTotal(refreshed.total);
            setLearnerPage(refreshed.page);
            setLearnerPageCount(refreshed.pageCount);
          } else {
            setRefreshWarning("The learners were selected successfully, but the available list could not refresh. Reload this page to see the updated register.");
          }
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
    <>
      <form
        className="inline-admin-form assessment-learner-search-form"
        onSubmit={search}
        role="search"
        aria-label="Search available assessment learners"
        aria-busy={pending}
      >
        <label htmlFor="assessmentLearnerIdentifier">Search by learner name or identifier</label>
        <input
          id="assessmentLearnerIdentifier"
          name="searchTerm"
          maxLength={100}
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="Enter a name or identifier"
          autoComplete="off"
          disabled={pending}
        />
        <button className="secondary-button" type="submit" disabled={pending}>Search</button>
        {searchInput ? <button className="text-button" type="submit" name="clearSearch" value="true" disabled={pending}>Clear search</button> : null}
      </form>
      <p className="field-hint">
        Showing {learnerTotal === 0 ? 0 : (learnerPage - 1) * pageSize + 1}–{Math.min(learnerPage * pageSize, learnerTotal)} of {learnerTotal} available learners.
        Search matches learner names or the beginning of learner identifiers. Search terms are sent securely in a POST request and are not added to the page URL.
      </p>
      {dirty ? <p className="form-alert" role="status">Save your current learner, grade and stream choices before searching or changing pages. You will be asked before unsaved choices are discarded.</p> : null}
      {visibleLearners.length ? (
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
                {visibleLearners.map((learner) => {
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
          {refreshWarning ? <p className="form-alert" role="alert">{refreshWarning}</p> : null}
          <button className="primary-button" type="submit" disabled={pending || selectedCount === 0}>
            {pending ? "Saving learner selections…" : "Select chosen learners"}
          </button>
        </form>
      ) : (
        <p className="empty-state">
          {appliedSearchTerm ? "No available learners match that name or identifier." : "No available learners remain to select. The register may be empty or all active learners may already be selected."}
        </p>
      )}
      {error && !visibleLearners.length ? <p className="form-alert" role="alert">{error}</p> : null}
      {learnerPageCount > 1 ? (
        <form className="inline-admin-form assessment-learner-pagination-form" onSubmit={changePage} aria-busy={pending}>
          {learnerPage > 1 ? <button className="secondary-button" type="submit" name="page" value={String(learnerPage - 1)} disabled={pending}>Previous</button> : <span className="muted-line">Previous</span>}
          <span aria-current="page">Page {learnerPage} of {learnerPageCount}</span>
          {learnerPage < learnerPageCount ? <button className="secondary-button" type="submit" name="page" value={String(learnerPage + 1)} disabled={pending}>Next</button> : <span className="muted-line">Next</span>}
        </form>
      ) : null}
    </>
  );
}
