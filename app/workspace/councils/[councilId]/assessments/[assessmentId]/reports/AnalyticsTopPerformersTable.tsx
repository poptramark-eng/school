"use client";

import { useState } from "react";

type Entry = {
  candidateId: string;
  candidateNumber: string | null;
  learnerName: string;
  schoolName: string;
  genderCode: string | null;
  average: number;
  rank: number;
};

function genderLabel(value: string | null) {
  const code = (value ?? "").trim().toUpperCase();
  if (code === "M" || code === "MALE") return "Male";
  if (code === "F" || code === "FEMALE") return "Female";
  return code ? code.replaceAll("_", " ").toLowerCase() : "Not recorded";
}

export default function AnalyticsTopPerformersTable({
  entries,
  gradeLabel
}: {
  entries: Entry[];
  gradeLabel: string;
}) {
  const [limit, setLimit] = useState("10");
  const requestedCount = limit === "all"
    ? entries.length
    : Math.min(entries.length, Math.max(1, Number(limit) || 1));
  const cutoffRank = entries[requestedCount - 1]?.rank;
  const visible = limit === "all"
    ? entries
    : entries.filter((entry) => cutoffRank !== undefined && entry.rank <= cutoffRank);

  return (
    <details className="workspace-section workspace-section--spaced report-collapsible" open>
      <summary className="section-heading">
        <h2>Overall top performers</h2>
        <p>{gradeLabel} · analytical average</p>
      </summary>
      <p className="form-help">
        Ranked by the analytical average, not the official total. Candidates qualify only when every required learning area has a valid recorded mark and all required areas use the same maximum mark. Ties share a rank and are retained at the selected cutoff.
      </p>
      {entries.length ? (
        <>
          <div className="candidate-grade-filter">
            <label htmlFor="council-analytics-top-limit">
              Show top
              <input
                id="council-analytics-top-limit"
                type="number"
                inputMode="numeric"
                min="1"
                max={entries.length}
                step="1"
                value={limit === "all" ? String(entries.length) : limit}
                onChange={(event) => setLimit(event.target.value)}
              />
            </label>
            <button className="text-button" type="button" onClick={() => setLimit("all")}>Show all</button>
            <span className="grade-selector-status" role="status" aria-live="polite">
              Showing {visible.length} of {entries.length} eligible learners
            </span>
          </div>
          <div className="table-scroll">
            <table className="report-stat-table report-stat-table--schools">
              <thead>
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">Learner</th>
                  <th scope="col">Candidate no.</th>
                  <th scope="col">Gender</th>
                  <th scope="col">School</th>
                  <th scope="col">Average</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((entry) => (
                  <tr key={entry.candidateId}>
                    <td className="numeric">{entry.rank}</td>
                    <th scope="row">{entry.learnerName}</th>
                    <td>{entry.candidateNumber ?? "—"}</td>
                    <td>{genderLabel(entry.genderCode)}</td>
                    <td>{entry.schoolName}</td>
                    <td className="numeric">{entry.average.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="empty-state">No candidates currently qualify for an analytical average. Check required learning-area marks and maximum-score comparability.</p>
      )}
    </details>
  );
}
