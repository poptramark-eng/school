# Consolidated council workbook intake — implementation plan

**Design:** `docs/superpowers/specs/2026-12-04-consolidated-council-workbook-intake-design.md`  
**Base:** `4c52c381ffe18332fa4c6b2bbe7f94540fe68e3b`  
**Branch:** `feat/council-workbook-intake`  
**Status:** Implementation complete and CI-verified on the feature branch. PR #9 remains draft; production migration, seed execution, deployment and merge remain separately gated.

## Phase 1 — Data model and permission

- [x] Add ImportBatch parent/child lineage with a nullable self-relation.
- [x] Add migration constraints and indexes ensuring parent/child batches belong to the same assessment and source file; parent is council-scoped and child is school-scoped.
- [x] Add a dedicated council workbook import permission and assign it only to the intended council administrator role.
- [x] Add migration replay and integrity tests.
- [x] Add a focused access test proving council workbook intake requires its dedicated permission; existing access tests continue to cover exact council scoping.
- [ ] Add server-action integration tests for cross-tenant denial, participation changes, and transaction rollback.

## Phase 2 — Council upload and sheet mapping

- [x] Add council-scoped private XLSX upload using uploader/council/assessment storage path.
- [x] Create parent batch and preserve source file hash and worksheet metadata.
- [x] Add table-first upload and worksheet classification UI to the council assessment workspace.
- [x] Require explicit classification of every visible worksheet as included or ignored; map each included worksheet to a registered participating school, configured grade, header/data row, stable candidate identifier and learning-area columns.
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

The latest GitHub Actions run `47286755491` passed both jobs on commit `b6ec696d2cd2e5f9d77b9f4e4f2cc21fdb720093`. The application job passed dependency install, Prisma Client generation, security audit, lint, Cloudflare binding generation, typecheck, unit tests and production build. The PostgreSQL job applied all five migrations, verified schema drift with the documented exception for the pre-existing partial index `publication_snapshot_once_uq`, passed tenant/grade/mark/revision/publication and concurrent geography/enrolment integrity tests, council import lineage/participation SQL tests, migration replay, and backup/restore recovery. The run is the latest verification of the current feature branch.

- [x] Unit tests for candidate scope keys, exact/conflicting duplicate groups, cross-school identity conflicts and complete worksheet classification.
- [ ] Add focused tests for invalid mapping payloads, source-cell provenance and parser/staging bounds.
- [x] SQL integration tests for parent/child lineage, assessment/source-file consistency, parent/child scope and same-assessment school participation; dedicated permission/scope unit tests.
- [ ] Add council action integration tests for assessment ownership, cross-tenant isolation, atomic rollback and idempotent commit retry.
- [x] Regression tests for the existing school workbook import flow.
- [x] Lint, typecheck, unit tests, production build, PostgreSQL migration/integrity, clean replay and backup/restore CI passed on `b6ec696d2cd2e5f9d77b9f4e4f2cc21fdb720093` (GitHub Actions run `47286755491`).
- [ ] Review the complete implementation diff and remaining integration-test gaps before merge. PR remains draft and unmerged pending review and operational gates.

### Additional hardening verified in the latest run

- Every row in an identical or conflicting duplicate group is blocked until an explicit match/ignore decision is made.
- Manual match/ignore and whole-import rejection require a reason; decisions are written to validation history/audit events.
- Cross-school duplicate detection uses normalized learner identifiers, including when schools hold separate learner records; matching and final commit repeat the cross-school check.
- The lineage trigger checks school participation against the batch assessment on insert and when assessment-school scope is updated.
- Failed upload finalization paths attempt private-object cleanup.

## Operational gates (separate from code delivery)

- [ ] Review migration and permission seed changes before applying to Aiven.
- [ ] Run the access seed only after separately approved operational readiness.
- [ ] Verify Hyperdrive/Worker environment and deploy only after migration/seed readiness.
- [ ] Validate against a truly anonymised council workbook with confirmed source-tab/grade mapping and registered school-code crosswalk.

## Current blockers for representative-data acceptance

The current 63-sheet pseudonymised workbook exceeds the parser's 50-sheet limit and its generic source sheet names do not identify grades or authoritative submissions. It must not be used as a production import test until source classification, grade mapping, official school-code crosswalk and stable candidate identifiers are confirmed.
