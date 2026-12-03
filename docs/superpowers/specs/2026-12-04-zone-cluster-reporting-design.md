# Zone and cluster reporting — design

**Date:** 2026-12-04  
**Status:** Implemented, merged to main, and PR plus main-branch CI verified on 2026-12-04; not deployed or activated against Aiven  
**Project:** Softflix Assessment Platform  
**Repository:** `poptramark-eng/school`

## Intent

Extend council consolidation with zone and cluster performance summaries using only the immutable school geography captured when the assessment opened. Preserve the existing council, grade, school and learning-area calculations.

## Accepted implementation rules

- Use `AssessmentSchool.geographySnapshot` carried into each candidate result snapshot. Never query current `SchoolGeography` or `GeographyNode` to classify historical candidates.
- Only a schema-version-1 snapshot with status `COMPLETE`, all five explicit nodes, and a consistent Region → County → Subcounty → Zone → Cluster parent chain is eligible for zone/cluster aggregation.
- Aggregate independently by zone + grade and cluster + grade. Include the full ancestry identifiers/names in each grouping key so the source context remains explicit.
- Report candidate count, complete count, incomplete count, rank-eligible count and mean total. The mean uses complete candidates only, with its denominator persisted. Existing candidate ranking remains council-wide within grade; this increment does not introduce new geographic ranks.
- Do not silently discard candidates whose geography is absent or unusable. Persist a separate `GEOGRAPHY_UNCLASSIFIED_GRADE` aggregate by grade and status: `INCOMPLETE`, `UNASSIGNED`, `INVALID`, or `LEGACY_UNAVAILABLE`. Malformed snapshots marked COMPLETE are treated as INVALID.
- Unclassified candidates remain in council-wide, school and learning-area summaries. They are excluded only from zone/cluster summaries.
- Show school-participation geography coverage from the source manifest separately from accepted candidate classification. This includes accepted/active schools that have no accepted submission revision and therefore contribute no candidate rows.
- Legacy assessments without assessment-time snapshots remain unclassified; do not backfill them from current geography.
- No geography import/management UI, exports, historical comparison, gender breakdown, or publication lifecycle changes.

## Rationale and consequences

- Assessment-time grouping preserves the historical administrative geography that applied at assessment opening.
- Separate zone and cluster scopes support council reporting without changing established council-grade ranking semantics.
- Explicit unclassified counts make missing data visible and preserve denominators. School coverage and candidate classification are different populations and are labelled separately.
- No database schema or migration change is required; geographic aggregates are included in the existing immutable report snapshot and SHA-256 hash.

## Acceptance criteria

1. Complete snapshots produce both zone-grade and cluster-grade aggregates.
2. Aggregates are grouped using the captured node IDs and include their names/codes and ancestry.
3. Incomplete, unassigned, invalid, malformed-complete and legacy-null snapshots never enter geographic groups.
4. Each unclassified status is separately counted by grade.
5. Existing council, grade, school, learning-area, total and rank semantics remain unchanged.
6. Zone/cluster tables disclose candidate counts, completeness counts, rank-eligible counts and complete-candidate mean totals.
7. School geography coverage includes all accepted/active assessment participations in the report manifest, including those without accepted submissions.
8. No live geography lookup, legacy backfill, Aiven migration, access seed, Hyperdrive change, deployment or production data mutation occurs.
9. CI passes lint, typecheck, unit tests, production build and existing PostgreSQL migration/integrity/replay/backup-restore checks.

## Delivery

- PR [#7](https://github.com/poptramark-eng/school/pull/7) merged to main.
- Merge commit: [f197de34f91b6824e7a13866a8e3bfba401a8526](https://github.com/poptramark-eng/school/commit/f197de34f91b6824e7a13866a8e3bfba401a8526).
- PR CI [47216578598](https://github.com/poptramark-eng/school/actions/runs/47216578598) passed lint, typecheck, unit tests, production build, PostgreSQL 18.7 migration/integrity, clean replay and backup/restore.
- Main-branch CI [47216808860](https://github.com/poptramark-eng/school/actions/runs/47216808860) passed the same checks.
- No Aiven migration or seed, Hyperdrive/Cloudflare Worker configuration change, deployment or production data mutation was performed.
