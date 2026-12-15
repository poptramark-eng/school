/**
 * Public API for Reporting & Publication.
 * Pure calculation, ranking, snapshot canonicalisation, narrative validation and pagination policies.
 * Persistence, authorization, lifecycle transitions and binary export adapters remain outside this domain extraction.
 */
export { buildAssessmentAnalytics } from "./domain/analytics.ts";
export type { AnalyticsMarkState, AnalyticsArea, AnalyticsCandidate, AnalyticsBand, AnalyticsRules } from "./domain/analytics.ts";
export { buildConsolidationSnapshot } from "./domain/consolidation.ts";
export type { ConsolidationMarkState, ConsolidationAreaInput, ConsolidationCandidateInput, ConsolidationSnapshotRow, ConsolidationAggregate, ConsolidationSummary } from "./domain/consolidation.ts";
export { buildLearningAreaRankings } from "./domain/learning-area-rankings.ts";
export type { LearningAreaRankingCandidate, LearningAreaRanking } from "./domain/learning-area-rankings.ts";
export { MAX_REPORT_NARRATIVE_CHARACTERS, validateReportNarrative } from "./domain/report-narrative.ts";
export type { ReportNarrativeValidation } from "./domain/report-narrative.ts";
export { REPORT_CANDIDATE_PAGE_SIZE, parseReportCandidatePage, getReportCandidatePageCount, calculateCandidateAverage } from "./domain/report-pagination.ts";
export { stableJson, canonicalSnapshotPayload, calculateSnapshotHash, isSupportedSnapshotHashVersion } from "./domain/snapshot-hash.ts";
export type { SnapshotHashRow, SnapshotHashAggregate } from "./domain/snapshot-hash.ts";
export { buildSchoolGradeAnalytics } from "./domain/school-analytics.ts";
export type { SchoolAnalyticsAreaInput, SchoolAnalyticsCandidateInput } from "./domain/school-analytics.ts";
