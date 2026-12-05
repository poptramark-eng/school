import assert from "node:assert/strict";
import test from "node:test";
import {
  councilWorkbookStagingLimitExceeded,
  isCouncilWorkbookCommitRetry,
  runAuthorizedCouncilImportTransaction,
  snapshotCouncilSourceCell,
  validateCouncilWorkbookMappingPayload
} from "../lib/imports/council-workbook-workflow.ts";

const participationId = "10000000-0000-4000-8000-000000000001";
const gradeId = "20000000-0000-4000-8000-000000000001";
const areaId = "30000000-0000-4000-8000-000000000001";
const limits = { sheets: 50, rowsPerSheet: 10_000 };

function validMapping(overrides: Record<string, unknown> = {}) {
  return {
    sheetIndex: 0,
    participationId,
    gradeId,
    headerRow: 1,
    dataStartRow: 2,
    identifierColumn: "A",
    areas: [{ areaId, column: "B" }],
    ...overrides
  };
}

test("accepts a bounded and structurally valid mapping payload", () => {
  const result = validateCouncilWorkbookMappingPayload(JSON.stringify({
    sheets: [validMapping()],
    ignoredSheetIndexes: [1]
  }), limits);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.sheets[0].identifierColumn, "A");
    assert.deepEqual(result.value.ignoredSheetIndexes, [1]);
  }
});

test("allows omitted or empty optional workbook columns and rejects malformed column names", () => {
  const omitted = validateCouncilWorkbookMappingPayload(JSON.stringify({
    sheets: [validMapping()],
    ignoredSheetIndexes: []
  }), limits);
  assert.equal(omitted.ok, true);

  const emptyOptional = validateCouncilWorkbookMappingPayload(JSON.stringify({
    sheets: [validMapping({ learnerNameColumn: "", gradeCodeColumn: "" })],
    ignoredSheetIndexes: []
  }), limits);
  assert.equal(emptyOptional.ok, true);
  if (emptyOptional.ok) {
    assert.equal(emptyOptional.value.sheets[0].learnerNameColumn, undefined);
    assert.equal(emptyOptional.value.sheets[0].gradeCodeColumn, undefined);
  }

  const configuredOptional = validateCouncilWorkbookMappingPayload(JSON.stringify({
    sheets: [validMapping({ learnerNameColumn: "C", gradeCodeColumn: "D" })],
    ignoredSheetIndexes: []
  }), limits);
  assert.equal(configuredOptional.ok, true);
});

test("rejects malformed JSON, oversized payloads and non-object payloads", () => {
  assert.equal(validateCouncilWorkbookMappingPayload("{", limits).ok, false);
  assert.equal(validateCouncilWorkbookMappingPayload("x".repeat(100_001), limits).ok, false);
  assert.equal(validateCouncilWorkbookMappingPayload("[]", limits).ok, false);
});

test("rejects invalid identifiers, column names and row ordering", () => {
  for (const mapping of [
    validMapping({ participationId: "not-a-uuid" }),
    validMapping({ identifierColumn: "A1" }),
    validMapping({ learnerNameColumn: "A1" }),
    validMapping({ gradeCodeColumn: "B1" }),
    validMapping({ headerRow: 2, dataStartRow: 2 }),
    validMapping({ dataStartRow: 10_001 }),
    validMapping({ areas: [{ areaId, column: "A" }] }),
    validMapping({ areas: [{ areaId, column: "B" }, { areaId, column: "C" }] })
  ]) {
    const result = validateCouncilWorkbookMappingPayload(JSON.stringify({ sheets: [mapping], ignoredSheetIndexes: [] }), limits);
    assert.equal(result.ok, false);
  }
});

test("rejects duplicate sheet mappings and conflicting include/ignore classifications", () => {
  const duplicate = validateCouncilWorkbookMappingPayload(JSON.stringify({
    sheets: [validMapping(), validMapping()],
    ignoredSheetIndexes: []
  }), limits);
  assert.equal(duplicate.ok, false);

  const conflict = validateCouncilWorkbookMappingPayload(JSON.stringify({
    sheets: [validMapping()],
    ignoredSheetIndexes: [0, 0]
  }), limits);
  assert.equal(conflict.ok, false);

  const duplicateIgnored = validateCouncilWorkbookMappingPayload(JSON.stringify({
    sheets: [validMapping()],
    ignoredSheetIndexes: [1, 1]
  }), limits);
  assert.equal(duplicateIgnored.ok, false);
});

test("preserves original source-cell reference, formula and cached value", () => {
  const snapshot = snapshotCouncilSourceCell({
    reference: "D17",
    type: "formula",
    rawText: "87.5",
    formulaText: "SUM(B17:C17)",
    cachedValueText: "87.5"
  }, "D17", "learningArea:" + areaId);
  assert.deepEqual(snapshot, {
    cellReference: "D17",
    rawType: "formula",
    rawText: "87.5",
    formulaText: "SUM(B17:C17)",
    cachedValueText: "87.5",
    mappedField: "learningArea:" + areaId
  });
});

test("records blank mapped cells with their expected workbook coordinate", () => {
  assert.deepEqual(snapshotCouncilSourceCell(undefined, "C9", "learningArea:" + areaId), {
    cellReference: "C9",
    rawType: "blank",
    rawText: null,
    formulaText: null,
    cachedValueText: null,
    mappedField: "learningArea:" + areaId
  });
});

test("enforces mapped-row and mapped-cell staging bounds at the exact limits", () => {
  const configured = { mappedRows: 5_000, mappedCells: 50_000 };
  assert.equal(councilWorkbookStagingLimitExceeded({ mappedRows: 5_000, mappedCells: 50_000 }, configured), null);
  assert.equal(councilWorkbookStagingLimitExceeded({ mappedRows: 5_001, mappedCells: 10 }, configured), "row_limit");
  assert.equal(councilWorkbookStagingLimitExceeded({ mappedRows: 5_000, mappedCells: 50_001 }, configured), "cell_limit");
});

class TransactionalFakeDatabase<State> {
  state: State;
  constructor(initial: State) { this.state = initial; }

  async $transaction<T>(operation: (transaction: { state: State }) => Promise<T>): Promise<T> {
    const working = structuredClone(this.state);
    try {
      const result = await operation({ state: working });
      this.state = working;
      return result;
    } catch (error) {
      throw error;
    }
  }
}

test("server-action transaction denies a user outside the council before running work", async () => {
  const db = new TransactionalFakeDatabase({ committed: 0 });
  let operationCalled = false;
  const result = await runAuthorizedCouncilImportTransaction(
    db,
    async () => null,
    async () => { operationCalled = true; return "success"; },
    "forbidden"
  );
  assert.equal(result, "forbidden");
  assert.equal(operationCalled, false);
  assert.equal(db.state.committed, 0);
});

test("server-action transaction rolls back all writes when a later child commit fails", async () => {
  const db = new TransactionalFakeDatabase({ childCommits: [] as string[], parentStatus: "READY_TO_COMMIT" });
  await assert.rejects(() => runAuthorizedCouncilImportTransaction(
    db,
    async () => ({ actorId: "council-admin" }),
    async (tx) => {
      tx.state.childCommits.push("school-a");
      tx.state.parentStatus = "COMMITTED";
      throw new Error("simulated second school constraint failure");
    },
    "forbidden",
    { isolationLevel: "Serializable", timeout: 60_000 }
  ), /simulated second school constraint failure/);
  assert.deepEqual(db.state, { childCommits: [], parentStatus: "READY_TO_COMMIT" });
});

test("a repeated server-action commit is idempotent only when every child has a commit", () => {
  assert.equal(isCouncilWorkbookCommitRetry({
    status: "COMMITTED",
    children: [{ hasCommit: true }, { hasCommit: true }]
  }), true);
  assert.equal(isCouncilWorkbookCommitRetry({
    status: "COMMITTED",
    children: [{ hasCommit: true }, { hasCommit: false }]
  }), false);
  assert.equal(isCouncilWorkbookCommitRetry({
    status: "READY_TO_COMMIT",
    children: [{ hasCommit: true }]
  }), false);
});
