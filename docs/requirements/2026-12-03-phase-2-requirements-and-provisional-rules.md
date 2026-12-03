# Softflix Assessment Platform — Phase 2 Requirements & Provisional Business Rules

**Date:** 2026-12-03  
**Status:** Provisional baseline adopted for product design; historical ambiguities remain explicitly flagged  
**Repository:** `poptramark-eng/school`  
**Canonical project record:** [Notion — Architecture & Import Decisions](https://app.notion.com/p/42b1f787c2ef81b9914bd776eeb12661)

## 1. Decision summary

The available files are the complete evidence set currently available. The project will proceed using conservative, configurable defaults. These are product decisions for implementation, not claims that the historical council reports are officially correct.

1. Preserve original files and source cell values. Never silently repair or overwrite source evidence.
2. Treat blank, numeric zero, exempt, not assessed and invalid as distinct result states.
3. Reject/quarantine malformed marks such as text `30-`; do not silently parse them as 30.
4. Use a validated candidate roster as the denominator for each assessment and report. Never hard-code a report total from a conflicting summary.
5. Use the Grade 9 1,402-record master as the provisional historical cohort baseline, retaining the source provenance and two unresolved mark exceptions.
6. Use the standalone Grade 6 1,466-row marklist as the provisional historical roster baseline because it is the detailed candidate-level list. Do not treat the conflicting combined-report aggregates (1,467, 1,406, 1,408, 1,405) as authoritative.
7. Exclude the 20 provenance-ambiguous school-named tabs from canonical imports. Retain them as quarantined reference evidence only.
8. Calculate ranks from an explicitly selected, versioned population. Never trust imported rank columns as canonical. Default tie method: standard competition ranking (1, 1, 3), configurable per report.
9. Keep Grade 6 and Grade 9 assessment structures separate and versioned. Observed spreadsheet rubric outputs are legacy evidence, not approved policy.
10. Build reports from validated candidate-level records and versioned calculation definitions. Summary totals and averages must be recomputed, not copied from workbook summary cells.
11. Keep published report versions immutable. Corrections create a new revision/version with an audit trail.
12. Do not create business-domain schema until this requirements baseline and its conceptual model are reviewed against the implementation plan.

## 2. Product boundary and users

The product is a council-centred assessment intake, validation, consolidation and reporting system. It is not a school ERP, admissions platform or general learning-management system.

### Primary actors

- **Platform administrator:** manages platform-level access and council onboarding/configuration.
- **Council administrator:** manages a council's organisation, schools, users, assessment configuration and publication authority.
- **Assessment coordinator:** configures assessments, invitations/participation, dates, grade and learning-area requirements.
- **Data-entry/import officer:** uploads workbooks, maps columns, enters or corrects staged results within assigned scope.
- **Verification officer:** reviews validation exceptions, reconciliations and submissions; records decisions.
- **School administrator (optional school-side access):** confirms school roster and submits/reviews school data where the council enables school access.
- **Report viewer:** views or exports reports within explicitly granted scope.

A person may hold more than one role, but permissions are granted through scoped memberships and explicit capabilities, not role labels alone.

### Scope rules

- A school may participate in more than one council.
- Each assessment belongs to exactly one council.
- Each assessment has its own participating-school roster and candidate population.
- Council staff can operate centrally for schools with limited connectivity or digital literacy.
- School-side submission is supported but is not a prerequisite for the first useful release.
- Learners are assessment records, not self-registering user accounts.

## 3. Domain concepts

- **Council:** organisation responsible for one assessment programme and its participating schools.
- **School:** independent institution that may participate in multiple councils.
- **Geographic hierarchy:** Region → County → Subcounty → Zone → Cluster. The school is associated with the official administrative geography; zones/clusters support grouping and reporting.
- **Assessment:** a defined examination/assessment event owned by one council, with period, grade(s), participating schools, learning areas, scoring configuration and lifecycle.
- **Assessment participation:** a school's inclusion in a specific assessment.
- **Candidate/learner:** a learner identity and school/assessment participation record. A system-wide learner identifier is unique; assessment candidate number may be optional.
- **Learning area:** an assessment-specific subject/learning-area definition. Its name, order and maximum mark are explicitly mapped, not inferred from workbook column order.
- **Result:** a candidate's mark state and value for one learning area in one assessment.
- **Import batch:** immutable source-file receipt plus parser/profile version, worksheet mapping, row/cell provenance, validation results and commit history.
- **Submission:** a school or authorised council operator's submitted result set for an assessment participation.
- **Revision:** a corrected, traceable version of a submission or published assessment dataset.
- **Report definition:** versioned population, grouping, formulas, ranking scope, tie method, rubric and presentation rules.
- **Published snapshot:** immutable candidate-level data and calculation/report definition used to generate a released report.

## 4. Assessment and result rules

### Assessment configuration

- Grade is mandatory for each candidate's assessment participation.
- Grade-specific learning-area sets and maximum marks are configured per assessment; Grade 6 and Grade 9 must not share an assumed template.
- The observed Grade 6 historical workbook uses five learning areas and 500 total marks; the observed Grade 9 master uses nine learning areas and 900 total marks. These are historical formats, not universal constraints for every future council assessment.
- Learning areas are explicitly mapped by column header/profile and reviewed during import. Column position alone is never sufficient.
- Each assessment stores the effective scoring/rubric/report configuration version used for calculation and publication.

### Mark-state model

Each learning-area result has a state:

| State | Meaning | Numeric value |
| --- | --- | --- |
| RECORDED | Valid numeric mark, including zero | Required |
| MISSING | Expected mark not supplied | None |
| EXEMPT | Candidate formally exempted from this learning area | None |
| NOT_ASSESSED | Learning area intentionally not assessed for this candidate | None |
| INVALID | Source value fails validation or is ambiguous | None until corrected |

Rules:
- Zero is a valid recorded score and is never treated as missing.
- Blank is MISSING unless an authorised user explicitly changes it to EXEMPT or NOT_ASSESSED with a reason.
- Text, out-of-range numbers, malformed values and ambiguous formula results become INVALID and require correction/review.
- A value such as `30-` is not auto-converted to 30. It remains source text with an INVALID normalized state until an authorised reviewer records a correction and reason.
- Source value, normalized value/state, correction actor, timestamp and reason are retained.
- A candidate is complete only when every required learning area has a valid RECORDED, EXEMPT or NOT_ASSESSED state under the assessment's configured rules.
- Incomplete candidates are excluded from complete-candidate aggregates by default and shown in an exception/incompleteness count. Reports must disclose denominators.
- A missing mark is never coerced to zero. Partial totals may be shown only when clearly labelled as partial and must not be used as a complete total or rank.

### Totals, averages and rubric

- Totals are calculated from valid recorded marks according to the versioned assessment calculation definition.
- Complete-candidate totals require every required learning area to be in an accepted terminal state.
- Subject averages use only valid RECORDED marks in the denominator; EXEMPT and NOT_ASSESSED are reported separately. The report must display the valid count/denominator.
- No rubric boundaries are inferred as approved policy from historical spreadsheet formulas.
- Rubric/performance levels are versioned per grade/assessment, with explicit inclusive/exclusive boundaries, effective dates and test cases.
- Historical imported performance-level cells are retained as source-reported values. They are not silently recalculated until a rubric version has been explicitly configured.
- A new assessment cannot be published with an unapproved or missing grading configuration if its report requires rubric outputs.

## 5. Population and historical data decisions

### Grade 9

- Provisional historical population baseline: 1,402 candidates in `ALL COMBINED NEW`, represented by 25 schools.
- The 25 cluster-prefixed school tabs plus `MUSABALE 9 6` account for all 1,402 identities.
- The 42 MUSABALE candidate marks, levels, totals and bands match the master. Their stored zone ranks use a truncated 1,327-candidate formula range and are discarded as authoritative ranks.
- The two master/cluster mark exceptions remain visible:
  - blank English mark versus numeric zero: preserve as unresolved MISSING-versus-RECORDED(0); do not choose automatically.
  - master text `30-` versus numeric 30 in other copies: retain raw text as INVALID; do not silently normalize.
- For provisional historical analysis, unresolved/incomplete records are flagged and excluded from complete-candidate aggregates/ranks until corrected or explicitly classified. Reports disclose the excluded/incomplete count.
- The Grade 9 published TOTAL mean is recomputed from candidate-level totals using the full selected population and denominator. The workbook-derived 364.96/900 is a reconciliation figure, not an approved official result; the published 345.96 is not copied forward.

### Grade 6

- Provisional historical roster baseline: 1,466 candidate rows from the standalone 38-page marklist, which contains candidate-level records and a matching final rank sequence.
- Conflicting aggregate counts from the combined report are not adopted as candidate population: 1,467 school-entry sum, 1,406 gender/category total, 1,408 cluster ranking sum and 1,405 cluster/rubric sum.
- Reports are generated from the candidate-level roster and reconciled school submissions, not from imported summary totals.
- The 88 Chebuyusi Muslim source records are verified against the standalone marklist for all five marks, performance levels, totals and overall bands.
- Until the zone-wide discrepancy is resolved, historical Grade 6 population and aggregate outputs must be labelled as reconstructed from the standalone marklist baseline, not as independently verified official council totals.

### Other school-named tabs

- The 20 alternate school-named tabs are not canonical imports. Their 195 unmatched rows, duplicated identities, layout/header anomalies and inconsistent performance-level cells make their provenance unsuitable for automatic consolidation.
- Keep them as quarantined evidence with source file, tab, row and validation notes. Do not merge them into the historical master without an explicit, auditable reconciliation decision.

## 6. Ranking

- Ranking is a derived report output, not a source mark or permanent learner attribute.
- Each ranking definition must specify assessment, candidate population, grouping scope, eligibility/completeness rules, sort direction, tie method and report version.
- Supported scopes: school, cluster, zone and council/assessment-wide.
- Default tie method: standard competition ranking (1, 1, 3); make the method configurable and visible in report metadata.
- Equal totals receive equal rank. The next rank is skipped by the number of tied positions.
- Incomplete candidates do not receive a rank by default; they appear in an unranked/incomplete section.
- Historical imported ranks are retained as source-reported values only and never used as canonical rank outputs.
- Every published rank is reproducible from the snapshot and ranking definition.

## 7. Import and data-quality workflow

1. Receive workbook and store the original file privately with checksum, uploader, time, declared assessment and school/council scope.
2. Select or create a versioned import profile; inspect workbook sheets, headers, formulas, merged cells and hidden rows/columns.
3. Map grade, school, candidate identity, learning areas, marks and optional metadata. Show a preview of the mapping.
4. Parse into staging while preserving original cell values, formula text where available, cached result, sheet and cell coordinates.
5. Validate required columns, identity, duplicates, grade/assessment scope, numeric ranges, mark states, formulas and mapping consistency.
6. Classify findings as blocking errors, review-required warnings or informational notices.
7. Show row-level exceptions and a reconciliation summary before commit.
8. Require authorised review for ambiguous identities, invalid marks, duplicates and structural mapping issues.
9. Commit validated rows atomically and idempotently; repeated upload must not create duplicate submissions.
10. Preserve batch, row, cell and correction history. Corrections create a new revision; original source remains unchanged.

PDF ingestion is out of scope. Excel is the first import format; manual entry is supported.

## 8. Lifecycle and publication

Assessment lifecycle (initial proposal):
DRAFT → CONFIGURED → OPEN → CLOSED_TO_SUBMISSIONS → UNDER_REVIEW → APPROVED → PUBLISHED → ARCHIVED.

- A council administrator/coordinator configures and opens an assessment.
- Participating schools and required candidate populations are defined before submission.
- Submissions can be saved as draft, submitted, returned for correction, resubmitted and accepted.
- Review and approval are separate capabilities from data entry.
- Publication is a deliberate, authorised transition after required submissions and validation checks pass.
- Published snapshots are immutable. A correction after publication creates a new revision and a new publication version; the previous publication remains available in history.
- Do not allow a partial cohort to appear as a final council-wide report. A report may be explicitly labelled provisional if the assessment configuration allows provisional publication.

## 9. Roles, access and audit

- Enforce all permissions server-side and scope them to council, school, assessment, geography and assigned responsibility.
- No cross-council or cross-school data access unless a membership/capability explicitly grants it.
- Platform administration is separate from council administration.
- Data-entry officers cannot approve their own changes or publish unless separately granted and the configured separation-of-duties policy permits it.
- Every create, update, correction, import, review, submission, approval, release, export and permission change is audit logged with actor, scope, timestamp, reason where applicable and before/after reference.
- Private learner data and source workbooks are accessible only to authorised roles. Reports expose only the minimum necessary fields.
- Learners are not login users in the initial release. Parent/guardian access is deferred.

## 10. Reporting

Initial report families:
- Candidate result/marklist.
- School results and school summary.
- Learning-area analysis.
- Cluster and zone summaries.
- Council/assessment-wide results.
- Gender and school-category breakdowns where data quality and policy permit.
- Historical comparison where assessment configurations are comparable.

Every report must define:
- assessment and publication version;
- population/filter and exclusions;
- calculation/rubric version;
- valid denominator for each mean/distribution;
- ranking scope and tie method;
- generated timestamp and source snapshot;
- provisional/final status.

Reports:
- Recalculate totals, averages, distributions and rankings from candidate-level snapshot data.
- Do not trust imported summary cells as the source of truth.
- Support on-screen tables and export to PDF/Excel initially. Word export can follow if justified.
- Keep report narrative editable separately from underlying figures; editing commentary never changes assessment data.
- Provide preview and approval before publication.
- Preserve historical published report versions for reproducibility.

## 11. Non-functional and operational requirements

- **Security:** least privilege, server-side authorization, private file storage, secure cookies/session handling, input validation, rate limiting and secret isolation.
- **Privacy:** classify learner data, minimise collection, define retention/deletion/export controls and review applicable Kenyan data-protection obligations before live use.
- **Integrity:** transactional batch commit, idempotency, immutable source files, revision history and deterministic calculations.
- **Reliability:** clear retry/recovery for failed imports; backups and tested restore before production release.
- **Performance:** measure import, query and report generation against realistic pilot data; do not invent concurrency/uptime targets without an operating requirement.
- **Accessibility:** target WCAG 2.2 AA for core workflows; keyboard-first data entry, visible focus, semantic tables and accessible validation messages.
- **Usability:** formal, restrained, table-first interface; bulk data workflows must support search, filters, sort, keyboard navigation and clear exception handling.
- **Low-connectivity operation:** support council-operated central processing and resumable/retryable uploads; do not require every school to operate a complex portal.
- **Observability:** structured logs without learner marks or secrets, correlation IDs, actionable operational events and audit logs separate from diagnostic logs.

## 12. Acceptance criteria for the first complete vertical slice

The first end-to-end slice is Excel intake → mapping → validation → preview → correction → atomic commit → candidate/school report.

It is acceptable only when:
- A valid workbook can be uploaded without exposing it publicly.
- The original file and provenance are retained.
- Column mapping is explicit and reviewable.
- Blank, zero, exempt, not assessed and invalid are distinguished.
- Duplicate and ambiguous learner rows are detected without destructive auto-merging.
- Invalid marks block canonical commit until corrected or dispositioned.
- Re-upload is idempotent.
- Commit is atomic: no partial candidate results on failure.
- Every correction is attributed and reversible through revision history.
- Report totals and averages are reproducible from committed candidate records.
- Server-side permissions prevent cross-school/council access.
- Unit, integration and end-to-end tests cover happy paths, edge cases and denied access.
- CI passes and deployment/rollback/recovery procedures are documented.

## 13. Deferred items

- PDF ingestion.
- Payments, wallet, Kafka and Redis/Valkey use.
- Parent/guardian accounts.
- Automated OCR or AI-based mark interpretation.
- Cross-council federation or multi-tenant analytics outside explicit memberships.
- Mobile-native application.
- Advanced BI and custom report designer beyond template-based reports.
- Unverified legacy workbook tabs as canonical submissions.

## 14. Decision status and caveats

This document adopts safe implementation defaults because the currently available evidence set is complete. It does not claim the council has formally approved the historical source values, grading thresholds, population counts or ranking rules.

The application should make these assumptions visible and configurable. A later authoritative correction should be handled as a versioned decision and migration/reconciliation, never as a silent rewrite of historical data.
