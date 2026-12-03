# Zone and cluster reporting implementation plan

**Goal:** Add auditable zone- and cluster-level summaries from immutable assessment-time geography snapshots, with explicit unclassified populations.

**Base:** `6f0e5f439146d5a9a919c3dbe66eba56ec3f510c`  
**Spec:** `docs/superpowers/specs/2026-12-04-zone-cluster-reporting-design.md`

## Constraints

- Use only complete, schema-version-1 snapshots with a valid five-level parent chain.
- Never use current school geography or infer missing levels.
- Keep existing council-grade ranks and calculation rules unchanged.
- Keep unclassified candidates visible by status and grade.
- No new dependencies, schema changes, migrations, Aiven writes, seeds, deployment or production data changes.

## Tasks

- [x] Add defensive snapshot validation for report grouping.
- [x] Add zone-grade and cluster-grade aggregate rows using captured geography.
- [x] Add unclassified candidate aggregates for incomplete, unassigned, invalid and legacy-unavailable geography.
- [x] Add tests for grouping, denominators, malformed snapshots and no fallback to current geography.
- [x] Expose geography dimensions through the report query type.
- [x] Add table-first zone, cluster, school coverage and unclassified candidate sections to the council report workspace.
- [ ] Run PR CI: lint, typecheck, unit tests, production build, PostgreSQL 18.7 migration/integrity/replay/backup-restore.
- [ ] Review diff and CI evidence; merge only after all required checks pass.
- [ ] Update existing Softflix Notion project record with implementation and delivery evidence.
- [ ] Keep Aiven activation and Cloudflare deployment as separately approved operational gates.

## Delivery

Feature branch: `feat/zone-cluster-reporting`. CI and merge evidence pending.
