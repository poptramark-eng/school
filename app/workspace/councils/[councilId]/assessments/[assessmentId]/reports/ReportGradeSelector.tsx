"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type GradeOption = { id: string; label: string; candidateCount: number };

export default function ReportGradeSelector({
  baseHref,
  runId,
  selectedGradeId,
  grades
}: {
  baseHref: string;
  runId: string;
  selectedGradeId: string;
  grades: GradeOption[];
}) {
  const router = useRouter();
  const [gradeId, setGradeId] = useState(selectedGradeId);
  const [isPending, startTransition] = useTransition();

  useEffect(() => setGradeId(selectedGradeId), [selectedGradeId]);

  function changeGrade(nextGradeId: string) {
    if (!nextGradeId || nextGradeId === gradeId) return;
    setGradeId(nextGradeId);
    const query = new URLSearchParams({ run: runId, grade: nextGradeId });
    startTransition(() => router.replace(baseHref + "?" + query.toString(), { scroll: false }));
  }

  return (
    <div className="candidate-grade-filter">
      <label htmlFor="candidate-grade-filter">Select grade</label>
      <select
        id="candidate-grade-filter"
        value={gradeId}
        onChange={(event) => changeGrade(event.target.value)}
        disabled={isPending}
        aria-busy={isPending}
        required
      >
        {grades.map((grade) => (
          <option key={grade.id} value={grade.id}>
            {grade.label} · {grade.candidateCount.toLocaleString("en-KE")} candidates
          </option>
        ))}
      </select>
      <span className="grade-selector-status" role="status" aria-live="polite">
        {isPending ? "Updating results…" : "Results update automatically"}
      </span>
    </div>
  );
}
