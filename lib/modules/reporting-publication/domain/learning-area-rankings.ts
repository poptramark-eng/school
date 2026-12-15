export type LearningAreaRankingCandidate = {
  candidateId: string; candidateNumber: string | null; learnerName: string; schoolName?: string;
  areas: Array<{ id: string; code: string; name: string; markState: string; numericMark: number | null }>;
};
export type LearningAreaRanking = {
  areaId: string; code: string; name: string;
  entries: Array<{ candidateId: string; candidateNumber: string | null; learnerName: string; schoolName: string | null; score: number; rank: number }>;
};
export function buildLearningAreaRankings(candidates: LearningAreaRankingCandidate[]): LearningAreaRanking[] {
  const areas = new Map<string, { code: string; name: string; entries: LearningAreaRanking["entries"] }>();
  for (const candidate of candidates) for (const area of candidate.areas) {
    if (area.markState !== "RECORDED" || area.numericMark === null || !Number.isFinite(area.numericMark)) continue;
    const group = areas.get(area.id) ?? { code: area.code, name: area.name, entries: [] };
    group.entries.push({ candidateId: candidate.candidateId, candidateNumber: candidate.candidateNumber, learnerName: candidate.learnerName, schoolName: candidate.schoolName ?? null, score: area.numericMark, rank: 0 });
    areas.set(area.id, group);
  }
  return [...areas.entries()].map(([areaId, area]) => {
    const entries = [...area.entries].sort((a,b) => b.score-a.score || a.learnerName.localeCompare(b.learnerName,"en",{sensitivity:"base"}) || (a.candidateNumber??"").localeCompare(b.candidateNumber??"","en",{numeric:true}));
    let rank=0, previousScore:number|null=null;
    entries.forEach((entry,index)=>{ if(previousScore===null||entry.score!==previousScore) rank=index+1; entry.rank=rank; previousScore=entry.score; });
    return {areaId,code:area.code,name:area.name,entries};
  }).sort((a,b)=>a.name.localeCompare(b.name,"en",{numeric:true}));
}
