# Consolidated council workbook intake — implementation plan

**Design:** `docs/superpowers/specs/2026-12-04-consolidated-council-workbook-intake-design.md`  
**Base:** `4c52c381ffe18332fa4c6b2bbe7f94540fe68e3b`  
**Branch:** `feat/council-workbook-intake`  
**Status:** Implementation in progress on the feature branch. The first end-to-end code path is implemented; production migration, seed execution, deployment and final merge remain gated.

## Phase 1 — Data model and permission

- [x] Add ImportBatch parent/child lineage with a nullable self-relation.
- [x] Add migration constraints and indexes ensuring parent/child batches belong to the same assessment and source file; parent is council-scoped and child is school-scoped.
- [x] Add a dedicated council workbook import permission and assign it only to the intended council administrator role.
- [x] Add migration replay and integrity tests.
- [ ] Add access tests for council membership, assessment ownership and school participation.

## Phase 2 — Council upload and sheet mapping

- [x] Add council-scoped private XLSX upload using uploader/council/assessment storage path.
- [x] Create parent batch and preserve source file hash and worksheet metadata.
- [x] Add table-first upload and worksheet classification UI to the council assessment workspace.
- [x] Require explicit mapping of each selected worksheet to a registered participating school, configured grade, header/data row, stable candidate identifier and learning-area columns.
- [x] Snapshot mapping on the parent batch; never mutate it after staging.
- [x] Keep ignored tabs visible in the source manifest.

## Phase 3 — Staging and reconciliation

- [x] Stage source rows/cells once under the parent batch.
- [x] Create school-scoped child batches and stage their candidate/results against parent source rows/cells.
- [x] Match candidates only within the mapped school and grade using stable identifiers.
- [x] Add exact-duplicate, conflicting-mark, duplicate-candidate and cross-school identity detection.
- [x] Add explicit keep/ignore and conflict-resolution actions with reasons and audit events.
- [x] Require complete selected-candidate coverage and all required learning-area mappings before readiness.
- [x] Add a school-by-school reconciliation table and issue/source-row details.

## Phase 4 — Atomic commit and lifecycle integration

- [x] Implement council-authorized parent commit with transaction-time reauthorization.
- [x] Commit every school child batch and its draft SubmissionRevision in one serializable transaction.
- [x] Ensure one child ImportCommit per school revision and one parent completion state only after all children succeed.
- [x] Roll back every school if any child fails, is locked, or has blocking issues.
- [x] Keep all school revisions in DRAFT; do not submit, verify, accept, consolidate or publish automatically.
- [x] Add audit events and idempotent retry behaviour.

## Phase 5 — Verification

The application verification job passed on commit `22f65bf12874d3a611b1a71574da870359cce6bf`: dependency install, Prisma Client generation, security audit, lint, Cloudflare binding generation, typecheck, test and production build. The PostgreSQL job applied all five migrations successfully, then its schema-drift guard reported only the pre-existing intentional partial index `publication_snapshot_once_uq` (managed by `0002_physical_constraints` and not representable in the Prisma datamodel). The CI guard now explicitly allows that one known physical index and is awaiting a fresh run. The physical-constraint SQL tests did not run in that failed attempt.

- [ ] Unit tests for mapping, duplicate reconciliation, source provenance and bounds.
- [ ] Integration tests for authorization, cross-tenant isolation, rollback, concurrency and idempotency.
- [x] Regression tests for the existing school workbook import flow.
- [ ] Run lint, typecheck, unit tests, production build and PostgreSQL migration/integrity/replay/backup-restore CI.
- [ ] Review complete diff and CI evidence; merge only when all required checks pass.

## Operational gates (separate from code delivery)

- [ ] Review migration and permission seed changes before applying to Aiven.
- [ ] Run the access seed only after separately approved operational readiness.
- [ ] Verify Hyperdrive/Worker environment and deploy only after migration/seed readiness.
- [ ] Validate against a truly anonymised council workbook with confirmed source-tab/grade mapping and registered school-code crosswalk.

## Current blockers for representative-data acceptance

The current 63-sheet pseudonymised workbook exceeds the parser's 50-sheet limit and its generic source sheet names do not identify grades or authoritative submissions. It must not be used as a production import test until source classification, grade mapping, official school-code crosswalk and stable candidate identifiers are confirmed.
