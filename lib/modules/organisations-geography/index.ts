/**
 * Public API for Organisations & Geography.
 *
 * This module owns the controlled geography reference, effective-dated school
 * geography rules, provenance snapshots and pure import validation.
 * Database orchestration and UI action state remain in outer adapters.
 */
export {
  planGeographyAssignment
} from "./domain/assignment-plan.ts";
export type {
  GeographyAssignmentRecord,
  GeographyAssignmentPlan
} from "./domain/assignment-plan.ts";

export {
  GEOGRAPHY_LEVELS,
  buildSchoolGeographySnapshot
} from "./domain/snapshot.ts";
export type {
  GeographyLevel,
  GeographySnapshotStatus,
  GeographySnapshotInput,
  GeographySnapshotNode,
  GeographySnapshotV1
} from "./domain/snapshot.ts";

export {
  GEOGRAPHY_IMPORT_HEADERS,
  parseGeographyCsv,
  getGeographyCsvPreview
} from "./domain/import.ts";
export type {
  GeographyImportRow,
  GeographyImportIssue,
  GeographyCsvParseResult
} from "./domain/import.ts";

export {
  KENYA_GEOGRAPHY_SOURCE_VERSION,
  KENYA_REGIONS,
  KENYA_COUNTIES,
  KENYA_SUBCOUNTIES
} from "./domain/kenya-reference.ts";
