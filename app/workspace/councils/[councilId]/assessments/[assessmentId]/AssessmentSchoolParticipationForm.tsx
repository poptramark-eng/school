"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { addAssessmentSchools } from "@/app/actions/assessment-configuration";

type School = {
  id: string;
  schoolName: string;
  officialCode: string | null;
  participationStatus: string | null;
  existingGradeIds: string[];
};
type Grade = { id: string; gradeLabel: string };

const errors: Record<string, string> = {
  forbidden: "Your council membership does not permit changes to school participation.",
  not_found: "The assessment or council could not be found.",
  locked: "This assessment no longer accepts participation changes.",
  invalid_selection: "One or more school or grade selections are no longer valid. Refresh the list and try again.",
  participation_conflict: "A declined or withdrawn school cannot be silently reactivated. Add another active affiliated school to replace its grade coverage.",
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
  const dirty = [...selectedPairs].some((pair) => !savedPairs.has(pair));
  const path = `/workspace/councils/${councilId}/assessments/${assessmentId}`;

  useEffect(() => {
    if (!dirty || pending) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, pending]);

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

  function navigate(page: number, search = searchValue) {
    if (dirty || pending) return;
    const query = new URLSearchParams();
    if (search.trim()) query.set("schoolSearch", search.trim());
    if (page > 1) query.set("schoolPage", String(page));
    const queryString = query.toString();
    router.push(queryString ? `${path}?${queryString}` : path);
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(1, searchValue);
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
        <input id="assessmentSchoolSearch" name="schoolSearch" maxLength={100} value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Enter school name or code" autoComplete="off" />
        <button className="secondary-button" type="submit" disabled={dirty || pending}>Search</button>
        {schoolSearch ? <button className="text-button" type="button" disabled={dirty || pending} onClick={() => { setSearchValue(""); navigate(1, ""); }}>Clear search</button> : null}
      </form>
      <p className="field-hint">Showing {schools.length ? "matching active affiliated schools" : "no matching active affiliated schools"}. Save selections on this page before changing the search or page.</p>
      {dirty ? <p className="form-alert" role="status">You have unsaved school-grade selections. Save them before changing the search or page.</p> : null}
      <form className="school-participation-form" onSubmit={submit} aria-busy={pending}>
        <input type="hidden" name="councilId" value={councilId} />
        <input type="hidden" name="assessmentId" value={assessmentId} />
        {[...selectedPairs].sort().map((pair) => <input key={pair} type="hidden" name="schoolGradePairs" value={pair} />)}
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
                      <input type="checkbox" value={pair} checked={selected} disabled={persisted || closed || pending} onChange={(event) => togglePair(pair, event.target.checked)} />
                      <span>{grade.gradeLabel}{persisted ? " · added" : ""}</span>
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
          <button className="secondary-button" type="button" disabled={schoolPage <= 1 || dirty || pending} onClick={() => navigate(schoolPage - 1)}>Previous</button>
          <span aria-current="page">Page {schoolPage} of {schoolPageCount}</span>
          <button className="secondary-button" type="button" disabled={schoolPage >= schoolPageCount || dirty || pending} onClick={() => navigate(schoolPage + 1)}>Next</button>
        </nav>
      ) : null}
    </div>
  );
}
