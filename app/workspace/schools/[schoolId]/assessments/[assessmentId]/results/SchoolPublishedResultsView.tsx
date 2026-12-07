"use client";

import { useState } from "react";

type GradeResults = {
  gradeId: string;
  gradeCode: string;
  gradeLabel: string;
  areas: Array<{ id: string; code: string; name: string; maxMark: number }>;
  analytics: {
    summary: { candidateCount: number; completeCount: number; incompleteCount: number; rankEligibleCount: number; meanTotal: number | null } | null;
    areaStats: Array<{ id: string; code: string; name: string; meanMark: number | null; recordedCount: number; exemptCount: number; notAssessedCount: number; missingCount: number; invalidCount: number; maxMark: number }>;
    genderAvailable: boolean;
    streamAvailable: boolean;
    genderGroups: Array<{ label: string; candidateCount: number; completeCount: number; incompleteCount: number; meanTotal: number | null }>;
    streamGroups: Array<{ label: string; candidateCount: number; completeCount: number; incompleteCount: number; meanTotal: number | null }>;
  };
  areaRankings: Array<{ areaId: string; code: string; name: string; entries: Array<{ candidateId: string; candidateNumber: string | null; learnerName: string; schoolName: string | null; score: number; rank: number }> }>;
  candidates: Array<{
    id: string;
    candidateNumber: string | null;
    learnerName: string;
    total: number | null;
    rank: number | null;
    marks: Record<string, number | null>;
  }>;
};

const PAGE_SIZE = 20;

function formatMark(value: number | null): string {
  if (value === null) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function formatCount(value: number): string {
  return value.toLocaleString("en-KE");
}

function PerformanceBreakdown({ title, groups }: {
  title: string;
  groups: Array<{ label: string; candidateCount: number; completeCount: number; incompleteCount: number; meanTotal: number | null }>;
}) {
  return <details className="workspace-section workspace-section--spaced report-collapsible">
    <summary className="section-heading"><h2>{title}</h2><p>{groups.length} groups · selected grade only</p></summary>
    <div className="table-scroll">
      <table className="report-stat-table report-stat-table--schools">
        <thead><tr><th scope="col">Group</th><th scope="col">Candidates</th><th scope="col">Complete</th><th scope="col">Incomplete</th><th scope="col">Mean total</th></tr></thead>
        <tbody>{groups.map((group) => <tr key={group.label}>
          <th scope="row">{group.label}</th><td>{formatCount(group.candidateCount)}</td><td>{formatCount(group.completeCount)}</td><td>{formatCount(group.incompleteCount)}</td><td>{formatMark(group.meanTotal)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </details>;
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
  const [rankingAreaId, setRankingAreaId] = useState(grades[0]?.areaRankings[0]?.areaId ?? "");
  const [rankingLimit, setRankingLimit] = useState("10");
  const selectedGrade = grades.find((grade) => grade.gradeId === selectedGradeId) ?? grades[0];
  if (!selectedGrade) return null;

  const pageCount = Math.max(1, Math.ceil(selectedGrade.candidates.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visibleCandidates = selectedGrade.candidates.slice(start, start + PAGE_SIZE);
  const firstVisible = selectedGrade.candidates.length ? start + 1 : 0;
  const lastVisible = Math.min(start + PAGE_SIZE, selectedGrade.candidates.length);
  const selectedRanking = selectedGrade.areaRankings.find((area) => area.areaId === rankingAreaId) ?? selectedGrade.areaRankings[0];
  const rankingEntries = selectedRanking?.entries ?? [];
  const visibleRankingEntries = (() => {
    if (rankingLimit === "all") return rankingEntries;
    const limit = Math.min(rankingEntries.length, Math.max(1, Number(rankingLimit) || 1));
    const visible = rankingEntries.slice(0, limit);
    const cutoff = visible[visible.length - 1]?.score;
    if (cutoff !== undefined) {
      for (let index = limit; index < rankingEntries.length && rankingEntries[index].score === cutoff; index++) visible.push(rankingEntries[index]);
    }
    return visible;
  })();

  return <section className="workspace-section workspace-section--spaced" aria-labelledby="school-results-grade-title">
    <div className="candidate-grade-filter">
      <label htmlFor="school-results-grade">Grade
        <select
          id="school-results-grade"
          value={selectedGrade.gradeId}
          onChange={(event) => {
            const nextGrade = grades.find((grade) => grade.gradeId === event.target.value);
            setSelectedGradeId(event.target.value);
            setRankingAreaId(nextGrade?.areaRankings[0]?.areaId ?? "");
            setPage(1);
          }}
        >
          {grades.map((grade) => <option key={grade.gradeId} value={grade.gradeId}>{grade.gradeLabel}</option>)}
        </select>
      </label>
      <span className="grade-selector-status">{selectedGrade.candidates.length} candidates in this grade</span>
    </div>
    {selectedGrade.analytics.summary ? <details className="workspace-section workspace-section--spaced report-collapsible">
      <summary className="section-heading"><h2>School performance</h2><p>{selectedGrade.gradeLabel} only · school-wide summary</p></summary>
      <div className="table-scroll"><table className="report-stat-table report-stat-table--grades">
        <thead><tr><th scope="col">Grade</th><th scope="col">Candidates</th><th scope="col">Complete</th><th scope="col">Incomplete</th><th scope="col">Rank eligible</th><th scope="col">Mean total</th></tr></thead>
        <tbody><tr><th scope="row">{selectedGrade.gradeLabel}</th>
          <td>{formatCount(selectedGrade.analytics.summary.candidateCount)}</td>
          <td>{formatCount(selectedGrade.analytics.summary.completeCount)}</td>
          <td>{formatCount(selectedGrade.analytics.summary.incompleteCount)}</td>
          <td>{formatCount(selectedGrade.analytics.summary.rankEligibleCount)}</td>
          <td>{formatMark(selectedGrade.analytics.summary.meanTotal)}</td>
        </tr></tbody>
      </table></div>
    </details> : null}
    <details className="workspace-section workspace-section--spaced report-collapsible">
      <summary className="section-heading"><h2>Learning-area analysis</h2><p>{selectedGrade.gradeLabel} only · recorded marks in the mean denominator</p></summary>
      <div className="table-scroll"><table className="report-stat-table report-stat-table--areas">
        <thead><tr><th scope="col">Learning area</th><th scope="col">Mean</th><th scope="col">Recorded</th><th scope="col">Exempt</th><th scope="col">Not assessed</th><th scope="col">Missing</th><th scope="col">Invalid</th></tr></thead>
        <tbody>{selectedGrade.analytics.areaStats.map((area) => <tr key={area.id}>
          <th scope="row">{area.name}</th><td>{formatMark(area.meanMark)}</td><td>{formatCount(area.recordedCount)}</td><td>{formatCount(area.exemptCount)}</td><td>{formatCount(area.notAssessedCount)}</td><td>{formatCount(area.missingCount)}</td><td>{formatCount(area.invalidCount)}</td>
        </tr>)}</tbody>
      </table></div>
    </details>
    {selectedGrade.analytics.genderAvailable ? <PerformanceBreakdown title="Gender analysis" groups={selectedGrade.analytics.genderGroups} /> : null}
    {selectedGrade.analytics.streamAvailable ? <PerformanceBreakdown title="Stream analysis" groups={selectedGrade.analytics.streamGroups} /> : null}
    <details className="workspace-section workspace-section--spaced report-collapsible">
      <summary className="section-heading"><h2>Learning-area rankings</h2><p>{selectedGrade.gradeLabel} · highest score first</p></summary>
      {selectedGrade.areaRankings.length ? <>
        <div className="candidate-grade-filter">
          <label htmlFor="school-ranking-area">Learning area
            <select id="school-ranking-area" value={selectedRanking?.areaId ?? ""} onChange={(event) => setRankingAreaId(event.target.value)}>
              {selectedGrade.areaRankings.map((area) => <option key={area.areaId} value={area.areaId}>{area.name}</option>)}
            </select>
          </label>
          <label htmlFor="school-ranking-limit">Show top
            <input id="school-ranking-limit" type="number" inputMode="numeric" min="1" max={Math.max(1, rankingEntries.length)} step="1"
              value={rankingLimit === "all" ? String(rankingEntries.length) : rankingLimit}
              onChange={(event) => setRankingLimit(event.target.value)} />
          </label>
          <button className="text-button" type="button" onClick={() => setRankingLimit("all")}>Show all</button>
          <span className="grade-selector-status" role="status" aria-live="polite">Showing {visibleRankingEntries.length} of {rankingEntries.length} ranked learners</span>
        </div>
        <div className="table-scroll"><table className="report-stat-table report-stat-table--schools">
          <thead><tr><th scope="col">Rank</th><th scope="col">Learner</th><th scope="col">Candidate no.</th><th scope="col">Score</th></tr></thead>
          <tbody>{visibleRankingEntries.map((entry) => <tr key={entry.candidateId}>
            <td className="numeric">{entry.rank}</td><th scope="row">{entry.learnerName}</th><td>{entry.candidateNumber ?? "—"}</td><td className="numeric">{formatMark(entry.score)}</td>
          </tr>)}</tbody>
        </table></div>
      </> : <p className="empty-state">No subject rankings are available for the learning areas assigned to this view.</p>}
    </details>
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
            {!teacherView ? <th scope="col">Rank</th> : null}
            {selectedGrade.areas.map((area) => <th scope="col" key={area.id}><abbr title={area.name}>{area.code.slice(0, 3).toUpperCase()}</abbr></th>)}
            {!teacherView ? <th scope="col">Total</th> : null}
          </tr>
        </thead>
        <tbody>
          {visibleCandidates.map((candidate) => (
            <tr key={candidate.id}>
              <th scope="row">{candidate.learnerName}</th>
              <td>{candidate.candidateNumber ?? "—"}</td>
              {!teacherView ? <td className="numeric">{candidate.rank ?? "—"}</td> : null}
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
