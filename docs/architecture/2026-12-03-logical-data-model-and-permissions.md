# Softflix Assessment Platform — Logical Relational Model & Permission Matrix

**Date:** 2026-12-03  
**Status:** Proposed logical design; reviewable before physical Prisma implementation  
**Depends on:** [Phase 2 Requirements](../requirements/2026-12-03-phase-2-requirements-and-provisional-rules.md), [Conceptual Domain Model](./2026-12-03-conceptual-domain-model.md)

## 1. Logical modelling rules

- Use PostgreSQL relational tables with explicit foreign keys and unique constraints.
- Use UUID primary keys for application entities. Use stable natural/business identifiers only as additional unique constraints where appropriate.
- Store Supabase Auth UUID as `app_user.auth_user_id`; do not duplicate credentials or create cross-database foreign keys.
- Store timestamps as timezone-aware timestamps in UTC. Store assessment-local dates/deadlines with an explicit council timezone (default Africa/Nairobi where appropriate).
- Store money only if a later approved scope requires it; finance is currently deferred.
- Use controlled status columns with database checks or lookup references. Do not use unconstrained free-text status values.
- Keep source data, staged values, committed results and report snapshots in separate tables.
- Use relational columns for stable domain fields. Do not hide core relationships in JSON.
- Use JSON only for bounded, versioned metadata that is not used as the source of integrity constraints.
- No physical schema or migration is included in this document.

## 2. Logical table catalogue

### 2.1 Identity and access

| Table | Key fields | Important constraints |
|---|---|---|
| `app_user` | id, auth_user_id, display_name, email_snapshot, status | unique auth_user_id; email is display/contact data, not auth credential |
| `role` | id, code, name, description | unique code |
| `permission` | id, code, description | unique code |
| `role_permission` | role_id, permission_id | composite primary key |
| `membership` | id, app_user_id, scope_type, council_id?, school_id?, status, starts_at, ends_at | scope check: PLATFORM has neither council nor school; COUNCIL has council only; SCHOOL has school only |
| `membership_role` | membership_id, role_id | composite primary key |
| `membership_assessment_scope` | membership_id, assessment_id | composite unique; used for explicitly restricted assessment grants |
| `membership_geography_scope` | membership_id, geography_node_id | composite unique; used for jurisdiction-limited staff |
| `capability_override` | id, membership_id, permission_id, resource_scope, effect, reason | explicit allow/deny override; deny takes precedence; audited |

Application authorization resolves the principal, active membership, council/school scope, assessment/geography restriction and permission. The API must not accept a caller-supplied council ID as proof of access.

### 2.2 Organisation and geography

| Table | Key fields | Important constraints |
|---|---|---|
| `council` | id, name, slug, status, timezone | unique slug |
| `school` | id, official_code?, name, school_type, special_school, status | unique official_code when supplied; do not assume names are unique |
| `council_school` | id, council_id, school_id, status, starts_at, ends_at | unique (council_id, school_id) |
| `geography_node` | id, level, code, name, parent_id, source_version | unique (level, code, source_version); parent level must be valid |
| `school_geography` | id, school_id, geography_node_id, starts_at, ends_at, source | one active assignment per geography level/school; enforce valid hierarchy |
| `school_stream` | id, school_id, code, name, status | unique (school_id, code) |

Geography is a controlled hierarchy. A school cannot self-assign arbitrary zones/clusters. Council or platform administration maintains the reference hierarchy. Historical assessment participation snapshots the geography IDs and labels used at the time.

### 2.3 Assessment configuration and lifecycle

| Table | Key fields | Important constraints |
|---|---|---|
| `assessment` | id, council_id, title, slug, period_label, starts_at, closes_at, status, created_by | unique (council_id, slug); council ownership immutable after creation |
| `assessment_grade` | id, assessment_id, grade_code, grade_label, status | unique (assessment_id, grade_code) |
| `assessment_school` | id, assessment_id, council_school_id, status, invited_at, accepted_at, required_submission | unique (assessment_id, council_school_id) |
| `assessment_school_grade` | assessment_school_id, assessment_grade_id | composite primary key; grade must belong to same assessment |
| `assessment_learning_area` | id, assessment_grade_id, code, name, display_order, max_mark, required, status | unique (assessment_grade_id, code); max_mark > 0 |
| `rubric_version` | id, assessment_grade_id, version, status, effective_from, effective_to | unique (assessment_grade_id, version) |
| `rubric_band` | id, rubric_version_id, code, label, lower_bound, upper_bound, display_order | non-overlapping boundaries; unique code/order within version |
| `calculation_version` | id, assessment_grade_id, version, total_rule, average_rule, completeness_rule, rounding_rule, status | unique (assessment_grade_id, version) |
| `ranking_definition` | id, assessment_id, scope, grouping_rule, eligibility_rule, tie_method, version, status | version unique per assessment and scope |
| `report_definition` | id, assessment_id, report_type, version, population_rule, dimensions, output_template_version, status | unique (assessment_id, report_type, version) |

Use relational child rows for assessment grade and learning-area definitions. If formula expressions or complex filters need serialization, store a validated, versioned definition payload alongside a human-readable rule; do not execute arbitrary user-supplied code.

### 2.4 Learner and assessment candidate

| Table | Key fields | Important constraints |
|---|---|---|
| `learner` | id, learner_identifier, display_name, gender_code?, date_of_birth? | unique learner_identifier; collect only required personal attributes |
| `school_enrolment` | id, learner_id, school_id, starts_on, ends_on, status | prevent overlapping active enrolments unless an explicit exception is recorded |
| `assessment_candidate` | id, assessment_school_id, assessment_grade_id, learner_id, school_stream_id?, candidate_number?, learner_name_snapshot, school_name_snapshot, geography snapshots, status | unique (assessment_school_id, assessment_grade_id, learner_id); unique candidate_number within configured assessment scope when supplied |
| `candidate_identity_review` | id, assessment_candidate_id, issue_code, proposed_match_id?, decision, reason, decided_by, decided_at | no automatic merge; every decision attributed |

Assessment candidate records snapshot the candidate's school, grade, stream and reporting geography at the assessment cut-off. A transfer or later school-name/geography change must not rewrite a published historical report.

### 2.5 Source files, import and staging

| Table | Key fields | Important constraints |
|---|---|---|
| `source_file` | id, storage_key, original_name, mime_type, byte_size, sha256, uploaded_by, uploaded_at, privacy_class | unique sha256 within declared scope where appropriate; private storage only |
| `import_profile` | id, council_id?, name, format, status | council-specific or platform-managed |
| `import_profile_version` | id, import_profile_id, version, mapping_definition, parser_version, status | unique (import_profile_id, version); immutable after use |
| `import_batch` | id, source_file_id, import_profile_version_id, assessment_id, assessment_school_id?, idempotency_key, status, initiated_by, completed_at | unique idempotency key within scope |
| `import_sheet` | id, import_batch_id, sheet_name, sheet_index, visibility, dimensions | unique (import_batch_id, sheet_index) |
| `import_row` | id, import_sheet_id, row_number, row_kind, identity fields, parsed_context | unique (import_sheet_id, row_number) |
| `import_cell_value` | id, import_row_id, cell_reference, raw_type, raw_text, formula_text?, cached_value_text?, mapped_field? | unique (import_row_id, cell_reference) |
| `staged_candidate` | id, import_batch_id, import_row_id, matched_learner_id?, resolved_school_id?, grade_code, identity_status | unique import row per batch |
| `staged_result` | id, staged_candidate_id, assessment_learning_area_id, mark_state, numeric_mark?, source_cell_id | unique (staged_candidate_id, assessment_learning_area_id); numeric_mark required iff RECORDED |
| `validation_issue` | id, import_batch_id, import_row_id?, import_cell_value_id?, code, severity, message, status, resolution, resolved_by, resolved_at | issue code controlled; resolution is audited |
| `import_commit` | id, import_batch_id, submission_revision_id, committed_by, committed_at | one successful commit per batch; commit atomic |

For XLSX, retain the original file and relevant source cell representation (raw type/text, formula and cached result where available). Avoid retaining every irrelevant style/formatting property. PDF ingestion remains excluded.

### 2.6 Submission, results and verification

| Table | Key fields | Important constraints |
|---|---|---|
| `assessment_submission` | id, assessment_school_id, status, current_revision_id | one submission per assessment-school participation |
| `submission_revision` | id, assessment_submission_id, revision_number, status, created_by, created_at, submitted_at, revision_reason | unique (assessment_submission_id, revision_number); immutable once submitted |
| `candidate_result` | id, submission_revision_id, assessment_candidate_id, completeness_state | unique (submission_revision_id, assessment_candidate_id) |
| `learning_area_result` | id, candidate_result_id, assessment_learning_area_id, mark_state, numeric_mark, source_cell_value_id, corrected_from_id | unique (candidate_result_id, assessment_learning_area_id); numeric mark iff RECORDED and within max |
| `correction_request` | id, assessment_submission_id, target_revision_id, requested_by, reason, due_at, status, resolved_at | references exact revision |
| `verification_review` | id, submission_revision_id, reviewer_id, decision, reason, reviewed_at | multiple reviews allowed; latest valid decision is explicit |
| `publication_approval` | id, assessment_id, source_manifest_hash, approved_by, decision, reason, approved_at | approval references exact snapshot inputs |

The `current_revision_id` pointer is a convenience only; immutable revision rows remain the historical record. A result correction creates a new submission revision, not an update to a previously submitted revision.

### 2.7 Reports and publication

| Table | Key fields | Important constraints |
|---|---|---|
| `report_run` | id, assessment_id, report_definition_id, source_manifest, status, requested_by, started_at, completed_at | immutable input manifest after run starts |
| `published_snapshot` | id, report_run_id, snapshot_hash, population_count, created_at | one immutable snapshot per completed report run |
| `snapshot_candidate_result` | id, published_snapshot_id, assessment_candidate_id, marks_snapshot, total_snapshot?, completeness_state, rank_values | unique (published_snapshot_id, assessment_candidate_id) |
| `snapshot_aggregate` | id, published_snapshot_id, grouping_key, measure_code, numerator?, denominator?, value | store denominator with every aggregate |
| `report_narrative_revision` | id, report_run_id, version, narrative_content, edited_by, edited_at | narrative edits do not mutate snapshot data |
| `report_artifact` | id, report_run_id, format, storage_key, sha256, generated_at | private export storage |
| `publication` | id, published_snapshot_id, status, published_by, published_at, supersedes_publication_id | immutable release record; later release supersedes but does not delete |

A snapshot stores or can deterministically reconstruct all candidate-level values, aggregates, ranks and source revision references used in the report. The implementation must choose one strategy and prove reproducibility before production release.

### 2.8 Audit

| Table | Key fields | Important constraints |
|---|---|---|
| `audit_event` | id, actor_user_id, scope_type, scope_id, action, resource_type, resource_id, occurred_at, correlation_id, reason, before_ref, after_ref | append-only; restricted access; no secrets or unnecessary mark payloads |

Audit event writes must be part of the same transaction as sensitive state changes where feasible, or use a durable outbox pattern if cross-boundary delivery is needed. Do not add Kafka for this purpose.

## 3. Core database constraints and indexes

### Referential and uniqueness constraints

- Assessment council ownership is mandatory and immutable.
- `assessment_school` must reference a `council_school` affiliated with the same council that owns the assessment.
- `assessment_school_grade` must reference a grade configured on that assessment.
- `assessment_candidate` must reference a school participation and grade configured for the same assessment.
- `assessment_learning_area` referenced by a result must belong to the same grade configuration as the candidate.
- One candidate has at most one result per learning area per submission revision.
- `RECORDED` requires numeric mark; all other mark states require NULL numeric mark.
- Numeric marks must be >= 0 and <= configured maximum.
- Published snapshots, source files, submitted revisions and completed report manifests are immutable.
- Council/school foreign-key consistency must be enforced with composite constraints or equivalent transaction-safe validation, not only application checks.

### Performance indexes

- Membership by user, scope and status.
- Assessment by council, status and dates.
- Assessment-school by assessment and school.
- Candidate by assessment, school, grade and learner identifier.
- Result by revision, candidate and learning area.
- Import batch by assessment, school, status and created time.
- Validation issue by batch, severity and status.
- Report run/publication by assessment and publication date.
- Audit event by scope/resource and occurred time.

Add indexes only for measured query paths; validate with realistic data and EXPLAIN plans.

## 4. Permission matrix

Legend: **Full** = can perform within the granted scope; **Assigned** = only explicit assessment/school/geographic assignment; **Review** = can inspect and decide but not edit source marks; **Read** = view/export within scope; **—** = denied by default.

| Capability | Platform Admin | Council Admin | Coordinator | Data Entry Officer | Verification Officer | School Admin | Report Viewer |
|---|---|---|---|---|---|---|---|
| Manage platform settings/users | Full | — | — | — | — | — | — |
| Manage council profile/memberships | Oversight | Full | — | — | — | — | — |
| Manage schools/council affiliation | Oversight | Full | Assigned | — | — | Own school request | — |
| Configure assessment/grades/areas | — | Full | Full | — | Review | — | — |
| Invite/assign participating schools | — | Full | Full | — | Review | Accept/decline own school | — |
| Upload/import workbook | — | Full | Full | Assigned | — | Own school if enabled | — |
| Correct staged values | — | Full | Full | Assigned | Review/return | Own school if enabled | — |
| Commit/submit results | — | Full | Full | Assigned if granted | — | Own school if enabled | — |
| Verify/review submissions | — | Full | Review | — | Full | View own status | — |
| Approve publication | — | Full | Assigned if explicitly granted | — | Review/recommend | — | — |
| Publish reports | — | Full | Assigned if explicitly granted | — | — | — | — |
| View/export reports | Oversight | Full | Assigned | Assigned operational scope | Assigned | Own school scope | Granted report scope |
| View audit history | Platform scope | Council scope | Assigned | Own actions/assigned batch | Assigned | Own school scope | — |
| Manage learner identity resolution | — | Full | Full | Propose only | Review | Own school propose | — |

### Separation-of-duties defaults

- A user who entered or corrected a submission should not be its sole verifier.
- A verification decision and publication approval are distinct capabilities.
- Council administrator may explicitly grant combined duties for a small operation, but the system records the grant and all actions. A future policy may enforce mandatory separation.
- Platform administrator does not automatically receive access to learner marks; platform support access must be explicit, justified and audited.

## 5. Critical transaction boundaries

1. **Import commit:** validate the batch, create a new submission revision, write all candidate/result rows, link the commit and update the submission pointer in one database transaction. Any failure rolls back all writes.
2. **Submission:** freeze the revision and record submitter/time in one transaction.
3. **Verification:** record review against an exact immutable revision. If the revision changes, the old review does not automatically approve the new revision.
4. **Publication:** freeze the exact source revision manifest, report definition and calculation versions; generate snapshot and publication approval atomically or via a recoverable publication state machine.
5. **Correction after publication:** create a new revision and new report run/publication; never mutate prior published data.

## 6. Open logical-design decisions

These are design refinements, not blockers to the selected domain direction:

- Finalise composite foreign keys for cross-council/school consistency.
- Decide whether to use native PostgreSQL enums or constrained text codes for evolving status/state values.
- Select snapshot materialisation strategy based on report size and reproducibility tests.
- Define source-cell storage policy and retention period.
- Confirm candidate identity matching precedence (system learner identifier, assessment number, then manually reviewed identity attributes).
- Define whether all councils share one canonical geography catalogue with council-specific effective versions.
- Finalise separation-of-duties enforcement and delegated authority rules.
- Validate whether report exports require PDF, Excel and later Word; first release remains PDF/Excel.

## 7. Review gate before Prisma schema

The physical Prisma schema may be prepared only after:
- All entity relationships and cross-scope ownership constraints are checked.
- Role/capability rules are reviewed against every user journey.
- Mark-state and result-revision invariants are expressed as database constraints and tested.
- Import idempotency and atomic commit are demonstrated in integration tests.
- Publication snapshot reproducibility is specified.
- Migration rollback, backup and restore procedures are ready.
- No schema decision depends on unresolved legacy spreadsheet formula behaviour.

**Next:** review this logical design, resolve the open modelling choices using the simplest safe defaults, then create the initial Prisma schema and migration as a separate, testable implementation step.
