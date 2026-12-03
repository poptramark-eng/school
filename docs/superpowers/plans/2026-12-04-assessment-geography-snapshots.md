# Assessment-time geography snapshots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Preserve each participating school's five-level geography as an immutable assessment-time snapshot and include it in consolidated report hashes.

**Architecture:** Add one JSON snapshot to `AssessmentSchool`, capture it during the existing serializable assessment-opening transaction, and protect it with PostgreSQL triggers. A pure helper resolves effective assignments and validates the five-level parent chain. The existing consolidation source manifest and candidate result snapshots carry the same snapshot forward; no duplicate geography model or new dependency is introduced.

**Tech Stack:** Next.js App Router, TypeScript, Prisma 7, PostgreSQL 18.7, Node test runner, npm.

**Spec:** `docs/superpowers/specs/2026-12-04-assessment-geography-snapshots-design.md`

## Global Constraints

- Use npm and keep `package-lock.json` unchanged unless a dependency is genuinely required; no new dependencies are expected.
- Preserve council/school tenant isolation and existing server-side authorization.
- Use Region → County → Subcounty → Zone → Cluster in that order.
- Missing geography must not block assessment opening; do not infer missing levels.
- Snapshot effective time is the actual assessment-opening timestamp.
- Capture only ACCEPTED/ACTIVE participations.
- Do not backfill legacy assessments from current school geography.
- No Aiven migrations/seeds, Hyperdrive changes, Cloudflare deployment, or production data changes.

## Review Focus

- Missing or partially assigned school geography must be represented explicitly and must not prevent assessment opening.
- Assignments whose parent links disagree must be INVALID rather than silently combined.
- An assignment whose validTo equals the capture instant is not effective; validTo is exclusive.
- Concurrent assignment insert/update/delete must not cross the capture boundary.
- A legacy assessment with a null snapshot must remain null in reports, not be populated from current geography.

---

### Task 1: Pure geography snapshot resolver

**Files:**
- Create: `lib/geography/snapshot.ts`
- Create: `tests/geography-snapshot.test.ts`

**Interfaces:**
- Export `GEOGRAPHY_LEVELS` as the ordered five-level tuple.
- Export `GeographySnapshotStatus`, `GeographySnapshotNode`, `GeographySnapshotInput`, and `GeographySnapshotV1`.
- Export `buildSchoolGeographySnapshot(input: { effectiveAt: Date; capturedAt: Date; assignments: GeographySnapshotInput[] }): GeographySnapshotV1`.

- [x] Write tests for complete path, no assignments, missing levels, inconsistent parent links, duplicate levels and validity boundary selection (the resolver receives only effective rows; document boundary at query).
- [x] Run `npm test -- tests/geography-snapshot.test.ts`; confirm expected missing-export failures.
- [x] Implement resolver with deterministic levels, stable issue codes, no ancestry inference and serializable JSON values.
- [x] Re-run focused test and full `npm test`; both must pass.
- [x] Commit: `feat: add assessment geography snapshot resolver`.

### Task 2: Schema, migration and database immutability

**Files:**
- Modify: `prisma/schema.prisma` — add `AssessmentSchool.geographySnapshot Json? @map("geography_snapshot")`.
- Modify: `prisma/migrations/0001_initial/migration.sql` — keep the committed baseline aligned with the Prisma schema (required by CI).
- Create: `prisma/migrations/0004_assessment_geography_snapshots/migration.sql` — add JSON validation and lifecycle/concurrency triggers.
- Modify: `prisma/tests/physical_constraints.integration.sql`.

**Interfaces:**
- Prisma field is nullable JSON; no new table.
- Initial baseline creates the nullable JSON column; migration 0004 adds JSON validation, replaces the school-geography lock trigger to cover INSERT/UPDATE/DELETE and node reassignment, adds a one-time snapshot guard, blocks post-open participation insert/delete, and blocks CONFIGURED → OPEN when an accepted/active participation has no snapshot.

- [x] Add SQL integration assertions for first snapshot write while CONFIGURED, rejected second write/nulling, rejected write after OPEN, rejected participation insert/delete after OPEN, and rejected assessment opening with an accepted participation missing its snapshot.
- [x] Run PostgreSQL 18.7 migration/integrity suite, clean replay and backup/restore checks against the completed migration.
- [x] Add migration SQL using existing enum/table names and exact trigger semantics from the spec.
- [x] Run the CI Prisma baseline/schema validation and full PostgreSQL 18.7 migration/integrity/replay/backup-restore checks.
- [x] Commit: `feat: enforce immutable assessment geography snapshots`.

### Task 3: Capture geography during assessment opening

**Files:**
- Modify: `app/actions/assessment-lifecycle.ts`.
- Modify: `tests/assessment-lifecycle.test.ts` if shared lifecycle helper behavior is added; otherwise retain pure snapshot tests.

**Interfaces:**
- Add a helper in the action to acquire advisory locks for every participating school and each geography level, in deterministic school ID / level order.
- Query effective `SchoolGeography` rows where `validFrom <= effectiveAt` and (`validTo IS NULL OR validTo > effectiveAt`).
- Persist one non-null snapshot per accepted/active participation before updating Assessment status to OPEN.
- Include snapshot quality counts in the existing `ASSESSMENT_OPENED` audit event.

- [x] Extend the assessment-open query to include participation IDs and school IDs.
- [x] Add resolver coverage for UNASSIGNED and partial geography; use PostgreSQL integration tests to prove an UNASSIGNED snapshot satisfies the opening guard, while the action filters accepted/active participations.
- [x] Run test to verify failure.
- [x] Implement lock → query → resolve → persist → status transition within the same serializable transaction.
- [x] Run focused and full tests; verify transaction rolls back on any failed snapshot write.
- [x] Commit: `feat: capture geography when council opens assessment`.

### Task 4: Carry snapshots into consolidation source evidence

**Files:**
- Modify: `app/actions/council-consolidation.ts`.
- Modify: `lib/assessments/consolidation.ts`.
- Modify: `tests/consolidation.test.ts`.

**Interfaces:**
- Add optional `geographySnapshot: Record<string, unknown> | null` to `ConsolidationCandidateInput`.
- Include `geographySnapshot` in each candidate's `resultSnapshot`.
- Add all accepted/active participation geography snapshots to the source manifest, including schools without an accepted revision.
- Keep existing calculation and aggregate behavior unchanged.

- [x] Add a test that geography snapshot is preserved in the candidate result snapshot.
- [x] Run test and confirm it fails because geography is currently omitted.
- [x] Implement propagation from `AssessmentSchool.geographySnapshot` through consolidation.
- [x] Run focused and full tests; ensure calculations/ranks/aggregates remain unchanged.
- [x] Commit: `feat: bind assessment geography into consolidation snapshots`.

### Task 5: Documentation and full verification

**Files:**
- Modify: `docs/superpowers/specs/2026-12-04-assessment-geography-snapshots-design.md` — add implementation status and evidence.
- Modify: this plan — check completed tasks and record actual verification.
- Update: existing Softflix Notion project page (no duplicate).

- [x] Run CI verification: `npm ci`, Prisma Client generation/schema baseline validation, lint, typecheck, unit tests, production build, PostgreSQL 18.7 migration/integrity, clean replay and backup/restore.
- [x] Review migration replay, PostgreSQL 18.7 physical constraints, and backup/restore CI output.
- [x] Review the full diff for privacy, tenant boundaries, and accidental geography inference.
- [x] Create a PR against `main`; merge only after all required CI checks pass.
- [x] Update the existing Notion project page with the approved capture policy, implementation details, delivery links, CI evidence and operational boundaries.
- [x] Do not run Aiven migrations/seeds or deploy Cloudflare Worker.

**Delivery:** [PR #6](https://github.com/poptramark-eng/school/pull/6) merged as [055337ee0721be7edd71fbc29f93f62c7b73fe3b](https://github.com/poptramark-eng/school/commit/055337ee0721be7edd71fbc29f93f62c7b73fe3b). No Aiven migration, seed, Cloudflare deployment or production data change was performed.
