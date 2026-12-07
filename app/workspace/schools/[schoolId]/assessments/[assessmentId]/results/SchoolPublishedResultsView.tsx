"use client";

import { useState } from "react";

type GradeResults = {
  gradeId: string;
  gradeCode: string;
  gradeLabel: string;
  areas: Array<{ id: string; code: string; name: string; maxMark: number }>;
  candidates: Array<{
    id: string;
    candidateNumber: string | null;
    learnerName: string;
    total: number | null;
    marks: Record<string, number | null>;
  }>;
};

const PAGE_SIZE = 20;

function formatMark(value: number | null): string {
  if (value === null) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

export default function SchoolPublishedResultsView({
  grades,
  teacherView
}: {
  grades: GradeResults[];
  teacherView: boolean;
}) {
  const [selectedGradeId, setSelectedGradeId] = useState(grades[0]?.gradeId ?? "");
  const [page, setPage] = useState(1);
  const selectedGrade = grades.find((grade) => grade.gradeId === selectedGradeId) ?? grades[0];
  if (!selectedGrade) return null;

  const pageCount = Math.max(1, Math.ceil(selectedGrade.candidates.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visibleCandidates = selectedGrade.candidates.slice(start, start + PAGE_SIZE);
  const firstVisible = selectedGrade.candidates.length ? start + 1 : 0;
  const lastVisible = Math.min(start + PAGE_SIZE, selectedGrade.candidates.length);

  return <section className="workspace-section workspace-section--spaced" aria-labelledby="school-results-grade-title">
    <div className="candidate-grade-filter">
      <label htmlFor="school-results-grade">Grade
        <select
          id="school-results-grade"
          value={selectedGrade.gradeId}
          onChange={(event) => {
            setSelectedGradeId(event.target.value);
            setPage(1);
          }}
        >
          {grades.map((grade) => <option key={grade.gradeId} value={grade.gradeId}>{grade.gradeLabel}</option>)}
        </select>
      </label>
      <span className="grade-selector-status">{selectedGrade.candidates.length} candidates in this grade</span>
    </div>
    <div className="section-heading">
      <h2 id="school-results-grade-title">{selectedGrade.gradeLabel}</h2>
      <p>{selectedGrade.candidates.length ? `Showing ${firstVisible}–${lastVisible} of ${selectedGrade.candidates.length}` : "No candidates"}</p>
    </div>
    <div className="table-scroll">
      <table className="report-stat-table">
        <thead>
          <tr>
            <th scope="col">Candidate</th>
            <th scope="col">Candidate no.</th>
            {selectedGrade.areas.map((area) => <th scope="col" key={area.id}><abbr title={area.name}>{area.code.slice(0, 3).toUpperCase()}</abbr></th>)}
            {!teacherView ? <th scope="col">Total</th> : null}
          </tr>
        </thead>
        <tbody>
          {visibleCandidates.map((candidate) => (
            <tr key={candidate.id}>
              <th scope="row">{candidate.learnerName}</th>
              <td>{candidate.candidateNumber ?? "—"}</td>
              {selectedGrade.areas.map((area) => <td className="numeric" key={area.id}>{formatMark(candidate.marks[area.id] ?? null)}</td>)}
              {!teacherView ? <td className="numeric">{formatMark(candidate.total)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {pageCount > 1 ? <nav className="candidate-grade-filter" aria-label="Candidate results pages">
      <button className="secondary-button" type="button" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
      <span className="grade-selector-status">Page {currentPage} of {pageCount}</span>
      <button className="secondary-button" type="button" disabled={currentPage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</button>
    </nav> : null}
  </section>;
}
