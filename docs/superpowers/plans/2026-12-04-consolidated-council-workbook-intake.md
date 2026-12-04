# Consolidated council workbook intake — implementation plan

**Design:** `docs/superpowers/specs/2026-12-04-consolidated-council-workbook-intake-design.md`  
**Base:** `4c52c381ffe18332fa4c6b2bbe7f94540fe68e3b`  
**Branch:** `feat/council-workbook-intake`  
**Status:** Implementation and test hardening are CI-verified on the feature branch. PR #9 remains draft; council-confirmed workbook validation, active Worker runtime enablement, code review, production migration, seed execution, deployment and merge remain separately gated.

## Phase 1 — Data model and permission

- [x] Add ImportBatch parent/child lineage with a nullable self-relation.
- [x] Add migration constraints and indexes ensuring parent/child batches belong to the same assessment and source file; parent is council-scoped and child is school-scoped.
- [x] Add a dedicated council workbook import permission and assign it only to the intended council administrator role.
- [x] Add migration replay and integrity tests.
- [x] Add a focused access test proving council workbook intake requires its dedicated permission; existing access tests continue to cover exact council scoping.
- [x] Add server-action transaction-boundary tests for council authorization denial and rollback; PostgreSQL integration confirms denied actors cannot write and a later child failure rolls back earlier child writes.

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

The latest GitHub Actions run [47294109470](https://github.com/poptramark-eng/school/actions/runs/47294109470) passed both jobs on commit `724ba1e029a38667c2b30e740fe80a035c2de7f3`. It passed locked install, Prisma Client generation, security audit, lint, Cloudflare binding generation, typecheck, unit tests, production build, PostgreSQL 18.7 migrations, schema drift, physical integrity, the new council action authorization/rollback integration test, concurrent geography/enrolment tests, migration replay and backup/restore.

The verified code includes a server-only Supabase secret-key client for workbook downloads during mapping and staging after Aiven verifies the current council member's permission. This allows another authorized council administrator to review a colleague's uploader-owned object without broadening Storage RLS. The Cloudflare Worker script's version 10 now contains the `SUPABASE_SECRET_KEY` secret binding, but the active 100% deployment is still version 9, which does not contain it. No deployment was performed; cross-admin workbook review remains disabled until an approved deployment and runtime verification.

- [x] Unit tests for candidate scope keys, exact/conflicting duplicate groups, cross-school identity conflicts and complete worksheet classification.
- [x] Parser boundary tests for worksheet count, per-sheet row count and total workbook cell count.
- [x] Add focused tests for malformed/oversized mapping payloads, invalid identifiers/columns/row ordering, source-cell/formula/cached-value provenance and 5,000-row/50,000-cell staging boundaries.
- [x] SQL integration tests for parent/child lineage, assessment/source-file consistency, parent/child scope, same-assessment school participation and atomic rollback of partial child commits; dedicated permission/scope unit tests.
- [x] Exercise the shared authorized transaction runner used by the commit server action: unauthorized scope denial, PostgreSQL-backed atomic rollback after a simulated later-school failure, and idempotent committed-parent retry detection.
- [x] Regression tests for the existing school workbook import flow.
- [x] Lint, typecheck, unit tests, production build, PostgreSQL migration/integrity, clean replay and backup/restore CI passed on `ec68f1418059129dc0ee52f854526b0f572f096e` (GitHub Actions run `47288233225`).
- [ ] Review the complete implementation diff and remaining integration-test gaps before merge. PR remains draft and unmerged pending review and operational gates.

### Additional hardening verified in the latest run

- Every row in an identical or conflicting duplicate group is blocked until an explicit match/ignore decision is made.
- Manual match/ignore and whole-import rejection require a reason; decisions are written to validation history/audit events.
- Cross-school duplicate detection checks normalized source and registered learner identifiers, including when schools hold separate learner records; manual matching and final commit both repeat the check.
- Optional unmapped learning areas are omitted from source staging and become MISSING results in the final school draft; required areas still block readiness when unmapped.
- The lineage trigger checks school participation against the batch assessment on insert and when assessment-school scope is updated.
- Failed upload finalization paths attempt private-object cleanup.
- A server-only Supabase admin client is used only after Aiven authorization for cross-admin workbook downloads during mapping and staging; `SUPABASE_SECRET_KEY` remains a required, unconfigured deployment secret.

## Operational gates (separate from code delivery)

- [x] Configure `SUPABASE_SECRET_KEY` as a Cloudflare secret binding on Worker version 10; its value was never retrieved or exposed.
- [ ] After separate deployment approval, deploy a version carrying the binding, verify the active 100% deployment version contains it and perform a safe runtime availability check before enabling cross-admin workbook review. Current active version 9 lacks the binding.

- [ ] Review migration and permission seed changes before applying to Aiven.
- [ ] Run the access seed only after separately approved operational readiness.
- [ ] Verify Hyperdrive/Worker environment and deploy only after migration/seed readiness.
- [ ] Validate against a truly anonymised council workbook with confirmed source-tab/grade mapping and registered school-code crosswalk.

## Current blockers for representative-data acceptance

The current 63-sheet pseudonymised workbook exceeds the parser's 50-sheet limit and its generic source sheet names do not identify grades or authoritative submissions. It must not be used as a production import test until source classification, grade mapping, official school-code crosswalk and stable candidate identifiers are confirmed.
