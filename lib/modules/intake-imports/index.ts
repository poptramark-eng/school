/** Public API for deterministic Intake & Imports domain policies. */
export { XLSX_LIMITS, WorkbookParseError, parseXlsxWorkbook } from "./domain/xlsx.ts";
export type { WorkbookCell, WorkbookRow, WorkbookSheet, ParsedWorkbook } from "./domain/xlsx.ts";
export { parseWorkbookMark } from "./domain/validation.ts";
export type { ImportedMark } from "./domain/validation.ts";
export { resolveWorkbookIdentity } from "./domain/identity-match.ts";
export type { WorkbookIdentityCandidate, WorkbookIdentityMatch } from "./domain/identity-match.ts";
export { suggestWorkbookSheetMapping } from "./domain/mapping-suggestions.ts";
export type { WorkbookPreviewSheet, WorkbookMappingSuggestion } from "./domain/mapping-suggestions.ts";
export { candidateGradeScopeKey, candidateScopeKey, classifyDuplicateSourceRow, findCrossSchoolIdentityConflictRows, findDuplicateSourceRowConflicts, hasCompleteSheetClassification } from "./domain/council-reconciliation.ts";
export type { CouncilIdentityRow, CouncilSourceRowSignature } from "./domain/council-reconciliation.ts";
export { isLearningAreaAssigned } from "./domain/teacher-scope.ts";
export type { TeachingAssignmentScope } from "./domain/teacher-scope.ts";
