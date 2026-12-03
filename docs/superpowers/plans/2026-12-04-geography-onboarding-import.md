# Administrative geography onboarding and import — implementation plan

**Goal:** Enable platform-admin-managed loading of the existing five-level geography tree and effective-dated school assignments without creating another data model.

**Base:** `0e8516c82a4c82059bf4245e653b83d450ccf2ef`  
**Spec:** `docs/superpowers/specs/2026-12-04-geography-onboarding-import-design.md`

## Constraints

- Reuse `GeographyNode` and `SchoolGeography`.
- Only active schools with registered official codes can be assigned.
- Require all five explicit levels and a single source version per file.
- Do not mutate existing node definitions within a source version.
- Effective dates are start-inclusive and end-exclusive; no overlapping assignments.
- Keep old assessment snapshots immutable.
- No Aiven writes, access seed execution, deployment or production data changes.

## Tasks

- [x] Define and test a strict UTF-8 CSV parser and preview contract.
- [x] Define and test effective-dated assignment transitions.
- [x] Add platform-admin-only permission and transactional import action.
- [x] Add a platform geography workspace with current coverage and hierarchy diagnostics.
- [x] Add a header-only CSV template, client-side preview and manual single-school entry.
- [x] Record per-school before/after changes in the audit log.
- [x] Run PR CI: lint, typecheck, unit tests, production build, PostgreSQL 18.7 migration/integrity/replay/backup-restore.
- [x] Review diff and CI evidence; merge only after all required checks pass.
- [x] Update the existing Softflix Notion project record with implementation and delivery evidence.
- [ ] Validate the CSV contract and geographic reporting using an anonymised representative council register/workbook when supplied. The current geography CSV lacks school codes, stable node codes, source version and effective dates; available Excel workbooks are not demonstrably anonymised.
- [ ] Keep Aiven access seed and deployment as separately approved operational gates.

## Delivery

**Delivery:** [PR #8](https://github.com/poptramark-eng/school/pull/8) merged as [5e9b7c222aa04740f0ce805376cc405dceaba4d0](https://github.com/poptramark-eng/school/commit/5e9b7c222aa04740f0ce805376cc405dceaba4d0). PR CI [47222015857](https://github.com/poptramark-eng/school/actions/runs/47222015857) and main CI [47222432982](https://github.com/poptramark-eng/school/actions/runs/47222432982) passed. No Aiven access seed, deployment or production data change was performed.
