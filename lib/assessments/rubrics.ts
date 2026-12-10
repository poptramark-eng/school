/**
 * Curriculum-first assessment rubric resolution and validation.
 *
 * Curriculum descriptors are kept separate from numeric conversion bands:
 * a curriculum rubric may describe achievement without defining a percentage
 * conversion. Numeric bands are only used when an authoritative source or an
 * explicitly labelled assessment override supplies them.
 */

export type RubricProvenance =
  | "KICD_CURRICULUM"
  | "KNEC_ASSESSMENT"
  | "COUNCIL_OVERRIDE";

export type RubricCriterion = {
  code: string;
  title: string;
  description: string;
  strand?: string | null;
  subStrand?: string | null;
  learningOutcome?: string | null;
  displayOrder: number;
};

export type RubricPerformanceLevel = {
  code: string;
  label: string;
  displayOrder: number;
};

export type RubricDescriptor = {
  criterionCode: string;
  performanceLevelCode: string;
  descriptor: string;
};

export type RubricDescriptorValidationResult = {
  valid: boolean;
  errors: string[];
};

export type RubricNumericBand = {
  code: string;
  label: string;
  lowerBound: number;
  upperBound: number | null;
  displayOrder: number;
};

export type RubricDefinition = {
  id: string;
  version: number;
  provenance: RubricProvenance;
  curriculumVersion: string | null;
  gradeCode: string;
  learningAreaCode: string | null;
  title: string;
  sourceTitle: string;
  sourceUrl: string;
  sourcePage: string | null;
  sourceChecksum: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  criteria: RubricCriterion[];
  performanceLevels: RubricPerformanceLevel[];
  descriptors: RubricDescriptor[];
  numericBands: RubricNumericBand[];
};

export type CriterionScopedRubric = {
  criteria: RubricCriterion[];
  descriptors: RubricDescriptor[];
  scope: {
    mode: "SELECTED_CRITERIA";
    criterionCodes: string[];
    strandReferences: Array<{ strand: string | null; subStrand: string | null }>;
  };
};

/**
 * Restrict a verified catalogue rubric to criteria explicitly selected by the
 * council. Source content is resolved server-side; this helper only accepts
 * codes and never accepts client-authored criterion or descriptor content.
 */
export function buildCriterionScopedRubric(
  criteria: RubricCriterion[],
  descriptors: RubricDescriptor[],
  selectedCodes: string[]
): CriterionScopedRubric | null {
  const codes = selectedCodes.map((code) => code.trim());
  if (codes.length === 0 || codes.length > 40 ||
      codes.some((code) => !code) ||
      new Set(codes).size !== codes.length) return null;

  const selected = new Set(codes);
  const chosenCriteria = criteria.filter((criterion) => selected.has(criterion.code));
  if (chosenCriteria.length !== codes.length) return null;

  const chosenDescriptors = descriptors.filter((descriptor) => selected.has(descriptor.criterionCode));
  const references = new Map<string, { strand: string | null; subStrand: string | null }>();
  for (const criterion of chosenCriteria) {
    const reference = { strand: criterion.strand ?? null, subStrand: criterion.subStrand ?? null };
    references.set(JSON.stringify(reference), reference);
  }

  return {
    criteria: chosenCriteria,
    descriptors: chosenDescriptors,
    scope: {
      mode: "SELECTED_CRITERIA",
      criterionCodes: chosenCriteria.map((criterion) => criterion.code),
      strandReferences: [...references.values()]
    }
  };
}

/**
 * Treat an identical scope as an idempotent retry, but allow a council to
 * create a new immutable version when it changes the selected criteria.
 * Legacy snapshots without explicit scope are intentionally not considered
 * equivalent to a newly requested criterion scope.
 */
export function hasSameCriterionScope(snapshot: unknown, selectedCodes: string[]): boolean {
  if (!snapshot || typeof snapshot !== "object") return false;
  const scope = (snapshot as { scope?: unknown }).scope;
  if (!scope || typeof scope !== "object") return false;
  const scopeRecord = scope as { mode?: unknown; criterionCodes?: unknown };
  const codes = scopeRecord.criterionCodes;
  return scopeRecord.mode === "SELECTED_CRITERIA" && Array.isArray(codes) &&
    codes.length === selectedCodes.length &&
    codes.every((code, index) => typeof code === "string" && code === selectedCodes[index]);
}

export type AssessmentRubricSelection = {
  curriculumDefault: RubricDefinition | null;
  assessmentOverride: RubricDefinition | null;
};

export type ResolvedRubric = {
  rubric: RubricDefinition;
  source: "CURRICULUM_DEFAULT" | "ASSESSMENT_OVERRIDE";
  isOfficial: boolean;
};

export type NumericBandValidationOptions = {
  scoreMin: number;
  scoreMax: number;
  requireFullCoverage?: boolean;
};

export type NumericBandValidationResult = {
  valid: boolean;
  errors: string[];
};

export function validateRubricDescriptors(
  criteria: RubricCriterion[],
  performanceLevels: RubricPerformanceLevel[],
  descriptors: RubricDescriptor[],
  requireCompleteGrid = false
): RubricDescriptorValidationResult {
  const errors: string[] = [];
  const criterionCodes = new Set(criteria.map((item) => item.code));
  const levelCodes = new Set(performanceLevels.map((item) => item.code));
  const pairs = new Set<string>();
  for (const item of descriptors) {
    if (!criterionCodes.has(item.criterionCode)) errors.push(`Descriptor references unknown criterion: ${item.criterionCode}.`);
    if (!levelCodes.has(item.performanceLevelCode)) errors.push(`Descriptor references unknown performance level: ${item.performanceLevelCode}.`);
    if (!item.descriptor.trim()) errors.push("Every criterion/performance-level pair needs a descriptor.");
    const pair = `${item.criterionCode}::${item.performanceLevelCode}`;
    if (pairs.has(pair)) errors.push(`Duplicate descriptor for ${item.criterionCode} at ${item.performanceLevelCode}.`);
    pairs.add(pair);
  }
  if (requireCompleteGrid) {
    for (const criterion of criteria) for (const level of performanceLevels) {
      if (!pairs.has(`${criterion.code}::${level.code}`)) errors.push(`Missing descriptor for ${criterion.code} at ${level.code}.`);
    }
  }
  return { valid: errors.length === 0, errors: [...new Set(errors)] };
}

const isFiniteNumber = (value: number) => Number.isFinite(value);

export function validateNumericRubricBands(
  bands: RubricNumericBand[],
  options: NumericBandValidationOptions
): NumericBandValidationResult {
  const errors: string[] = [];
  if (!isFiniteNumber(options.scoreMin) || !isFiniteNumber(options.scoreMax) ||
      options.scoreMax <= options.scoreMin) {
    return { valid: false, errors: ["The assessment score scale is invalid."] };
  }

  if (bands.length === 0) {
    if (options.requireFullCoverage) errors.push("At least one numeric band is required.");
    return { valid: errors.length === 0, errors };
  }

  const ordered = [...bands].sort((a, b) =>
    a.lowerBound - b.lowerBound || a.displayOrder - b.displayOrder
  );
  const codes = new Set<string>();
  const orders = new Set<number>();

  ordered.forEach((band, index) => {
    if (!band.code.trim()) errors.push("Every numeric band needs a code.");
    if (codes.has(band.code)) errors.push(`Duplicate numeric band code: ${band.code}.`);
    codes.add(band.code);

    if (!Number.isInteger(band.displayOrder) || band.displayOrder < 0 || orders.has(band.displayOrder)) {
      errors.push("Numeric band display order must be a unique non-negative integer.");
    }
    orders.add(band.displayOrder);

    if (!isFiniteNumber(band.lowerBound) || band.lowerBound < options.scoreMin ||
        band.lowerBound > options.scoreMax) {
      errors.push(`Band ${band.code} has a lower bound outside the assessment scale.`);
    }
    if (band.upperBound !== null && (!isFiniteNumber(band.upperBound) ||
        band.upperBound < band.lowerBound || band.upperBound > options.scoreMax)) {
      errors.push(`Band ${band.code} has an invalid upper bound.`);
    }

    const next = ordered[index + 1];
    if (next) {
      if (band.upperBound === null || next.lowerBound <= band.upperBound) {
        errors.push(`Bands ${band.code} and ${next.code} overlap or are not ordered.`);
      } else if (options.requireFullCoverage && next.lowerBound !== band.upperBound + 1) {
        errors.push(`There is a gap between bands ${band.code} and ${next.code}.`);
      }
    }
  });

  if (options.requireFullCoverage) {
    const first = ordered[0];
    const last = ordered[ordered.length - 1];
    if (first.lowerBound !== options.scoreMin) errors.push("Numeric bands do not start at the assessment minimum.");
    if (last.upperBound !== options.scoreMax) errors.push("Numeric bands do not end at the assessment maximum.");
  }

  return { valid: errors.length === 0, errors: [...new Set(errors)] };
}

/**
 * Resolve a rubric for one assessment learning area. An explicit assessment
 * override wins, but the original curriculum default remains attached and
 * unchanged for provenance and comparison.
 */
export function resolveAssessmentRubric(
  selection: AssessmentRubricSelection
): ResolvedRubric | null {
  if (selection.assessmentOverride) {
    return {
      rubric: selection.assessmentOverride,
      source: "ASSESSMENT_OVERRIDE",
      isOfficial: selection.assessmentOverride.provenance !== "COUNCIL_OVERRIDE"
    };
  }
  if (selection.curriculumDefault) {
    return {
      rubric: selection.curriculumDefault,
      source: "CURRICULUM_DEFAULT",
      isOfficial: selection.curriculumDefault.provenance === "KICD_CURRICULUM" ||
        selection.curriculumDefault.provenance === "KNEC_ASSESSMENT"
    };
  }
  return null;
}

/**
 * Create an explicit override copy without mutating the curriculum source.
 * The caller must persist the returned object as a new immutable version.
 */
export function createAssessmentRubricOverride(
  source: RubricDefinition,
  changes: Partial<Pick<RubricDefinition, "title" | "criteria" | "performanceLevels" | "descriptors" | "numericBands">>,
  metadata: { id: string; version: number; reason: string }
): RubricDefinition {
  if (!metadata.reason.trim()) throw new Error("An override reason is required.");
  if (!metadata.id.trim() || !Number.isInteger(metadata.version) || metadata.version < 1) {
    throw new Error("A valid override identifier and version are required.");
  }

  return {
    ...source,
    ...changes,
    id: metadata.id,
    version: metadata.version,
    provenance: "COUNCIL_OVERRIDE",
    title: changes.title ?? source.title,
    sourceTitle: source.sourceTitle,
    sourceUrl: source.sourceUrl,
    sourcePage: source.sourcePage,
    sourceChecksum: source.sourceChecksum,
    criteria: (changes.criteria ?? source.criteria).map((criterion) => ({ ...criterion })),
    performanceLevels: (changes.performanceLevels ?? source.performanceLevels).map((level) => ({ ...level })),
    descriptors: (changes.descriptors ?? source.descriptors).map((descriptor) => ({ ...descriptor })),
    numericBands: (changes.numericBands ?? source.numericBands).map((band) => ({ ...band }))
  };
}

/**
 * The KNEC KJSEA result scale is an assessment-specific numeric scale. It is
 * intentionally not treated as the universal CBE curriculum rubric.
 */
export const KJSEA_2026_NUMERIC_BANDS: readonly RubricNumericBand[] = Object.freeze([
  { code: "EE1", label: "Exceeding Expectation 1", lowerBound: 90, upperBound: 100, displayOrder: 1 },
  { code: "EE2", label: "Exceeding Expectation 2", lowerBound: 75, upperBound: 89, displayOrder: 2 },
  { code: "ME1", label: "Meeting Expectation 1", lowerBound: 58, upperBound: 74, displayOrder: 3 },
  { code: "ME2", label: "Meeting Expectation 2", lowerBound: 41, upperBound: 57, displayOrder: 4 },
  { code: "AE1", label: "Approaching Expectation 1", lowerBound: 31, upperBound: 40, displayOrder: 5 },
  { code: "AE2", label: "Approaching Expectation 2", lowerBound: 21, upperBound: 30, displayOrder: 6 },
  { code: "BE1", label: "Below Expectation 1", lowerBound: 11, upperBound: 20, displayOrder: 7 },
  { code: "BE2", label: "Below Expectation 2", lowerBound: 0, upperBound: 10, displayOrder: 8 }
]);
