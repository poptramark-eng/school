# Administrative geography onboarding and CSV import — design

**Date:** 2026-12-04  
**Status:** Implemented, merged to main, and PR plus main-branch CI verified on 2026-12-04; not deployed or activated against Aiven  
**Project:** Softflix Assessment Platform  
**Repository:** `poptramark-eng/school`

## Objective

Provide a controlled way for platform administrators to load the shared Region → County → Subcounty → Zone → Cluster hierarchy and assign active registered schools to it with effective dates. Reuse the existing `GeographyNode` and `SchoolGeography` models; do not introduce a second geography schema.

## Scope and accepted rules

- The workflow is available only to active platform administrators with `platform.geography.manage`.
- Bulk import uses one UTF-8 CSV row per active registered school. The row includes the school official code, optional school name, one source version, effective start/end dates and code/name pairs for all five hierarchy levels.
- A single-school manual form accepts the same fields for one school and submits them through the same CSV parser, server validation, transaction and audit path. It can create/reuse the five hierarchy nodes as well as assign the school.
- `school_code` must resolve to exactly one active school using its normalized official code or exact registered official code. If `school_name` is supplied, it must match the registered school name.
- All five geography levels are explicit and required. Parent relationships are derived only from the row's adjacent levels and are checked against existing nodes.
- One file contains exactly one `source_version`. A geography node's level, code, name, source version and parent are treated as stable within that version. If an existing node conflicts, the import fails; use a new source version for a changed hierarchy.
- Effective dates are date-only ISO values. `valid_from` is inclusive; `valid_to` is optional and exclusive.
- If an imported assignment changes a school's current node, the prior overlapping assignment is end-dated exactly at the new `valid_from`. Same-node assignments that already cover the imported period are unchanged; same-node assignments with a shorter period may be extended. Backdated changes and multiple overlapping assignments are rejected.
- Every school row is validated and applied in one serializable transaction. Any invalid school, source node, hierarchy or date conflict rolls back the entire file.
- Each school change is recorded in the append-only audit log with before/after assignment references and the source version.
- CSV content is processed in memory and is not persisted as an uploaded source file. Files are limited to 1 MiB and 250 school rows per import.
- The workspace shows active-school coverage, valid five-level hierarchy counts, invalid parent chains, and a sample of current assignments.
- No change to assessment snapshot behaviour: previously captured assessment-time snapshots are immutable and are not backfilled or rewritten.

## CSV contract

Required columns:

`school_code, source_version, valid_from, region_code, region_name, county_code, county_name, subcounty_code, subcounty_name, zone_code, zone_name, cluster_code, cluster_name`

Optional columns:

- `school_name` — when present, it must match the registered school.
- `valid_to` — blank means open-ended; otherwise the end date is exclusive.

The repository template is `public/templates/school-geography-import.csv`.

## Security and operational boundaries

- Authorization is checked server-side both before and inside the import transaction.
- Only active registered schools can receive assignments; this workflow does not create schools or council affiliations.
- The workflow does not expose a general-purpose node editor or allow changing a node in place under the same source version.
- No new Prisma model, migration, database schema or dependency is required.
- The access permission is added to `prisma/seed-access.ts` for `PLATFORM_ADMIN`, but the access seed is not run against Aiven.
- No Aiven migration/seed, Hyperdrive or Cloudflare Worker configuration change, deployment or production data mutation occurs in this increment.

## Validation and remaining gaps

- Unit tests cover CSV structure, quoting, headers, duplicate schools, dates, source-version consistency and effective-dated assignment planning.
- CI database tests continue to cover existing PostgreSQL constraints and migration integrity.
- No real council geography file or representative anonymised school register has been supplied. Compatibility with the council's source data and the resulting live geography distribution therefore remain unverified.
- The workflow expects a normalized CSV. Converting a source workbook into this contract may require a one-time mapping step after reviewing an anonymised representative source file.
- Geography export and school creation/onboarding remain out of scope.

## Acceptance criteria

1. Only authorized platform administrators can open or submit geography imports.
2. The workspace provides a header-only CSV template, a client-side CSV preview and a manual one-school entry form.
3. The server repeats parsing, identity, node hierarchy and date validation before writes.
4. All five node levels are created/reused in parent-first order without mutating an existing source-version node.
5. School assignments are effective-dated, idempotent for already covered periods and safe for future changes.
6. Any conflict leaves no partial nodes, assignments or audit events.
7. Every changed school has an audit event with before/after references.
8. Coverage distinguishes complete, partial, invalid-parent and unassigned schools.
9. No historical assessment snapshot is changed.
10. No schema migration, Aiven mutation, access seed execution, deployment or production data change occurs.
11. Lint, typecheck, tests, production build and PostgreSQL 18.7 migration/integrity/replay/backup-restore CI pass.

## Delivery

- Pull request: [#8 — Add platform geography onboarding and CSV import](https://github.com/poptramark-eng/school/pull/8) — merged.
- Main merge commit: [5e9b7c222aa04740f0ce805376cc405dceaba4d0](https://github.com/poptramark-eng/school/commit/5e9b7c222aa04740f0ce805376cc405dceaba4d0).
- PR CI: [run 47222015857](https://github.com/poptramark-eng/school/actions/runs/47222015857) — passed lint, typecheck, unit tests, production build, PostgreSQL 18.7 migration/integrity, clean replay and backup/restore.
- Main-branch CI: [run 47222432982](https://github.com/poptramark-eng/school/actions/runs/47222432982) — passed the same checks.
- No Aiven migration or access seed, Hyperdrive/Cloudflare Worker configuration change, deployment or production data mutation was performed.

## Representative data validation status

The existing Library geography CSV `navakholo_council_geography.csv` contains two hierarchy paths (Region, County, Subcounty, Zone, Cluster), but has no school official codes, stable geography codes, source version or effective dates. It cannot be imported directly into the school-assignment contract without authoritative identifiers and dates.

The available Excel workbooks `CHEBUYUSI MUSLIM 6.xlsx` and `COMBINED RESULT 2026.xlsx` contain populated name-like fields and are not demonstrably anonymised. They were not used for real-data validation. A representative anonymised workbook plus an authoritative school-code/geography mapping and source version are still required.

## Operational boundaries

- The feature is merged and CI-verified but is not live until the separately approved access seed and Cloudflare deployment are completed.
- No production geography records have been imported.
- The import supports both bulk CSV and manual one-school entry; both paths use the same server-side validation and transaction.

