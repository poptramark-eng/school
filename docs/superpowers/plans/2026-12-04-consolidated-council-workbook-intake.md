# Consolidated council workbook intake — implementation plan

**Design:** `docs/superpowers/specs/2026-12-04-consolidated-council-workbook-intake-design.md`  
**Base:** `4c52c381ffe18332fa4c6b2bbe7f94540fe68e3b`  
**Branch:** `feat/council-workbook-intake`  
**Status:** Planned; no application implementation or database migration has been made yet.

## Phase 1 — Data model and permission

- [ ] Add ImportBatch parent/child lineage with a nullable self-relation.
- [ ] Add migration constraints and indexes ensuring parent/child batches belong to the same assessment and source file; parent is council-scoped and child is school-scoped.
- [ ] Add a dedicated council workbook import permission and assign it only to the intended council administrator role.
- [ ] Add migration replay and integrity tests.
- [ ] Add access tests for council membership, assessment ownership and school participation.

## Phase 2 — Council upload and sheet mapping

- [ ] Add council-scoped private XLSX upload using uploader/council/assessment storage path.
- [ ] Create parent batch and preserve source file hash and worksheet metadata.
- [ ] Add table-first upload and worksheet classification UI to the council assessment workspace.
- [ ] Require explicit mapping of each selected worksheet to a registered participating school, configured grade, header/data row, stable candidate identifier and learning-area columns.
- [ ] Snapshot mapping on the parent batch; never mutate it after staging.
- [ ] Keep ignored tabs visible in the source manifest.

## Phase 3 — Staging and reconciliation

- [ ] Stage source rows/cells once under the parent batch.
- [ ] Create school-scoped child batches and stage their candidate/results against parent source rows/cells.
- [ ] Match candidates only within the mapped school and grade using stable identifiers.
- [ ] Add exact-duplicate, conflicting-mark, duplicate-candidate and cross-school identity detection.
- [ ] Add explicit keep/ignore and conflict-resolution actions with reasons and audit events.
- [ ] Require complete selected-candidate coverage and all required learning-area mappings before readiness.
- [ ] Add a school-by-school reconciliation table and issue/source-row details.

## Phase 4 — Atomic commit and lifecycle integration

- [ ] Implement council-authorized parent commit with transaction-time reauthorization.
- [ ] Commit every school child batch and its draft SubmissionRevision in one serializable transaction.
- [ ] Ensure one child ImportCommit per school revision and one parent completion state only after all children succeed.
- [ ] Roll back every school if any child fails, is locked, or has blocking issues.
- [ ] Keep all school revisions in DRAFT; do not submit, verify, accept, consolidate or publish automatically.
- [ ] Add audit events and idempotent retry behaviour.

## Phase 5 — Verification

- [ ] Unit tests for mapping, duplicate reconciliation, source provenance and bounds.
- [ ] Integration tests for authorization, cross-tenant isolation, rollback, concurrency and idempotency.
- [ ] Regression tests for the existing school workbook import flow.
- [ ] Run lint, typecheck, unit tests, production build and PostgreSQL migration/integrity/replay/backup-restore CI.
- [ ] Review complete diff and CI evidence; merge only when all required checks pass.

## Operational gates (separate from code delivery)

- [ ] Review migration and permission seed changes before applying to Aiven.
- [ ] Run the access seed only after separately approved operational readiness.
- [ ] Verify Hyperdrive/Worker environment and deploy only after migration/seed readiness.
- [ ] Validate against a truly anonymised council workbook with confirmed source-tab/grade mapping and registered school-code crosswalk.

## Current blockers for representative-data acceptance

The current 63-sheet pseudonymised workbook exceeds the parser's 50-sheet limit and its generic source sheet names do not identify grades or authoritative submissions. It must not be used as a production import test until source classification, grade mapping, official school-code crosswalk and stable candidate identifiers are confirmed.
