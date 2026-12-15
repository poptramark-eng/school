# Modular monolith — current module map and migration guide

**Date:** 2026-12-15  
**Status:** Accepted target structure; current code locations below are an inventory, not proof that boundaries are already enforced.  
**Related decision:** [ADR-001 — Adopt a modular monolith](./2026-12-15-adr-001-modular-monolith.md)

## Architecture at a glance

```mermaid
flowchart TB
  UI[Pages / UI] --> T[Transport adapters: Server Actions / Route Handlers]
  T --> APP[Application use cases]
  subgraph Modules[Domain modules in one process]
    IAM[Identity & Access]
    ORG[Organisations & Geography]
    LR[Learner Registry]
    CBE[CBE Curriculum]
    RG[Competency & Rubric Governance]
    AM[Assessment Management]
    AO[Assessment Operations]
    IN[Intake & Imports]
    RP[Reporting & Publication]
  end
  APP --> IAM
  APP --> ORG
  APP --> LR
  APP --> CBE
  APP --> RG
  APP --> AM
  APP --> AO
  APP --> IN
  APP --> RP
  IAM --> DB[(Shared PostgreSQL)]
  ORG --> DB
  LR --> DB
  CBE --> DB
  RG --> DB
  AM --> DB
  AO --> DB
  IN --> DB
  RP --> DB
  X[Shared kernel: transaction, clock, IDs, errors, logging] -.-> Modules
```

All modules run in the same application process and deploy together. The diagram is a logical target, not a claim that these boundaries are fully implemented today.

## Target code layout

The repository currently uses `app/` for UI/transport and `lib/` for domain services. Do not relocate everything at once. The target layout is:

```text
app/
  (workspaces)/...                 # UI and route composition
  actions/                          # temporary transport adapters; migrate by capability
  api/                              # HTTP transport adapters
src/                                # optional future root only if adopted consistently
lib/
  modules/
    identity-access/
      contracts/                    # public application interfaces
      application/                  # use cases and orchestration
      domain/                       # invariants, policies, value objects
      infrastructure/               # Prisma repositories and external adapters
      index.ts                      # public module API only
    organisations-geography/
    learner-registry/
    cbe-curriculum/
    competency-rubrics/
    assessment-management/
    assessment-operations/
    intake-imports/
    reporting-publication/
  shared/
    application/                    # transaction boundary, clock, IDs
    domain/                         # Result and base errors only where truly generic
    infrastructure/                 # Prisma client, logger, correlation
prisma/
  schema.prisma                     # physical schema remains shared initially
```

The exact folder names can be adjusted to the existing code style during extraction. Do not introduce an extra `src/` root merely for convention; `lib/modules` is the preferred low-churn destination for this repository.

## Current implementation inventory

| Target module | Existing code to migrate behind module contracts | Ownership notes |
|---|---|---|
| Identity & Access | `lib/auth/`, `lib/authz/`, `app/actions/auth.ts`, invitation and platform-user actions | Owns principal resolution, membership/role/capability rules and invitation lifecycle. Supabase remains identity provider, not the application profile store. |
| Organisations & Geography | `lib/modules/organisations-geography/domain/` (extracted); `lib/geography/import-state.ts` and `app/actions/geography.ts` remain outer adapters; organisation/platform actions and school registration/stream workflows remain to be extracted | Owns councils, schools, affiliations, streams and official geography. The first extracted slice owns the controlled Kenya reference, geography assignment planning, immutable geography snapshots and pure CSV validation. Keep learner enrolment in Learner Registry. |
| Learner Registry | `lib/modules/learner-registry/domain/` (identity validation/matching, register pagination and pure enrolment decision extracted); `lib/schools/learner-enrolment-service.ts` and `learner-workspace.ts` remain application/persistence adapters consuming the public API | Owns stable learner identity and school enrolment history. Keep assessment candidate selection and submissions in Assessment Operations. The Serializable enrolment transaction, advisory lock, audit writes and transfer lifecycle still need deliberate extraction. |
| CBE Curriculum | curriculum catalogue and reference data to be introduced; existing grade/learning-area references are currently embedded in assessment configuration | Owns authoritative versioned grade/learning-area catalogue, source provenance and effective dates. Do not infer school offerings from national catalogue presence. |
| Competency & Rubric Governance | `lib/assessments/rubrics.ts`, `app/actions/assessment-rubrics.ts`, curriculum rubric schema/migration and source inventory | Owns rubric provenance, versioning, verification and council overrides. It consumes curriculum contracts; it must not become the curriculum catalogue itself. |
| Assessment Management | `lib/modules/assessment-management/domain/` (council-local windows, learning-area scoring, school-grade scope, configuration completeness and safe reopen blocker policies extracted); `app/actions/assessment-configuration.ts` and assessment configuration/lifecycle pages remain application/persistence adapters | Owns council assessment setup, grade/learning-area configuration, dates, participation scope and lifecycle invariants. Reopening a configured assessment is an audited, pre-submission recovery transition; accepted schools must re-accept. |
| Assessment Operations | `lib/modules/assessment-operations/domain/` (result validation/completeness and candidate-selection batch/eligibility policies extracted); `lib/schools/assessment-workspace.ts`, `app/actions/school-learners.ts`, `lib/schools/results-*.ts` and submission workflows remain application/persistence adapters | Owns candidate selection, result entry, submission revisions, verification and acceptance. The Serializable candidate-selection transaction and audit writes remain in the application action. |
| Intake & Imports | `lib/modules/intake-imports/domain/` (XLSX parsing, mark decoding, mapping suggestions, identity matching, teacher scope and duplicate/cross-school reconciliation extracted); legacy `lib/imports/*.ts` adapters and staging/commit workflows remain | Owns source-file lineage, parsing, staging, validation, reconciliation and atomic import commit. |
| Reporting & Publication | report, analytics, consolidation, snapshot and publication services/actions under `lib/assessments/` and `app/actions/` | Owns calculation/ranking definitions, report runs, immutable snapshots, approvals and export artifacts. |
| Audit & Operations | audit persistence and correlation utilities; audit model currently shared in Prisma schema | Cross-cutting append-only record. Business modules emit audit facts through a shared application contract; they retain ownership of the state transition. |

This inventory is a starting point. Each move must inspect imports, callers, transactions and tests before changing ownership.

## Dependency rules

1. UI and transport adapters call module public application contracts; they do not import module infrastructure or Prisma repositories.
2. A module imports another module's `contracts` or public `index.ts` only. It never imports another module's `domain/*`, `application/*` or `infrastructure/*`.
3. Domain code has no dependency on Next.js, React, Supabase SDKs, Cloudflare bindings, HTTP Request/Response or UI components.
4. Infrastructure implements interfaces defined inward (ports/adapters); it does not decide business policy.
5. Prisma access is confined to module infrastructure over time. Until extraction is complete, legacy `lib/db/prisma.ts` access is explicitly transitional.
6. Cross-module state changes are orchestrated in an application use case and share a transaction only where a business invariant requires atomicity.
7. No module writes another module's owned tables, even though all tables remain in the same PostgreSQL database.
8. No circular module dependencies. Shared code is extracted only when semantics are genuinely domain-neutral.
9. Domain events are in-process typed facts, emitted after commit; no external broker is required.
10. Access control is enforced at use-case boundaries, with resource scope resolved server-side.

## Initial ownership map for persistence

| Data family | Owning module |
|---|---|
| AppUser, Role, Permission, Membership, invitations, capability overrides | Identity & Access |
| Council, School, CouncilSchool, SchoolStream, GeographyNode, SchoolGeography | Organisations & Geography |
| Learner, SchoolEnrolment, candidate identity review | Learner Registry |
| Curriculum catalogue, curriculum source and version records (future) | CBE Curriculum |
| Curriculum rubric versions and assessment rubric overrides | Competency & Rubric Governance |
| Assessment, AssessmentGrade, AssessmentSchool, AssessmentLearningArea, assessment configuration | Assessment Management |
| AssessmentCandidate, AssessmentSubmission, SubmissionRevision, LearningAreaResult, verification/review | Assessment Operations |
| SourceFile, ImportBatch, ImportSheet, ImportRow, ImportCellValue, StagedCandidate, StagedResult, ValidationIssue, ImportCommit | Intake & Imports |
| Report definitions, ReportRun, PublishedSnapshot, report artifacts, publication approvals | Reporting & Publication |
| AuditEvent | Audit & Operations (append-only shared capability) |

This is an ownership convention, not a request to split tables or alter foreign keys now. Cross-domain relationships remain explicit and relational.

## Implementation progress — 2026-12-15

### Extracted module slices

- **Learner Registry:** `lib/modules/learner-registry/domain/identity.ts` owns learner identifier normalisation, learner input validation and display-name identity matching; `domain/pagination.ts` owns learner-register pagination; `domain/enrolment.ts` owns the pure decision for create/already-enrolled/conflict. The public API is `index.ts`. The existing enrolment service and learner workspace query consume the public API but still own database transaction/query orchestration, advisory locking and audit writes.



- **Identity & Access:** `lib/modules/identity-access/domain/access.ts` and public `index.ts`. Existing `lib/authz/access.ts` remains a deprecated compatibility adapter; current authorization server/repository/platform adapters consume the public module API.
- **Organisations & Geography:** `lib/modules/organisations-geography/domain/` and public `index.ts`. Extracted the effective-dated assignment planner, versioned geography snapshot builder, pure CSV parser/preview and existing controlled Kenya reference data. The old `lib/geography/*.ts` paths are compatibility adapters.
- **Transport/orchestration remains outside the modules:** `app/actions/geography.ts` calls the public module contract but retains authentication, authorization, Prisma transactions, school resolution, advisory locks and audit/commit orchestration. `lib/geography/import-state.ts` remains UI/server-action state, not domain logic.

These are initial boundary extractions, not complete domain modules. Council/school persistence and learner lifecycle remain in legacy application services until their contracts and transaction ownership are extracted deliberately.

## Extraction sequence

1. Establish module contract conventions and map current imports.
2. Extract Identity & Access public contracts first because every protected use case depends on a stable authorization interface. Keep policy implementation centralized and fail closed.
3. Extract Organisations & Geography and Learner Registry contracts; preserve transfer/enrolment and geographic history.
4. Separate CBE Curriculum catalogue from Competency & Rubric Governance; do not load unverified descriptors or assume rights to reproduce source content.
5. Extract Assessment Management and Assessment Operations with transaction boundaries intact.
6. Extract Intake & Imports; preserve row/cell provenance, idempotency, atomic commit and no-overwrite guarantees.
7. Extract Reporting & Publication; preserve immutable snapshot lineage and publication authorization.
8. Add automated dependency/cycle enforcement after public contracts exist; enforce module-level tests as each module moves.

## Explicit non-goals

- No microservices, separate database per module, Kafka, queue, event-sourcing framework, CQRS framework or DI container.
- No new auth provider, replacement of Supabase Auth or change to tenant/role semantics.
- No table rename, schema split, migration, data backfill or production data operation in the foundation step.
- No merge to `main` or deployment from this architecture branch.


## Implementation progress — Assessment Operations extraction

- Added `lib/modules/assessment-operations/domain/result-validation.ts` for pure manual-result parsing and candidate completeness policy, preserving the existing validation rules.
- Added `lib/modules/assessment-operations/index.ts` as the module public API.
- Updated single-result and batch-result server actions to import through the public API.
- Kept `lib/schools/validation.ts` as a compatibility adapter for existing Learner Registry and Assessment Operations imports.
- Added focused policy tests and architecture checks for the public API, adapter, application imports and framework/persistence independence.
- Candidate selection, submission revisions, mark persistence, transaction boundaries and audit writes remain in their current application services; this extraction does not move or alter them.

## Implementation progress — Assessment Management extraction

- Added `lib/modules/assessment-management/domain/configuration.ts` for council-local assessment windows, learning-area normalisation/scoring, school-grade selection and configuration completeness.
- Added `domain/lifecycle.ts` for assessment opening and closing blocker policies.
- Added `domain/validation.ts` for the supported Grade 1–9 options, assessment creation input and deterministic slug generation.
- Added the module public API and kept the old `lib/assessments/{configuration,lifecycle,validation}.ts` paths as compatibility adapters.
- Updated assessment creation, configuration and lifecycle server actions to consume the public module API.
- Added focused policy tests and boundary checks. Authorization, Prisma queries, transactions, geography snapshot locking, audit writes and state transitions remain in the outer application actions.
- No schema, migration, production data or deployment changes.

## Implementation progress — Competency & Rubric Governance extraction

- Added `lib/modules/competency-rubrics/domain/rubrics.ts` and a public module API for rubric provenance, criterion scoping, descriptor validation, numeric-band validation, resolution and council override policy.
- Updated the rubric server action and existing rubric policy tests to consume the module public API.
- Kept `lib/assessments/rubrics.ts` as a compatibility adapter.
- Added architecture checks for the public boundary, framework/persistence independence and the KICD source-rights guardrail.
- This extraction does not ingest, copy, paraphrase, OCR, cache or redistribute KICD descriptor text. Existing catalogue schema and provenance remain unchanged.
- No schema, migration, production data or deployment changes.


## Implementation progress — Reporting & Publication domain extraction

- Added `lib/modules/reporting-publication/domain/` for assessment analytics, deterministic consolidation snapshots, learning-area rankings, report narrative validation, candidate report pagination/averages, canonical snapshot hashing, and school-grade analytics.
- Added a single public module API at `lib/modules/reporting-publication/index.ts`.
- Updated report/consolidation/publication server adapters to import policies through the public API. They retain authentication, tenant authorization, Prisma queries, transaction boundaries, snapshot persistence, review/publication transitions and audit writes.
- Kept the legacy `lib/assessments/*` and `lib/schools/results-analytics.ts` paths as compatibility adapters.
- Kept binary workbook/Word/PDF generation in its existing export adapter; this slice does not move export dependencies or change generated artifacts.
- Updated pure-policy tests to exercise the public API and added module-boundary fitness checks.
- No schema, migration, production data or deployment changes.


## Implementation progress — Intake & Imports extraction

- Added `lib/modules/intake-imports/domain/` for bounded XLSX parsing, mark decoding, worksheet mapping suggestions, learner identity matching, teacher learning-area scope and council source-row reconciliation policies.
- Added a public module API; identity matching consumes Learner Registry through its public API.
- Routed school/council import actions and workspace adapters through the public API.
- Retained legacy `lib/imports/*.ts` paths as compatibility adapters. Upload authorization, source-cell lineage writes, staging persistence, manual review, atomic commit transactions and audit writes remain in existing application services.
- Existing policy tests are being redirected to the public API; parser limits and reconciliation semantics are preserved.
- No schema, migration, production data or deployment changes.


## Implementation progress — Assessment Operations candidate selection extraction

- Added pure candidate-selection batch validation for scope identifiers, non-empty unique learner selections, UUID validity and the 500-learner limit.
- Added pure eligibility policies for assessment grade scope/status, current active school enrolment, active school-owned streams and duplicate candidate prevention.
- Routed the bulk learner-selection application action through the Assessment Operations public API. Prisma reads, tenant authorization, serializable transaction, candidate persistence and per-candidate audit writes remain in the application layer.
- Added unit and architecture-boundary tests for the new policy surface.
- No schema, migration, production data, identity, transaction or deployment changes.


## Implementation progress — Assessment configuration recovery

- Added a pure Assessment Management policy that permits reopening only a CONFIGURED assessment with no school submission and no pending import.
- Added an audited Serializable application transition from CONFIGURED back to DRAFT. ACCEPTED/ACTIVE school participations return to INVITED, `acceptedAt` is cleared, and `invitedAt` is refreshed. DECLINED/WITHDRAWN states are preserved.
- The recovery transition sends no email; the application records this explicitly in the audit event. Schools must accept the revised configuration again after the council reconfigures it.
- Added guarded council UI with explicit confirmation and blocker explanations.
- Added draft learning-area correction for name/code, maximum mark and completeness requirement. Corrections are blocked once a rubric version, result or staged result depends on the area; existing rubric snapshots remain immutable.
- Added policy, module-boundary and authenticated browser E2E coverage for reopen, acceptance reset, learning-area correction and reconfiguration.
- No schema, migration, production data, identity, submission or deployment changes.
- Remaining configuration gap: removal/replacement of already-persisted school-grade pairs is still not exposed. Keep that as a separate audited scope-editing slice rather than silently deleting participation history.
