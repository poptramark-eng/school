"use client";

import { useState } from "react";

type Ranking = {
  areaId: string;
  code: string;
  name: string;
  entries: Array<{ candidateId: string; candidateNumber: string | null; learnerName: string; schoolName: string | null; score: number; rank: number }>;
};

export default function LearningAreaRankingTable({ rankings, gradeLabel }: { rankings: Ranking[]; gradeLabel: string }) {
  const [areaId, setAreaId] = useState(rankings[0]?.areaId ?? "");
  const [limit, setLimit] = useState("10");
  const selected = rankings.find((area) => area.areaId === areaId) ?? rankings[0];
  const entries = selected?.entries ?? [];
  const visible = (() => {
    if (limit === "all") return entries;
    const count = Math.min(entries.length, Math.max(1, Number(limit) || 1));
    const rows = entries.slice(0, count);
    const cutoff = rows[rows.length - 1]?.score;
    if (cutoff !== undefined) {
      for (let index = count; index < entries.length && entries[index].score === cutoff; index++) rows.push(entries[index]);
    }
    return rows;
  })();

  return <details className="workspace-section workspace-section--spaced report-collapsible">
    <summary className="section-heading"><h2>Learning-area learner rankings</h2><p>{gradeLabel} · highest mark first</p></summary>
    <div className="candidate-grade-filter">
      <label htmlFor="council-ranking-area">Learning area
        <select id="council-ranking-area" value={selected?.areaId ?? ""} onChange={(event) => setAreaId(event.target.value)}>
          {rankings.map((area) => <option key={area.areaId} value={area.areaId}>{area.name}</option>)}
        </select>
      </label>
      <label htmlFor="council-ranking-limit">Show top
        <input id="council-ranking-limit" type="number" inputMode="numeric" min="1" max={Math.max(1, entries.length)} step="1"
          value={limit === "all" ? String(entries.length) : limit}
          onChange={(event) => setLimit(event.target.value)} />
      </label>
      <button className="text-button" type="button" onClick={() => setLimit("all")}>Show all</button>
      <span className="grade-selector-status" role="status" aria-live="polite">Showing {visible.length} of {entries.length} ranked learners</span>
    </div>
    {selected ? <div className="table-scroll"><table className="report-stat-table report-stat-table--schools">
      <thead><tr><th scope="col">Rank</th><th scope="col">Learner</th><th scope="col">Candidate no.</th><th scope="col">School</th><th scope="col">Mark</th></tr></thead>
      <tbody>{visible.map((entry) => <tr key={entry.candidateId}>
        <td className="numeric">{entry.rank}</td><th scope="row">{entry.learnerName}</th><td>{entry.candidateNumber ?? "—"}</td><td>{entry.schoolName ?? "—"}</td><td className="numeric">{entry.score.toFixed(3)}</td>
      </tr>)}</tbody>
    </table></div> : <p className="empty-state">No recorded learning-area marks are available for ranking.</p>}
  </details>;
}
