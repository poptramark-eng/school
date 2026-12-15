"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addAssessmentSchools } from "@/app/actions/assessment-configuration";
import { useUnsavedChangesGuard } from "@/lib/client/use-unsaved-changes-guard";

type School = {
  id: string;
  schoolName: string;
  officialCode: string | null;
  participationStatus: string | null;
};
type Grade = { id: string; gradeLabel: string };

const errors: Record<string, string> = {
  forbidden: "Your council membership does not permit changes to school participation.",
  not_found: "The assessment or council could not be found.",
  locked: "This assessment no longer accepts participation changes.",
  not_editable: "School-grade scope can only be corrected before the assessment opens.",
  invalid_selection: "One or more school or grade selections are no longer valid. Refresh the list and try again.",
  participation_conflict: "A declined or withdrawn school cannot be silently reactivated. Add another active affiliated school to replace its grade coverage.",
  no_school_grade: "Keep at least one school-grade pair in the assessment.",
  school_without_grade: "Each currently participating school must retain at least one eligible grade. Whole-school removal requires a separate audited withdrawal workflow.",
  grade_without_school: "Every assessment grade must remain covered by at least one participating school.",
  scope_in_use: "This school already has candidates, a submission or import activity tied to its current scope. Its grade eligibility is protected.",
  save_failed: "The school-grade selections could not be saved. Your selections are preserved; try again."
};

export function AssessmentSchoolParticipationForm({
  councilId,
  assessmentId,
  schools,
  grades,
  existingPairs,
  schoolPage,
  schoolPageCount,
  schoolSearch
}: {
  councilId: string;
  assessmentId: string;
  schools: School[];
  grades: Grade[];
  existingPairs: string[];
  schoolPage: number;
  schoolPageCount: number;
  schoolSearch: string;
}) {
  const router = useRouter();
  const initialPairs = new Set(existingPairs);
  const [selectedPairs, setSelectedPairs] = useState<Set<string>>(initialPairs);
  const [savedPairs, setSavedPairs] = useState<Set<string>>(initialPairs);
  const [searchValue, setSearchValue] = useState(schoolSearch);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = selectedPairs.size !== savedPairs.size || [...selectedPairs].some((pair) => !savedPairs.has(pair));
  const path = `/workspace/councils/${councilId}/assessments/${assessmentId}`;

  useUnsavedChangesGuard(dirty, pending, {
    guardOtherFormSubmissions: true,
    ignoreFormSelector: ".school-participation-form",
    message: "You have unsaved school-grade selections. Leave this page and discard them?"
  });

  function togglePair(pair: string, checked: boolean) {
    setSelectedPairs((current) => {
      const next = new Set(current);
      if (checked) next.add(pair);
      else next.delete(pair);
      return next;
    });
    setError("");
    setSaved(false);
  }

  function hrefForPage(page: number, search = searchValue) {
    const query = new URLSearchParams();
    if (search.trim()) query.set("schoolSearch", search.trim());
    if (page > 1) query.set("schoolPage", String(page));
    const queryString = query.toString();
    return queryString ? `${path}?${queryString}` : path;
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending) router.push(hrefForPage(1, searchValue));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !dirty) return;
    setError("");
    setSaved(false);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await addAssessmentSchools(formData);
        if (result.ok) {
          const nextSaved = new Set(selectedPairs);
          setSavedPairs(nextSaved);
          setSelectedPairs(nextSaved);
          setSaved(true);
          const query = new URLSearchParams(window.location.search);
          query.set("saved", result.unchanged ? "unchanged" : "schools");
          const nextUrl = `${path}?${query.toString()}`;
          if (nextUrl === window.location.pathname + window.location.search) router.refresh();
          else router.push(nextUrl);
          return;
        }
        setError(errors[result.code] ?? errors.save_failed);
      } catch {
        setError(errors.save_failed);
      }
    });
  }

  return (
    <div className="school-participation-workflow">
      <form className="inline-admin-form" method="get" role="search" aria-label="Search affiliated schools" onSubmit={search}>
        <label htmlFor="assessmentSchoolSearch">Search affiliated schools by name or official code</label>
        <input id="assessmentSchoolSearch" name="schoolSearch" maxLength={100} value={searchValue} disabled={pending} onChange={(event) => setSearchValue(event.target.value)} placeholder="Enter school name or code" autoComplete="off" />
        <button className="secondary-button" type="submit" disabled={pending}>Search</button>
        {schoolSearch ? (pending ? <span className="muted-line">Clear search</span> : <Link className="text-button" href={path}>Clear search</Link>) : null}
      </form>
      <p className="field-hint">Showing {schools.length ? "matching active affiliated schools" : "no matching active affiliated schools"}. Save selections on this page before changing the search or page. If you leave with unsaved choices, you will be asked to confirm discarding them.</p>
      {dirty ? <p className="form-alert" role="status">You have unsaved school-grade selections. Navigation is protected until you save or confirm that you want to discard them.</p> : null}
      <form className="school-participation-form" onSubmit={submit} aria-busy={pending}>
        <input type="hidden" name="councilId" value={councilId} />
        <input type="hidden" name="assessmentId" value={assessmentId} />
        {schools.map((school) => <input key={school.id} type="hidden" name="visibleCouncilSchoolIds" value={school.id} />)}
        {[...selectedPairs].filter((pair) => schools.some((school) => pair.startsWith(`${school.id}:`))).sort().map((pair) => <input key={pair} type="hidden" name="schoolGradePairs" value={pair} />)}
        {schools.map((school) => {
          const closed = school.participationStatus === "DECLINED" || school.participationStatus === "WITHDRAWN";
          return (
            <fieldset className="school-grade-fieldset" key={school.id}>
              <legend>{school.schoolName}{school.officialCode ? ` · ${school.officialCode}` : ""}{closed ? ` · ${school.participationStatus?.toLowerCase()}` : ""}</legend>
              <div className="grade-options">
                {grades.map((grade) => {
                  const pair = `${school.id}:${grade.id}`;
                  const selected = selectedPairs.has(pair);
                  const persisted = savedPairs.has(pair);
                  return (
                    <label className="grade-option" key={grade.id}>
                      <input type="checkbox" value={pair} checked={selected} disabled={closed || pending} onChange={(event) => togglePair(pair, event.target.checked)} />
                      <span>{grade.gradeLabel}{persisted ? (selected ? " · currently included" : " · remove on save") : selected ? " · new" : ""}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
        {error ? <p className="form-alert" role="alert">{error}</p> : null}
        {saved ? <p className="form-notice" role="status">School-grade selections saved.</p> : null}
        <button className="primary-button" type="submit" disabled={pending || !dirty}>{pending ? "Saving school-grade selections…" : "Save school-grade selections"}</button>
      </form>
      {schoolPageCount > 1 ? (
        <nav className="inline-admin-form" aria-label="Affiliated school pages">
          {schoolPage > 1 && !pending ? <Link className="secondary-button" href={hrefForPage(schoolPage - 1)}>Previous</Link> : <span className="muted-line">Previous</span>}
          <span aria-current="page">Page {schoolPage} of {schoolPageCount}</span>
          {schoolPage < schoolPageCount && !pending ? <Link className="secondary-button" href={hrefForPage(schoolPage + 1)}>Next</Link> : <span className="muted-line">Next</span>}
        </nav>
      ) : null}
    </div>
  );
}
