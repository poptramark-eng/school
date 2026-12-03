# Assessment-time geography snapshots — design

**Date:** 2026-12-04  
**Status:** Implemented, merged to main and PR plus main-branch CI verified on 2026-12-04; not deployed or activated against Aiven  
**Project:** Softflix Assessment Platform  
**Repository:** `poptramark-eng/school`  
**Base:** `ce9afc19d6f68b0c88d02251666345964c878e66`

## Intent

Capture the school geography that applies when a council opens an assessment, preserve it as immutable historical evidence, and carry it into the canonical consolidation snapshot. Future zone and cluster reports must use this captured geography, never the school's current geography.

## Existing model and reuse

- `GeographyNode` already represents the controlled hierarchy: Region → County → Subcounty → Zone → Cluster.
- `SchoolGeography` already stores effective-dated school assignments with `validFrom` / `validTo`; PostgreSQL prevents overlapping assignments for the same school and level and validates immediate parent levels.
- `AssessmentSchool` is the assessment-scoped school participation and is the correct place to store one canonical geography snapshot per school per assessment.
- `AssessmentCandidate.geographySnapshot` exists but is unused. Do not create a second candidate-level copy; the participation snapshot is canonical.
- The consolidation preview already hashes its source manifest and candidate result snapshots. Include each accepted participation's geography snapshot in the manifest and candidate geography in the result snapshot so the existing hash protects it.

## Capture point and population

- Capture geography inside the same serializable transaction that changes an assessment from `CONFIGURED` to `OPEN`.
- Use the actual opening timestamp as the effective time. The snapshot records both `effectiveAt` and `capturedAt` (the same transaction timestamp).
- Capture every `ACCEPTED` or `ACTIVE` participation, whether its submission is required or optional. Declined, withdrawn and still-invited schools are not participating and are not captured.
- Lock the effective-dated school-geography assignment keys for participating schools in deterministic school/level order before reading. Assignment writes/deletes use the same advisory lock keys, preventing a concurrent reassignment from crossing the snapshot boundary.
- Do not block assessment opening because geography is missing or incomplete. Record its quality status explicitly; the assessment workflow must remain available while geography data is being onboarded.

## Snapshot contract (schema version 1)

Each `AssessmentSchool.geographySnapshot` is JSON with:
- `schemaVersion: 1`
- `effectiveAt` and `capturedAt` ISO timestamps
- `status`: `COMPLETE`, `INCOMPLETE`, `UNASSIGNED`, or `INVALID`
- `missingLevels`: ordered list of missing hierarchy levels
- `issues`: stable machine-readable validation codes
- `levels`: a fixed object for `REGION`, `COUNTY`, `SUBCOUNTY`, `ZONE`, and `CLUSTER`; each value is null or contains assignment ID, node ID, level, code, name, source version, parent node ID and assignment validity interval.

A snapshot is `COMPLETE` only when exactly one effective assignment exists at each of the five levels and every child assignment points to the node ID assigned at the immediately preceding level. No ancestry is silently inferred from a partial assignment. Zero assignments is `UNASSIGNED`; one or more missing levels is `INCOMPLETE`; duplicate or inconsistent parent assignments are `INVALID`.

## Immutability and integrity

- Add nullable `geographySnapshot` to `AssessmentSchool`; the JSON is written once, before the assessment transitions to `OPEN`.
- PostgreSQL rejects snapshot writes unless the old value is null, the new value is non-null, and the parent assessment is still `CONFIGURED`. It rejects later changes and deletion of assessment participations after opening.
- PostgreSQL rejects the `CONFIGURED` → `OPEN` transition if any accepted/active participation lacks a geography snapshot. This prevents bypassing the application capture path.
- Replace the existing school-geography advisory-lock trigger so insert, update and delete all lock the relevant school/level keys. Updates lock both old and new keys in deterministic order.
- The snapshot is immutable even if school assignments are later changed or closed. New assignments affect future assessments only.
- Include geography quality counts in the assessment-open audit event.
- Include participation snapshots in the report source manifest and the same geography object in each candidate result snapshot. The existing report snapshot hash therefore binds the historical geography as well as the results.

## Non-goals

- No geography CSV import or management UI in this increment.
- No cluster/zone aggregation, ranking, or report presentation yet.
- No backfill by looking up current geography for already-open or closed assessments. Existing assessments without a snapshot remain explicitly unavailable for historical geography.
- No Aiven migration execution, access seed, Hyperdrive/Worker configuration, deployment, or production data changes.

## Acceptance criteria

1. Complete hierarchy yields a `COMPLETE` snapshot with all five levels and correct parent links.
2. No assignments yields `UNASSIGNED`; partial assignments yield `INCOMPLETE` with exact missing levels; inconsistent parents or duplicates yield `INVALID`.
3. Capture occurs only for accepted/active participations, using one effective timestamp, inside the assessment-open transaction.
4. Missing geography does not prevent assessment opening.
5. A second write, nulling, post-open write, or post-open participation deletion is rejected by PostgreSQL.
6. Assessment cannot transition from configured to open if an accepted/active participation has no snapshot.
7. Concurrent school-geography assignment changes serialize against capture.
8. Consolidation manifests and candidate snapshots carry the captured geography; the existing SHA-256 hash covers it.
9. CI passes lint, typecheck, unit tests, production build, PostgreSQL 18.7 migration/integrity, clean migration replay and backup/restore checks.
10. No Aiven migration, access seed, Cloudflare deployment or production operation is performed.


## Delivery evidence

- PR [#6](https://github.com/poptramark-eng/school/pull/6) merged to main.
- Main commit: [055337ee0721be7edd71fbc29f93f62c7b73fe3b](https://github.com/poptramark-eng/school/commit/055337ee0721be7edd71fbc29f93f62c7b73fe3b).
- PR CI [47213747402](https://github.com/poptramark-eng/school/actions/runs/47213747402) and main CI [47213995011](https://github.com/poptramark-eng/school/actions/runs/47213995011) passed.
- No Aiven migration/seed, Hyperdrive or Cloudflare configuration change, deployment or production data mutation.
