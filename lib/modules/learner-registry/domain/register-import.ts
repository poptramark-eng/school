import { normalizeLearnerIdentifier, parseSchoolLearnerInput, learnerNamesMatch, type SchoolLearnerInput } from "./identity.ts";
import { decideLearnerEnrolment, type LearnerEnrolmentSnapshot } from "./enrolment.ts";

export const LEARNER_REGISTER_IMPORT_MAX_ROWS = 1_000;

export type LearnerRegisterImportRowInput = {
  rowNumber: number;
  learnerIdentifier: unknown;
  displayName: unknown;
  genderCode?: unknown;
  included?: boolean;
};

export type ExistingLearnerIdentity = {
  id: string;
  displayName: string;
  genderCode: string | null;
  enrolments: LearnerEnrolmentSnapshot[];
};

export type LearnerRegisterImportRowStatus =
  | "INVALID"
  | "DUPLICATE_IDENTIFIER"
  | "IDENTITY_CONFLICT"
  | "ENROLMENT_CONFLICT"
  | "ALREADY_ENROLLED"
  | "MATCHED_EXISTING"
  | "NEW_LEARNER"
  | "EXCLUDED";

export type LearnerRegisterImportPreviewRow = {
  rowNumber: number;
  learnerIdentifier: string;
  normalizedIdentifier: string | null;
  displayName: string;
  genderCode: SchoolLearnerInput["genderCode"];
  included: boolean;
  status: LearnerRegisterImportRowStatus;
  learnerId: string | null;
  message: string | null;
};

export type LearnerRegisterImportPreview = {
  rows: LearnerRegisterImportPreviewRow[];
  counts: Record<LearnerRegisterImportRowStatus, number>;
  canCommit: boolean;
};

const EMPTY_COUNTS: Record<LearnerRegisterImportRowStatus, number> = {
  INVALID: 0,
  DUPLICATE_IDENTIFIER: 0,
  IDENTITY_CONFLICT: 0,
  ENROLMENT_CONFLICT: 0,
  ALREADY_ENROLLED: 0,
  MATCHED_EXISTING: 0,
  NEW_LEARNER: 0,
  EXCLUDED: 0
};

export function previewLearnerRegisterImport(input: {
  rows: LearnerRegisterImportRowInput[];
  existingByIdentifier: ReadonlyMap<string, ExistingLearnerIdentity>;
  schoolId: string;
  effectiveDate: Date;
}): LearnerRegisterImportPreview {
  if (input.rows.length === 0 || input.rows.length > LEARNER_REGISTER_IMPORT_MAX_ROWS) {
    return { rows: [], counts: { ...EMPTY_COUNTS, INVALID: input.rows.length }, canCommit: false };
  }

  const seen = new Set<string>();
  const rows = input.rows.map((source): LearnerRegisterImportPreviewRow => {
    const parsed = parseSchoolLearnerInput(source);
    const fallbackIdentifier = String(source.learnerIdentifier ?? "").trim();
    const fallbackName = String(source.displayName ?? "").trim();
    if (!parsed) {
      return {
        rowNumber: source.rowNumber,
        learnerIdentifier: fallbackIdentifier,
        normalizedIdentifier: null,
        displayName: fallbackName,
        genderCode: null,
        included: source.included !== false,
        status: "INVALID",
        learnerId: null,
        message: "Enter a valid learner identifier and registered name; gender is optional."
      };
    }

    const normalizedIdentifier = normalizeLearnerIdentifier(parsed.learnerIdentifier);
    if (source.included !== false && seen.has(normalizedIdentifier)) {
      return {
        rowNumber: source.rowNumber,
        learnerIdentifier: parsed.learnerIdentifier,
        normalizedIdentifier,
        displayName: parsed.displayName,
        genderCode: parsed.genderCode,
        included: source.included !== false,
        status: "DUPLICATE_IDENTIFIER",
        learnerId: null,
        message: "This identifier appears more than once in the uploaded register."
      };
    }
    if (source.included !== false) seen.add(normalizedIdentifier);

    const existing = input.existingByIdentifier.get(normalizedIdentifier);
    if (!existing) {
      return {
        rowNumber: source.rowNumber, learnerIdentifier: parsed.learnerIdentifier,
        normalizedIdentifier, displayName: parsed.displayName, genderCode: parsed.genderCode,
        included: source.included !== false, status: "NEW_LEARNER", learnerId: null, message: null
      };
    }
    if (!learnerNamesMatch(existing.displayName, parsed.displayName)) {
      return {
        rowNumber: source.rowNumber, learnerIdentifier: parsed.learnerIdentifier,
        normalizedIdentifier, displayName: parsed.displayName, genderCode: parsed.genderCode,
        included: source.included !== false, status: "IDENTITY_CONFLICT", learnerId: existing.id,
        message: "The identifier already belongs to a learner with a different registered name."
      };
    }

    const decision = decideLearnerEnrolment({
      existing: existing.enrolments,
      schoolId: input.schoolId,
      effectiveDate: input.effectiveDate
    });
    if (decision.kind === "CONFLICT") {
      return {
        rowNumber: source.rowNumber, learnerIdentifier: parsed.learnerIdentifier,
        normalizedIdentifier, displayName: parsed.displayName, genderCode: parsed.genderCode,
        included: source.included !== false, status: "ENROLMENT_CONFLICT", learnerId: existing.id,
        message: "The learner has another current or future enrolment that overlaps this school enrolment."
      };
    }
    if (decision.kind === "ALREADY_ENROLLED") {
      return {
        rowNumber: source.rowNumber, learnerIdentifier: parsed.learnerIdentifier,
        normalizedIdentifier, displayName: parsed.displayName, genderCode: parsed.genderCode,
        included: source.included !== false, status: "ALREADY_ENROLLED", learnerId: existing.id,
        message: existing.genderCode === null && parsed.genderCode ? "Already enrolled; a missing gender value may be recorded." : "Already actively enrolled at this school."
      };
    }
    return {
      rowNumber: source.rowNumber, learnerIdentifier: parsed.learnerIdentifier,
      normalizedIdentifier, displayName: parsed.displayName, genderCode: parsed.genderCode,
      included: source.included !== false, status: "MATCHED_EXISTING", learnerId: existing.id, message: null
    };
  });

  for (const row of rows) {
    if (!row.included) row.status = "EXCLUDED";
  }
  const counts = { ...EMPTY_COUNTS };
  for (const row of rows) counts[row.status]++;
  const hasBlockingRows = rows.some((row) =>
    row.included && ["INVALID", "DUPLICATE_IDENTIFIER", "IDENTITY_CONFLICT", "ENROLMENT_CONFLICT"].includes(row.status)
  );
  const hasCommitRows = rows.some((row) =>
    row.included && ["NEW_LEARNER", "MATCHED_EXISTING", "ALREADY_ENROLLED"].includes(row.status)
  );
  return { rows, counts, canCommit: !hasBlockingRows && hasCommitRows };
}

