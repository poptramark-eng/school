# Consolidated council workbook intake — technical design

**Date:** 2026-12-04  
**Status:** Proposed implementation design following approved first-release scope  
**Project:** Softflix Assessment Platform  
**Repository:** poptramark-eng/school  
**Decision reference:** Existing Softflix Notion project record, Import scope decision — 2026-12-04

## Decision

Support both school-scoped workbooks and consolidated multi-school council workbooks in the first release. Keep the existing school import flow intact. Add a separate council-authorized intake and reconciliation workflow that creates school-scoped draft submission revisions through the existing result lifecycle.

A council workbook is not a direct path to published results. It must never bypass school review/release, council verification/acceptance, report consolidation, or publication approval.

## Current repository facts

- The XLSX parser is shared at lib/imports/xlsx.ts and already preserves worksheet visibility, row/cell references, raw cell types, formula text and cached formula values.
- School imports are staged and validated before commit. The school path enforces candidate coverage and commits one school draft revision per ImportBatch.
- ImportBatch.assessmentSchoolId is nullable, but ImportCommit links one batch to one SubmissionRevision. ImportSheet/ImportRow/ImportCellValue preserve source provenance.
- ImportProfile and ImportProfileVersion already exist for council-specific mapping definitions.
- Council consolidation currently reads explicitly accepted school submission revisions and produces immutable report snapshots. It does not ingest council workbooks.
- The private Supabase bucket policy scopes objects to the authenticated uploader's first folder and accepts three additional UUID path segments. A council upload can use the same policy shape with uploader/council/assessment folders; no broader object access is needed.
- The current workbook parser allows at most 50 sheets, 10,000 rows per sheet and 8 MiB compressed / 32 MiB expanded. The reviewed 63-sheet, 3.61 MB workbook exceeds the sheet limit and cannot be accepted unchanged.

## Goals

1. Accept a multi-school workbook from an authorized council member for one council assessment.
2. Let the operator explicitly classify each relevant visible worksheet and map it to one registered school, one assessment grade, header/data rows, learner identifier and configured learning-area columns.
3. Support multiple grade worksheets per school and multiple schools per workbook.
4. Preserve original workbook bytes, worksheet/row/cell provenance, formulas and cached values.
5. Detect repeated source rows, repeated candidate identities and conflicting marks before commit.
6. Resolve learner identity against candidates already selected for the assessment; never create learner/candidate records implicitly.
7. Stage school-specific child batches and commit all selected schools' draft revisions in one database transaction after council confirmation.
8. Keep school review/release and council verification/acceptance unchanged.
9. Retain the existing school workbook upload and commit behaviour without regression.

## Non-goals

- Importing arbitrary council workbook layouts without explicit mapping.
- Inferring grade, school, cluster, source authority or candidate identity from names, sheet order or marks.
- Creating schools, council affiliations, learners, enrolments, assessment candidates or learning areas from a workbook.
- Directly accepting, publishing or ranking imported results.
- Automatically resolving conflicting marks by choosing the first, latest, highest or most common row.
- Expanding parser limits solely to accept the current 63-sheet workbook. The workbook must first be reduced/classified or a separately justified bounded parser change must be reviewed.
- Importing the current pseudonymised workbook as production data. It is a structural analysis sample and has unresolved source-tab, grade and school/cluster crosswalks.

## Proposed workflow

1. **Create council import:** Check authenticated active council membership, dedicated council import permission, active council, open assessment and uploader-owned storage path. Create a parent ImportBatch with no assessmentSchoolId and persist the source file hash and workbook sheet metadata.
2. **Classify and map:** Operator marks each sheet as ignored or data-bearing. Every data-bearing sheet must map to exactly one active assessment participation/school, one configured grade, a header row, data start row, stable learner identifier (or explicit candidate number mapping), and each required learning area. Hidden sheets are excluded unless deliberately enabled through a separate reviewed design.
3. **Validate mapping:** Reject duplicate sheet mappings, duplicate column mappings, unsupported grades/areas, missing required areas, invalid ranges, sheets with no data rows and school/grade mappings not in the assessment. Require explicit source authority when multiple sheets contain overlapping school/grade populations.
4. **Stage and reconcile:** Store source rows/cells once under the parent batch. Create one child ImportBatch per school (linked to the parent) and stage candidate/result records against the original parent rows/cells. Match only against existing AssessmentCandidate records for that school and grade. Stable identifiers are the matching key; names may assist human review but are never sufficient for automatic identity matching.
5. **Duplicate analysis:** Group rows by assessment, school, grade, stable candidate identifier and learning area. Exact repeated rows are flagged as duplicate source evidence and require an explicit keep/ignore decision tied to a source worksheet. Conflicting values are blocking errors and require an authorized human resolution with reason. A repeated candidate across different schools is not auto-merged; it is a cross-school identity conflict requiring review.
6. **Review:** Show a school-by-school reconciliation summary, worksheet mapping, candidate match state, duplicate/conflict evidence, missing candidates, missing required results and blocking issues. Do not expose one school's private learner data to another school. Council operators may see data only within their own council assessment.
7. **Commit:** A council import commit action rechecks authorization and all child batch states inside one serializable transaction. It creates/updates each school's DRAFT submission revision using the existing result semantics, creates one ImportCommit per child batch, and records audit events. If any school fails validation or locking, the entire parent commit rolls back. No submission is marked SUBMITTED or ACCEPTED.
8. **School release:** Each school reviews its imported draft and explicitly submits/releases it through the existing school workflow. Council verification, acceptance and report consolidation continue unchanged.
9. **Audit and retention:** Keep source workbook hash, uploader, mappings, profile version, source row/cell references, duplicate decisions, conflict resolutions, child batch IDs, per-school commit outcomes and audit events. Do not put learner names or marks in application logs.

## Data model direction

- Add a nullable self-reference to ImportBatch for parent/child lineage (parentBatchId / childBatches). The parent batch has assessmentSchoolId null; each child batch has the relevant assessmentSchoolId and same assessment/source file.
- Parent batch owns ImportSheet, ImportRow and ImportCellValue source evidence. Child StagedCandidate and StagedResult records reference those original rows/cells; confirm that relational constraints and all current workspace queries preserve this lineage.
- Use ImportProfileVersion for reusable council workbook mappings only after the user explicitly saves a reusable profile. Per-import mapping must be snapshotted on the parent batch and immutable after staging.
- Keep ImportCommit one-to-one with each child batch and school SubmissionRevision. Parent batch status reflects the overall workflow and is committed only when every child batch is committed.
- Add a dedicated permission code for council workbook intake/commit and assign it only to the intended council administration role(s) in the access seed. Do not reuse the report-consolidation permission as an import permission.
- Add database constraints/indexes and migration tests for parent/child batch lineage, assessment/council scope consistency and idempotency. Avoid a second candidate/result schema.

## Authorization and tenant isolation

- Authorize upload, mapping, staging, review, resolution and commit server-side; never rely on hidden form fields or route IDs.
- Confirm the council owns the assessment and every mapped school is an active assessment participation affiliated with that council.
- Revalidate permissions and assessment state inside each write transaction.
- Scope every child batch and candidate lookup to the mapped assessmentSchoolId and assessmentId.
- Prevent a council user from reading or changing batches for another council, and prevent a school user from reading other schools' staged rows.
- Store source files privately under uploader/council/assessment path segments. Use server-side authorization for downloads; do not create public URLs.
- Treat workbook content, formulas, labels, hidden sheets and hyperlinks as untrusted data. Do not execute formulas or external links.
- Enforce upload, decompression, sheet, row, cell and processing limits before database staging.

## User experience

- Add a distinct “Council workbook import” entry point in the council assessment workspace, separate from report consolidation.
- Keep a formal, table-first interface: workbook details, sheet classification/mapping table, school reconciliation table, issue table and per-school counts.
- Use explicit steps: Upload → Map sheets → Reconcile → Review → Confirm import.
- Default unknown sheets to ignored/unmapped, not guessed.
- Show source worksheet and row references on every issue.
- Require a reason for conflict resolution and display the selected source row(s).
- Make the commit action explicit and irreversible within that import batch; corrections after commit use the existing school draft/revision correction workflow, not mutation of source evidence.

## Testing

- Unit tests: multi-sheet mapping validation, mapping uniqueness, school/grade scope, identifier matching, duplicate exact rows, conflicting marks, cross-school identity conflicts, ignored tabs, formula cached values, hidden tabs, row/sheet/cell bounds and source provenance.
- Integration tests: unauthorized council member, cross-council assessment, school not participating, locked/closed assessment, partial child batch, concurrent commit, idempotent retry, one school commit failure rolling back every child, audit completeness and school visibility isolation.
- Regression tests: existing school workbook upload, mapping, staging, manual correction, candidate coverage and commit.
- Database CI: migration apply/replay, constraints, transaction rollback and concurrent overlap tests.
- Build gates: lint, typecheck, full unit tests, production build and PostgreSQL migration/integrity/replay/backup-restore workflow.

## Rollout and operational boundaries

- Implement on a feature branch and merge only after CI passes.
- No Aiven migration, access seed execution, Hyperdrive/Cloudflare Worker configuration, deployment or production data mutation as part of code implementation unless separately authorized.
- Apply schema migration and access seed as separately tracked operational gates.
- First live validation uses a truly anonymised workbook with confirmed grade/source mappings and official school-code crosswalk. The current 63-sheet pseudonymised workbook is not import-ready and exceeds current parser sheet limits.

## Open questions to resolve from source evidence (not by guessing)

1. Which tabs are authoritative school submissions and which are consolidated/master/report copies?
2. What grade and assessment does each candidate-bearing sheet represent?
3. Which registered school official code corresponds to each source school?
4. Which stable learner/candidate identifier is available and reliable across worksheets?
5. When identical rows recur, which source tab is authoritative? When marks conflict, who is authorized to decide?
6. Does the council need a single commit across all mapped schools (proposed) or separately confirmed per-school commits? The proposed default is one atomic parent commit to avoid partial council imports.

## Acceptance criteria

- Both existing school import and new council import workflows are available.
- Council upload cannot be performed without dedicated council permission and assessment scope.
- Every data-bearing worksheet has an explicit school/grade/column mapping before staging.
- Duplicate and conflicting source rows are visible and resolved explicitly; no silent deduplication.
- Every staged result is linked to its exact source cell and worksheet/row.
- Commit is all-or-nothing across child school batches and creates only DRAFT school submission revisions.
- Existing school release, council verification/acceptance, consolidation and publication approval remain mandatory.
- All changes are auditable, access-controlled and covered by CI.
