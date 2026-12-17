import assert from "node:assert/strict";
import test from "node:test";
import { previewLearnerRegisterImport, type ExistingLearnerIdentity } from "../lib/modules/learner-registry/index.ts";

const schoolId = "school-a";
const existing: ExistingLearnerIdentity[] = [
  { id: "learner-1", displayName: "Amina Wanjiru", genderCode: null, enrolments: [] },
  { id: "learner-2", displayName: "Brian Otieno", genderCode: "MALE", enrolments: [{ id: "e2", schoolId: "school-b", startsOn: new Date("2026-01-01"), status: "ACTIVE" }] },
  { id: "learner-3", displayName: "Cynthia Achieng", genderCode: "FEMALE", enrolments: [{ id: "e3", schoolId, startsOn: new Date("2026-01-01"), status: "ACTIVE" }] }
];
const lookup = new Map([["AMINA-1", existing[0]], ["BRIAN-1", existing[1]], ["CYNTHIA-1", existing[2]]]);
const preview = (rows: Parameters<typeof previewLearnerRegisterImport>[0]["rows"]) =>
  previewLearnerRegisterImport({ rows, existingByIdentifier: lookup, schoolId, effectiveDate: new Date("2026-12-17") });

test("classifies new, matching and already-enrolled learners", () => {
  const result = preview([
    { rowNumber: 2, learnerIdentifier: "NEW-1", displayName: "David Kimani" },
    { rowNumber: 3, learnerIdentifier: "AMINA-1", displayName: "amina WANJIRU", genderCode: "FEMALE" },
    { rowNumber: 4, learnerIdentifier: "CYNTHIA-1", displayName: "Cynthia Achieng" }
  ]);
  assert.equal(result.canCommit, true);
  assert.equal(result.counts.NEW_LEARNER, 1);
  assert.equal(result.counts.MATCHED_EXISTING, 1);
  assert.equal(result.counts.ALREADY_ENROLLED, 1);
});

test("blocks duplicate identifiers, identity conflicts and overlapping enrolments", () => {
  const result = preview([
    { rowNumber: 2, learnerIdentifier: "DUP-1", displayName: "Eunice Wairimu" },
    { rowNumber: 3, learnerIdentifier: " dup-1 ", displayName: "Eunice Wairimu" },
    { rowNumber: 4, learnerIdentifier: "AMINA-1", displayName: "Amina Atieno" },
    { rowNumber: 5, learnerIdentifier: "BRIAN-1", displayName: "Brian Otieno" }
  ]);
  assert.equal(result.canCommit, false);
  assert.equal(result.counts.DUPLICATE_IDENTIFIER, 1);
  assert.equal(result.counts.IDENTITY_CONFLICT, 1);
  assert.equal(result.counts.ENROLMENT_CONFLICT, 1);
});

test("exclusion revalidates duplicate identifiers and allows invalid rows to be skipped", () => {
  const result = preview([
    { rowNumber: 2, learnerIdentifier: "DUP-1", displayName: "Eunice Wairimu", included: false },
    { rowNumber: 3, learnerIdentifier: " dup-1 ", displayName: "Eunice Wairimu" },
    { rowNumber: 4, learnerIdentifier: "", displayName: "Invalid", included: false }
  ]);
  assert.equal(result.canCommit, true);
  assert.equal(result.counts.EXCLUDED, 2);
  assert.equal(result.counts.NEW_LEARNER, 1);
});

test("does not commit an empty or fully excluded register", () => {
  assert.equal(preview([]).canCommit, false);
  assert.equal(preview([{ rowNumber: 2, learnerIdentifier: "ID-1", displayName: "Valid Name", included: false }]).canCommit, false);
});

test("a retry after a successful enrolment is classified as already enrolled", () => {
  const first = preview([{ rowNumber: 2, learnerIdentifier: "RETRY-1", displayName: "Diana Njeri" }]);
  assert.equal(first.rows[0].status, "NEW_LEARNER");
  const afterCommit = new Map(lookup);
  afterCommit.set("RETRY-1", {
    id: "learner-retry",
    displayName: "Diana Njeri",
    genderCode: null,
    enrolments: [{ id: "retry-enrolment", schoolId, startsOn: new Date("2026-12-17"), status: "ACTIVE" }]
  });
  const retry = previewLearnerRegisterImport({
    rows: [{ rowNumber: 2, learnerIdentifier: "RETRY-1", displayName: "Diana Njeri" }],
    existingByIdentifier: afterCommit,
    schoolId,
    effectiveDate: new Date("2026-12-17")
  });
  assert.equal(retry.rows[0].status, "ALREADY_ENROLLED");
});
