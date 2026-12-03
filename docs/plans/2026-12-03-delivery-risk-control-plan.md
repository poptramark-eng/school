# Softflix Assessment Platform — Delivery & Risk-Control Plan

**Date:** 2026-12-03  
**Status:** Working execution plan; architecture foundation verified; domain discovery and design not yet complete  
**Repository:** [poptramark-eng/school](https://github.com/poptramark-eng/school)  
**Canonical project record:** [Notion — Architecture & Import Decisions](https://app.notion.com/p/42b1f787c2ef81b9914bd776eeb12661)

## 1. Mission and delivery principle

Deliver a dependable council-centred assessment platform that reduces manual work in receiving school results, validating them, consolidating assessment data and producing reproducible reports.

The primary risk-control principle is:

> Do not encode an unverified business rule into the database, API or UI. Gather evidence, state the rule, test edge cases, approve the design, and only then implement it.

Optimise for a correct first domain model and a small number of complete, tested vertical slices—not maximum feature count or speed of initial code production.

## 2. Verified baseline

As of 2026-12-03:

- Existing repository: `poptramark-eng/school`; use it and do not create another repository.
- Package contract: Node.js 24.22.1, npm 12.2.1 and committed `package-lock.json`.
- Application foundation: Next.js App Router + TypeScript, vinext/Cloudflare Workers deployment path, Prisma 7, Supabase SSR helpers.
- Canonical application database: Aiven PostgreSQL, reached from the deployed Worker through the existing Cloudflare Hyperdrive config.
- Identity: existing Supabase project for Auth; application roles and permissions remain application-owned.
- File storage: existing Supabase project for private Storage.
- Live connectivity: Node.js `pg` and Prisma `@prisma/adapter-pg` each executed read-only `SELECT 1` through Hyperdrive against Aiven `defaultdb`; deployment run [47093376928](https://github.com/poptramark-eng/school/actions/runs/47093376928).
- Latest CI after smoke-token log-masking change passed: [47093867957](https://github.com/poptramark-eng/school/actions/runs/47093867957).
- No business-domain Prisma models, migrations or application tables have been created.
- The application is a scaffold, not a production-ready assessment system.

## 3. Product scope guardrails

### In scope for the initial product

- Council and participating-school administration.
- Assessment setup and school participation.
- Excel import and manual result entry.
- Staging, validation, review, correction, submission and controlled publication.
- Auditable revisions and reproducible assessment snapshots.
- Learner, school, learning-area, cluster, zone and council reporting.
- Exportable reports and operational oversight.

### Explicitly deferred or excluded

- PDF ingestion.
- Payments, wallet and billing features.
- Kafka and additional databases.
- Redis/Valkey as an assumed dependency.
- Microservices or separate processing infrastructure without measured need.
- Parent/guardian accounts unless separately prioritised and designed.
- Unapproved paid services, infrastructure provisioning or production data changes.

### User experience guardrails

- Formal, professional and information-dense interfaces.
- Tables are the primary presentation for records and results; avoid decorative cards and unnecessary visual clutter.
- Use restrained colour for meaning, not decoration.
- Provide search, filters, sorting, clear validation feedback and explicit workflow status.
- Responsive layouts must preserve readable data; do not solve mobile tables by making every column tiny.
- Accessibility, keyboard operation, focus states, contrast and understandable error recovery are acceptance criteria.

## 4. Execution phases and exit gates

Each phase produces reviewable artifacts and must pass its exit gate before dependent implementation begins. Work may overlap only when doing so does not encode unresolved decisions.

### Phase 0 — Stabilise the engineering baseline

**Purpose:** Make future changes reproducible and safe.

Work:
- Recheck repository scripts, lockfile, CI, deployment workflow, environment variable contract and Cloudflare configuration before feature work.
- Verify the latest masking fix and ensure temporary smoke-test credentials are never printed or persisted.
- Keep smoke-test endpoints protected and identify a removal or non-production-only policy before production release.
- Establish environment separation: local development, non-production/staging and production. Never use production learner data for local or test fixtures.
- Confirm a repeatable migration command and a documented backup/restore procedure before the first schema migration.
- Add or confirm automated checks for formatting/lint, TypeScript, unit tests, Prisma validation/generation, dependency audit and production build.
- Keep the deployment workflow manual until deployment safety and environment separation are proven.

**Exit gate:**
- CI is green on the current main commit.
- No secrets are present in the repository or logs.
- A clear rollback and database recovery approach exists before any production schema change.
- No unrelated infrastructure is changed.

### Phase 1 — Evidence-led domain discovery

**Purpose:** Understand the real council process before formalising requirements.

Evidence to inspect:
- Original school-submitted Excel workbook(s).
- Existing consolidated/master workbook.
- Final council report(s), including editable and exported forms if available.
- Anonymised examples of exceptional cases: missing marks, zero marks, exempt/not assessed, duplicate learners, transfers, late submissions, corrected submissions and formula cells.
- Current council process, handoffs, roles, approvals, deadlines and correction practices.

Activities:
- Map the current process from assessment setup through school submission, data cleaning, verification, consolidation, approval, publication and reporting.
- Identify who performs each action, who is accountable, who can correct data and who can approve/release it.
- Record variations between councils, schools, grades, learning areas and workbook layouts.
- Trace calculations in the master workbook and final report back to source rows; distinguish formulas from manually entered values.
- Identify operational bottlenecks, rework, failure paths and offline/low-connectivity constraints.
- Separate observed facts, confirmed rules, assumptions and unresolved questions.

Artifacts:
- AS-IS workflow and proposed TO-BE workflow.
- Stakeholder/role catalogue.
- Domain glossary.
- Workbook and report evidence register.
- Assumptions, risks and open-decisions register.
- Measurable outcome definitions (for example, import error rate, processing time and reconciliation variance); baselines must be measured, not invented.

**Exit gate:**
- Representative source workbook, master workbook and final report have been inspected.
- Every important calculation and result meaning used by the first release has traceable evidence or is explicitly marked unresolved.
- The first-release user journeys and actor responsibilities are agreed.
- No schema is created to fill evidence gaps.

### Phase 2 — Requirements and business-rule specification

**Purpose:** Convert discovery evidence into testable requirements.

Specify:
- Actors, role permissions and scope boundaries.
- Council, school, assessment, grade, stream, learner, learning-area and geography concepts.
- Council-to-school participation and the fact that a school may participate in multiple councils.
- Assessment ownership and lifecycle.
- Submission, review, correction, revision, approval, release and publication rules.
- Import file constraints, row mapping, duplicate handling and validation severity.
- Mark states and numeric constraints.
- Rubric/grading versioning and exact boundaries from authoritative council evidence.
- Reporting dimensions, calculation definitions, filters and export expectations.
- Audit events, data retention, privacy classification and permitted access.
- Non-functional requirements: availability, response time, upload size, concurrency, accessibility, backup and recovery.

Required design artifacts:
- Requirements catalogue with IDs and acceptance criteria.
- Use-case and permission matrix.
- State-transition tables for assessment, submission, import batch and report publication.
- Business-rule catalogue.
- Data dictionary with definitions and examples.
- Threat model and data-flow diagram.
- Traceability matrix linking evidence → requirement → design → test.

**Exit gate:**
- Critical workflows and state transitions have no contradictory rules.
- Every permission is defined by action and scope, not merely by a role label.
- Mark semantics, calculations and grading boundaries are evidence-backed.
- Material unresolved decisions are visible and are not silently assumed.

### Phase 3 — Domain model, architecture and migration design

**Purpose:** Design the database and application boundaries once the requirements are stable.

Design in this order:
1. Domain boundaries and ownership.
2. Conceptual entity model.
3. Logical relational model and ER diagram.
4. Tenant isolation and authorization strategy.
5. Keys, uniqueness, foreign keys, check constraints and indexes.
6. Transaction boundaries and idempotency rules.
7. Audit/event history and immutable revision strategy.
8. Import staging and canonical data promotion.
9. Assessment and report snapshots.
10. Migration, backup and rollback strategy.

Model-design principles:
- PostgreSQL is the canonical source of truth; do not duplicate business records in Supabase.
- Store Supabase Auth UUIDs as external identity references; do not assume cross-database foreign keys.
- Enforce council/school/assessment ownership and scope in server-side code and database constraints where appropriate.
- Do not rely on UI filtering for tenant isolation.
- Preserve source-file identity, checksum, parser/profile version, worksheet and row provenance.
- Preserve missing, zero, exempt, not-assessed and invalid as distinct states. Missing must never be coerced to zero.
- Keep raw source data, staged/validated data, canonical results and report snapshots logically separate.
- Use versioned grading rules and immutable published snapshots.
- Corrections create traceable revisions; do not overwrite historical evidence.
- Use transactions for atomic batch commit and publication transitions.
- Avoid speculative generic frameworks and JSON blobs where relational constraints are required.

**Mandatory review before implementation:**
- Review the ER diagram, data dictionary, tenant model, state machines, constraints and migration plan against the requirements traceability matrix.
- Walk through normal cases and failure/edge cases.
- Only after this review should Prisma domain models and the first migration be written.
- Do not apply migrations to a production database as part of design validation.

**Exit gate:**
- Domain model and migration plan are internally consistent and satisfy the approved invariants.
- Security and tenant-isolation review is complete.
- The first migration can be explained table-by-table and constraint-by-constraint.
- User approval is obtained before any production data/schema change.

### Phase 4 — Identity, tenancy and organisation foundation

**Purpose:** Establish trusted identity and data access boundaries before assessment data exists.

Implementation sequence:
- Supabase Auth SSR login, logout, callback and session refresh.
- Application user profile linked to Auth UUID.
- Council and school records and their lifecycle/status.
- Council memberships, school memberships and scoped roles.
- School-to-council participation.
- Geography reference data and controlled assignment.
- Server-side authorization helpers and policy tests.
- Audit trail for privileged administrative actions.

Tests:
- Unauthenticated access is denied.
- A user cannot cross council or school boundaries by changing an ID.
- A user with membership in one council cannot read another council's private records.
- Role changes and suspension take effect consistently.
- Direct API/Server Action calls receive the same authorization as the UI.
- Authenticated identity without an active application membership receives no implicit business access.

**Exit gate:** All access-control tests pass, including adversarial cross-tenant tests; no assessment data is exposed before authorization is enforced.

### Phase 5 — Assessment configuration and lifecycle

**Purpose:** Create the assessment structure and submission rules before ingesting marks.

Implementation:
- Assessment creation and ownership by exactly one council.
- Assessment period, participating schools, grades/streams and learning areas.
- Versioned assessment configuration and grading scheme references.
- Explicit lifecycle/state transitions.
- School submission tracking and deadlines.
- Controlled correction/revision windows and publication rules.
- Snapshot the relevant school/geographic classification for the assessment where required.

**Exit gate:** State-transition tests prove invalid transitions are rejected; assessment configuration is immutable/versioned where historical reproducibility requires it.

### Phase 6 — Excel intake and manual entry vertical slice

**Purpose:** Deliver the highest-value workflow without corrupting canonical data.

Implement in small, observable steps:
1. Authorised import batch creation.
2. Private original-file upload using short-lived signed URLs.
3. File signature/type/size/checksum validation and safe rejection.
4. Workbook inspection and configurable sheet/header/column mapping.
5. Versioned import profiles for repeatable layouts.
6. Parse into staging only; retain source row references and formula/cached-value information.
7. Row-level validation with blocking errors separated from warnings.
8. Preview, filtering, correction and re-validation.
9. Atomic, idempotent commit after all required blocking errors are resolved.
10. Reconciliation counts and totals against the source.
11. Audited manual entry into the same canonical model and validation path.

Important safeguards:
- Never execute macros or trust uploaded formulas.
- Do not assume a spreadsheet library recalculates formulas.
- Do not silently discard hidden sheets, merged cells, duplicate rows or invalid values.
- Do not double-count a school workbook and an already-consolidated master workbook as separate result sources.
- Keep the original workbook unchanged and retain its checksum.
- Treat re-upload/correction as a new revision, not a destructive replacement.

**Exit gate:** Run representative anonymised workbooks end-to-end; compare parsed rows, exceptions, totals and final outputs with independently checked expected results. Reconciliation must explain every accepted, rejected and omitted row.

### Phase 7 — Verification, consolidation and publication

**Purpose:** Ensure only reviewed, authorised and reproducible results become official.

Implement:
- Completeness checks by assessment, school, grade, stream and learning area.
- Review queues and resolution of blocking exceptions.
- Submission approval and correction windows.
- Revision history with actor, timestamp, reason and before/after values.
- Atomic consolidation and immutable published snapshots.
- Explicit rules for late, missing, withdrawn and revised submissions.
- Reproducibility from the exact source revisions, assessment configuration and grading version.

**Exit gate:** Re-run the same approved inputs and configuration to reproduce the same published results; test correction, rollback/revision and publication permissions.

### Phase 8 — Analytics and report production

**Purpose:** Generate trusted outputs from published snapshots.

Implement:
- Learner, school, learning-area, cluster, zone and council report views.
- Agreed averages, denominators, distributions, rankings and rubric-level calculations.
- Clear handling of missing/exempt/not-assessed values.
- Versioned report templates and report generation.
- Editable narrative separated from source results and calculated figures.
- PDF, Excel and Word exports only against agreed output requirements.
- Preview, approval and immutable generated report versions.

**Exit gate:** Reconcile report figures to published records and independently calculated expected values. Historical reports remain reproducible after later corrections or template changes.

### Phase 9 — Pilot, hardening and controlled release

**Purpose:** Prove the system with real operational users before broad adoption.

Activities:
- Pilot with a small, explicitly selected set of schools/assessments.
- Train council operators and observe actual task completion.
- Measure processing time, error rate, correction rate, reconciliation variance and support burden.
- Load-test realistic file sizes and concurrent operators.
- Verify backups and perform a restore exercise.
- Complete security review, dependency review, access-control tests and privacy/retention review.
- Verify monitoring, alerting, incident response and rollback.
- Confirm accessibility and usability on representative devices and slow connections.
- Remove or restrict diagnostic endpoints and temporary test credentials.

**Exit gate:** Pilot acceptance criteria are met, critical defects are closed, recovery is demonstrated and the release is explicitly approved.

## 5. Cross-cutting quality gates

Every implementation increment must pass:

- **Requirements:** linked to a requirement and acceptance criteria.
- **Design:** follows approved domain and interaction patterns.
- **Security:** server-side authorization, validation, safe errors and no secret leakage.
- **Data integrity:** constraints, transactions, idempotency and audit trail where relevant.
- **Tests:** unit tests for rules; integration tests for database behaviour; end-to-end tests for critical journeys.
- **Regression:** existing CI remains green; no unrelated feature regressions.
- **Accessibility:** keyboard, focus, contrast, labels and error comprehension.
- **Performance:** measured against realistic data, not guessed.
- **Operations:** logs, diagnostics, rollback and recovery considered.
- **Documentation:** update the requirements, ADR, data dictionary or runbook affected by the change.

No feature is considered done because it merely renders or because the happy path works.

## 6. Working method for the engineering agent

For every work item:

1. Read the relevant requirements, decision records and current implementation.
2. State the objective, scope, assumptions, dependencies and risks.
3. Inspect the actual package manifest, lockfile, provider configuration and API capabilities before choosing a dependency or integration.
4. Make the smallest coherent change; do not mix unrelated refactors.
5. Add tests alongside the behaviour, including negative and boundary cases.
6. Run the complete relevant CI checks.
7. Inspect the resulting diff and verify the deployed outcome when deployment is part of the task.
8. Update the existing Notion project record and relevant repository documentation.
9. Report what changed, evidence, remaining limitations and the next gate.

Additional operating rules:
- Keep source code and technical plans in GitHub; use the existing Notion project page for durable decisions, evidence and status.
- Prefer direct APIs and GitHub automation; BrowserPair is not a critical dependency.
- Do not provision paid resources or alter existing infrastructure without explicit approval.
- Do not introduce another database, queue, cache or service without measured justification.
- Do not ask the user to repeat known decisions. Ask only when an unresolved decision materially changes the domain model, security, cost or release outcome.
- Do not claim completion without provider-confirmed results and readback where appropriate.

## 7. Initial decision and evidence register

| Item | Current position | Required before |
| --- | --- | --- |
| Representative original school workbooks | Evidence required; inspect available samples and obtain anonymised examples if missing | Import profile and parser design |
| Consolidated master workbook and final report | Evidence required; trace formulas and output semantics | Calculation and report implementation |
| Rubric boundaries and grading rules | Must come from authoritative council evidence; do not invent | Grading model and report calculations |
| Mark-state semantics | Preserve zero, missing, exempt, not assessed and invalid separately; exact operational meanings to confirm | Domain schema and validation |
| Import workbook shape | One or multiple layouts not yet fixed; support mapping only after inspecting examples | Parser implementation |
| Duplicate learner identity policy | Define matching keys and resolution process from council data | Canonical learner constraints |
| Submission approval and correction authority | Specify by actor and state transition | Workflow implementation |
| Data retention and deletion | Policy and legal basis need confirmation | Storage lifecycle and production release |
| Upload limits and realistic workload | Measure/confirm with source files and council operators | Performance and background-job decisions |
| vinext compatibility | Scaffold is built; representative application journeys still need compatibility verification | Production deployment choice |
| Supabase Auth SSR on Worker | Helpers exist; full session and authorization journey still needs testing | Authentication release gate |
| Aiven network exposure | Existing broad IP allowlist needs security review | Production release |

## 8. Immediate next actions

1. Complete a read-only audit of the current scaffold, CI and deployment configuration; close any security or reproducibility gaps without changing business scope.
2. Inventory and inspect the representative workbook/report artefacts already available to the project. If none are accessible, request anonymised examples before specifying the parser.
3. Produce the AS-IS workflow, actor/permission matrix, domain glossary and requirements register.
4. Trace source workbook → consolidated master → final report calculations.
5. Draft assessment/import/submission/publication state machines and the first domain ER diagram.
6. Conduct a design review against edge cases and tenant-isolation risks.
7. Only then propose Prisma domain models and migrations for review.

**Current execution point:** Phase 0 verification is substantially complete; the latest CI run is green and live PostgreSQL/Prisma connectivity is verified. Begin with the evidence inventory and Phase 1 discovery. No domain schema or migration is authorised by this plan alone.


## 9. Initial evidence inventory — 2026-12-03

A read-only structural inspection of existing Library artefacts found relevant source and output examples. Learner names and marks were not copied into this plan or used as test fixtures.

| Artefact | Structural observations | What it informs | What remains unproven |
| --- | --- | --- | --- |
| `CHEBUYUSI MUSLIM 6.xlsx` | One worksheet; 126 rows; 3,349 populated cells; 778 formulas; 11 merged ranges | A school-level source workbook with multi-column learning-area marks, performance-level formulas and non-flat headers | Whether this layout is representative; authoritative meaning of every column and formula; edge cases and permitted corrections |
| `COMBINED RESULT 2026.xlsx` | 63 worksheets; 12,151 rows; 306,528 populated cells; 125,937 formulas; 828 merged ranges. Tabs include school-level result sheets and broader combined, public/private, gender and top-N analysis views; Grade 6 and Grade 9 labels are present | The current consolidation process is workbook-heavy and includes multiple school and council-level views; import profiles must handle layout variation | Which tabs are source-of-truth versus derived outputs; duplicate/repeated tabs; exact formulas, populations and reconciliation rules |
| `GRADE 6 EAST ZONE COMBINED STUDENTS RESULTS(1).pdf` | 38 pages. The report table includes category, learner, gender, school, cluster, learning-area percentages and performance levels, total out of 500, overall performance level and rank. The final page includes aggregate averages, counts above a threshold, pass percentages, summary and subject-level performance distributions | The report is an important output reference; reporting needs both learner-level tables and aggregate summaries | Exact business definitions for pass, above-threshold counts, average denominators, subject distributions, ranking population and report approval/versioning |

### High-priority finding: grading configuration is not yet resolved

- The school workbook contains formulas consistent with a four-level performance mapping (thresholds visible in its formulas include 75, 49, 25 and 24).
- The consolidated workbook contains formula families consistent with eight-level mappings (one recurring threshold sequence includes 90, 75, 58, 41, 31, 21, 11 and 10); other scaled threshold sequences also occur.
- The Grade 6 PDF report visibly presents four-level performance labels for learning areas and overall performance.
- These observations do **not** prove that either scale is universally authoritative. The consolidated workbook contains Grade 6 and Grade 9 material and many derived sheets, so scale differences may relate to grade, assessment, version, maximum marks or transformation logic.
- Do not hardcode a single rubric or create a grading schema from these observations alone. Trace each formula to its source marks, grade, assessment configuration and final report; obtain the council's authoritative grading rules and effective dates.

### Import and report design implications

- Workbook ingestion must support merged/multi-row headers, varied worksheet structures, formula cells and cached formula values, hidden/derived sections where present, and explicit sheet/column mapping.
- A parser must not assume every worksheet is an independent school submission. Derived combined sheets and analysis tabs must not be imported as duplicate source marks.
- Formula recalculation must not be assumed. Preserve formula text and cached values where relevant; flag missing or stale cached results for review.
- The PDF is a reference for report output only. PDF ingestion remains excluded from the product scope.
- The workbooks and PDF contain learner-level personal data. Keep originals private, restrict access, do not paste names/marks into Notion or public repositories, and use anonymised/synthetic fixtures for tests and demos.

### Historical document boundary

The Library also contains older CBE School and Assessment Management Platform concept and architecture documents from November 2026. Those documents describe a broader school-management platform, learner/teacher portals, parent/guardian capabilities, financial wallets and other modules. They are historical design context, not automatically approved scope for this distinct council-centred assessment intake/consolidation/reporting product. Reuse a rule only after checking it against the current README, current project decisions and evidence; do not copy the old schema or module inventory forward.

### Phase 1 status

**Evidence inventory started:** the source workbook, consolidated workbook and Grade 6 PDF report have been located and structurally inspected.  
**Still required:** map workbook sheets to their roles, reconcile school source → consolidated result → PDF report, independently verify formulas and denominators, document grading versions and exceptions, and confirm unresolved operational rules with authoritative council evidence. No domain schema or migration should be generated yet.


## 10. Phase 1 workbook-role and source-to-report findings — 2026-12-03

A second read-only inspection was performed against the original workbook bytes. The inventory below records structure and formula behaviour only; learner names and marks are intentionally excluded.

### 10.1 Source workbook ↔ Grade 6 PDF

- The source workbook has one worksheet named `SCHOOL`, 125 rows × 27 columns, 778 formulas and 11 merged ranges. It contains 5 learning-area mark columns, corresponding performance-level columns, a total out of 500, an overall performance label and a rank.
- The workbook title identifies a Grade 6 Term 2 2026 assessment. Its learner-level performance formulas use a four-level sequence with boundaries at 75, 49 and 25 (the lowest band covers 24 and below). Its overall total formula uses four named bands with boundaries visible at 371, 195 and 120.
- The 38-page Grade 6 PDF is titled as the same Term 2 2026 assessment and uses the same five learning areas, total out of 500, performance labels and rank.
- A privacy-preserving internal name-key comparison found all 88 non-empty source learner-name entries represented in the PDF text. This supports that the source workbook is a school subset of the PDF cohort; it does not by itself validate every score, formula, rank or aggregate.
- The source workbook contains 87 rows with five numeric learning-area values and one additional non-empty learner-name row without a complete five-mark tuple. This is a concrete exception to investigate: determine whether the row is an intentional incomplete record, a blank/placeholder, a withdrawn learner or a data-quality error. Do not infer the correct treatment.

### 10.2 Consolidated workbook is not yet reconciled to those artefacts

- `COMBINED RESULT 2026.xlsx` has 63 visible worksheets, 12,151 rows, 306,528 populated cells, 125,937 formulas and 828 merged ranges.
- The 63 tabs structurally group into 32 `STUDENT NAME` result-layout tabs, 18 `LEARNERS NAME` result-layout tabs, one alternate `NAMES` layout, eight combined/filter extracts, two analysis/ranking extracts and two other tabs (one is a one-cell `Table1` placeholder).
- The repeated result layouts use nine learning-area columns and a total out of 900. Their performance formulas include an eight-level sequence (90, 75, 58, 41, 31, 21, 11 and 10); overall total formulas include eight named bands.
- This differs materially from the five-learning-area, 500-point Grade 6 source workbook and PDF. The consolidated workbook also contains Grade 9-labelled tabs and different worksheet layouts. The files therefore cannot yet be treated as one proven source → master → report chain. They may represent a different assessment/configuration, a different grade, a different reporting cycle, or a mixed workbook with multiple assessment populations.
- No assumption should be made that the 63 tabs are 63 school submissions. The eight combined/filter tabs and two analysis/ranking tabs are derived views, not independent sources. The role of each remaining tab still requires explicit mapping.
- The exact title/date/assessment scope, school/grade membership and transformation relationship of the consolidated workbook must be established before using its formula thresholds as rules for the Grade 6 PDF.

### 10.3 Formula and layout observations

- Source workbook per-learning-area formulas map numeric percentages to four levels; the total formula maps the 500-point aggregate into four named bands. The rank formula references a bounded row range in the same worksheet.
- The consolidated workbook repeats formulas across nine learning areas, uses total maximum 900, and has separate formula families for learning-area levels and total bands. The workbook contains `IF`, `SUM`, `RANK`, `COUNTIF` and `AVERAGE` families; analysis tabs also contain manually structured ranking extracts.
- Formula presence is not proof of formula correctness. Cached values, blank handling, boundary inclusivity, rank population, tie handling and aggregate denominators still need independent verification.
- Several source and consolidated layouts use merged headings and multi-row headers. Some sheets differ in column placement and header wording. A parser must inspect worksheet-level structure and use a reviewed mapping rather than infer a universal column layout.

### 10.4 Required evidence follow-up

1. Obtain the council's confirmation of whether `COMBINED RESULT 2026.xlsx` belongs to the same Term 2 2026 Grade 6 assessment, or identify its exact assessment/grade/period.
2. Classify all 63 tabs by source/derived role, grade, school/cluster, population and relationship to the eight combined/filter and two analysis tabs.
3. Find the corresponding five-learning-area consolidated workbook (if separate) or the source workbook set that feeds the nine-learning-area, 900-point master.
4. Reconcile a sample of anonymised learner records and all school-level totals from source to master to PDF; then verify complete counts and aggregate figures.
5. Independently recalculate source and report totals, performance bands, ranking population/ties, averages, denominators, pass definitions and learning-area distributions.
6. Resolve the incomplete source row and document treatment of zero, missing, exempt, not assessed, withdrawn, duplicate and corrected records using council evidence.

**Status:** Source workbook ↔ Grade 6 PDF is strongly linked by assessment title, structure and learner-record presence; score-level reconciliation remains incomplete. The 63-tab consolidated workbook is structurally inspected but its relationship to that source/PDF is unresolved. Grading remains unresolved across configurations. No domain schema or migration has been created.


## 11. Phase 1 report-version clarification — 2026-12-03

A further Library search located the broader final report `EAST ZONE GRADE 6 AND 9 RESULTS 2 2026 EDITED.pdf` (41 pages), which was not included in the initial three-file comparison.

- The two similarly named `GRADE 6 EAST ZONE COMBINED STUDENTS RESULTS.pdf` and `GRADE 6 EAST ZONE COMBINED STUDENTS RESULTS(1).pdf` are byte-identical (same SHA-256). They are duplicate copies of a 38-page Grade 6 Term 2 2026 learner marklist, not two independent report versions.
- The 41-page Grade 6 and Grade 9 final report contains both learner-level and aggregate reporting. Its later pages include nine-learning-area overall mean and cluster performance tables (total out of 900), plus a Grade 6 gender summary and five-learning-area cluster ranking (total out of 500), followed by category pass percentages and rubric distributions.
- This provides a plausible explanation for the 500-point versus 900-point structures: the final publication combines two grade-specific assessment structures. It does **not** establish that every tab in `COMBINED RESULT 2026.xlsx` is correctly mapped to Grade 6 or Grade 9, nor does it validate the workbook's calculations.
- The consolidated workbook's nine-learning-area, 900-point layout is consistent with the nine-area portion of the broader report. The five-area, 500-point school workbook and 38-page marklist are consistent with the Grade 6 portion.
- Therefore the earlier apparent four-level/eight-level discrepancy must be investigated by grade and output type, not treated as evidence of one universal rubric conflict. Grade 6 source formulas show four learning-area levels; the broader report's Grade 9/900-point section shows eight-level learning-area formulas in the master workbook. The exact authoritative grading scheme and its relationship to the published labels still require council confirmation.

### Revised evidence chain hypothesis (not yet proven)

- Grade 6 school source workbook (five learning areas, maximum 500) → Grade 6 learner marklist/report section (five learning areas, maximum 500).
- Grade 9 school result sheets (nine learning areas, maximum 900) → consolidated workbook grade/cluster/council views → Grade 9 section and aggregate tables in the combined Grade 6 and Grade 9 final report.

This is a working hypothesis supported by matching assessment period, report contents and structural signatures. Complete tab-to-grade mapping, learner-level score reconciliation, formula recalculation and aggregate reconciliation remain outstanding. No grading rule or domain schema is approved by this hypothesis.


## 12. Phase 1 — 63-tab role map and Grade 9 reconciliation — 2026-12-03

### 12.1 Worksheet inventory

The 63 visible tabs classify by observed structure and content as follows. Classification is provisional: a tab's name alone is not authoritative evidence of assessment grade or source status.

| Observed role | Count | Tabs / notes |
| --- | ---: | --- |
| Candidate school-result tabs | 45 | 25 cluster-prefixed one-school tabs plus 20 school-named tabs |
| Cluster-level result rollups | 5 | `SISILUMA`, `NAVAKHOLO`, `WELUSINA`, `MUCHESIMA`, `NAMUCHEMBUCHE` |
| Mixed/ambiguous candidate tab | 1 | `MUSABALE 9 6`: 43 candidate rows, two school labels in one cluster |
| Derived combined/filter/analysis outputs | 11 | `ALL COMBINED NEW`, `PRIVATE COMB FINAL`, `ANALYSIS`, `OVERALL BOYS PUB`, `OVERALL BOYS PRV`, `OVERALL BOYS`, `OVERALL GIRLS`, `OVERALL GIRLS PRV`, `OVERALL GIRLS PUB`, `PUBLIC COMBINED`, `ANALYSIS (2)` |
| Placeholder | 1 | `Table1` |
| **Total** | **63** | |

The 25 cluster-prefixed one-school tabs are:
- SISILUMA: `SISILUMA (4)`, `SISILUMA (3)`, `SISILUMA (2)`
- WELUSINA: `WELUSINA (7)`, `WELUSINA (8)`, `WELUSINA (6)`, `WELUSINA (5)`, `WELUSINA (4)`, `WELUSINA (3)`, `WELUSINA (2)`
- NAVAKHOLO: `NAVAKHOLO (6)`, `NAVAKHOLO (4)`, `NAVAKHOLO (5)`, `NAVAKHOLO (2)`, `NAVAKHOLO (3)`
- MUCHESIMA: `MUCHESIMA (6)`, `MUCHESIMA (5)`, `MUCHESIMA (4)`, `MUCHESIMA (3)`, `MUCHESIMA (2)`
- NAMUCHEMBUCHE: `NAMUCHEMBUCHE (6)`, `NAMUCHEMBUCHE (5)`, `NAMUCHEMBUCHE (4)`, `NAMUCHEMBUCHE (3)`, `NAMUCHEMBUCHE (2)`

The 20 school-named one-school tabs are:
`WEREMBA G9`, `SNT JOSEPH MATOYI`, `SIVILIE G9`, `SIYOMBE G9`, `NAVA G9`, `SIKUBALE 6`, `NAULU G9`, `NAMI G 9`, `SIRIGOI G9`, `MUSAGA G9`, `MAKHIMA G9`, `CHEKATA G9`, `EMUHUNI G9`, `CHEBUYUSI MUSLIM G9`, `chebuyusi 9 FRIENDS`, `BUCHANGU G9`, `LUTASO G9`, `simuli 9`, `siyeng 9`, `MUKANGU G9`.

### 12.2 Grade and assessment structure

- The consolidated workbook's candidate, cluster and derived result layouts use nine learning areas and a total maximum of 900.
- The combined final PDF's pages 1–24 contain the nine-learning-area Grade 9 council results. Page 25 starts a separate Grade 6 section; Grade 6 reporting uses five learning areas and a total maximum of 500.
- The separate Grade 6 source workbook and 38-page Grade 6 marklist are consistent with that five-area/500-point structure.
- This establishes a strong structural split between the Grade 9 workbook/report section and the Grade 6 source/report section. It does not prove every workbook tab's grade assignment.
- Caution: `SIKUBALE 6` and `MUSABALE 9 6` contain nine-area/900-point layouts despite their tab names containing “6”. `MUSABALE 9 6` also contains two school labels. Do not infer grade from tab names alone.

### 12.3 Grade 9 master-to-cluster-to-report reconciliation

The `ALL COMBINED NEW` sheet contains 1,402 unique candidate records across 25 schools:
- Public: 1,327
- Private: 75

The five cluster rollup sheets contain:
- NAVAKHOLO: 191
- WELUSINA: 298
- MUCHESIMA: 402
- NAMUCHEMBUCHE: 340
- SISILUMA: 171
- Total: 1,402

These counts and public/private totals match the Grade 9 aggregate tables in the final PDF (page 24). A privacy-preserving composite-key comparison found all 1,402 candidate identities present in both `ALL COMBINED NEW` and the five cluster rollups. Two individual learning-area marks differ between the master and cluster representations (one Maths value and one English value). The affected rows require source-of-truth confirmation before any correction.

The 25 cluster-prefixed one-school tabs contain 1,413 rows representing 1,360 unique candidate keys; those 1,360 keys are all present in the master. Forty-two master candidates are not represented in that one-school-tab set. The tabs also contain repeated rows across copies.

The 20 school-named tabs do not form one reconciled source set: comparisons reveal repeated school identities with exact duplicates, one-mark disagreement, subset relationships and disjoint candidate rosters. Several tabs contain candidate records not found in the 1,402-record master. These may represent alternative extracts, another cohort/version or stale copies; provenance and assessment period must be established before treating them as source submissions.

### 12.4 Formula and missing-mark behaviour

- Nine learning-area performance formulas use the observed eight-level sequence: 90, 75, 58, 41, 31, 21, 11 and 10. Overall total formulas use eight named bands. These are observed workbook rules, not yet confirmed council policy.
- The candidate total formula uses `SUM` across the nine learning-area mark cells. Excel `SUM` ignores blank cells.
- Three public candidate records have one blank learning-area mark (two English blanks and one Maths blank). Their corresponding performance-level formulas still evaluate the blank reference against the `<=10` condition and return level `1`. The total formula simultaneously omits the blank from the sum. This creates a concrete risk: an unentered mark can be represented as a lowest-level result while reducing the total, rather than being flagged as missing.
- The workbook's subject averages omit blank marks from the subject-specific average denominator, while the candidate total sums the available marks. The intended treatment of incomplete candidates and denominators must be confirmed.
- Ranking formulas use worksheet-specific ranges (for example, the full combined sheet's rank range and separate cluster/school ranges). The report's ranking population and tie treatment need explicit validation against the intended policy.

### 12.5 Aggregate discrepancy requiring council confirmation

Recalculation from the 1,402 records in `ALL COMBINED NEW` gives an overall mean candidate total of **364.96 / 900** (sum of candidate totals divided by 1,402). Category means are Public **345.96** and Private **701.11**.

The final PDF's page 24 aggregate table reports:
- Public mean total: 345.96
- Private mean total: 701.11
- Overall TOTAL mean total: 345.96

The published TOTAL value exactly repeats the Public mean. The workbook-derived weighted overall mean is 364.96. This is a likely report aggregation/copy-forward defect, but the intended council calculation and the final approved source must be confirmed before calling it an error in policy. The overall learning-area averages broadly reconcile to the workbook; the Maths mean differs slightly (32.13 in the PDF versus 32.15 from the workbook values).

### 12.6 Phase 1 decisions still not made

1. Confirm which of the 20 school-named tabs are valid source submissions, alternative versions or stale/other-assessment extracts.
2. Resolve the 42 master candidates not represented in the 25 cluster-prefixed one-school tabs.
3. Resolve the two Maths/English mark differences between cluster and master copies.
4. Confirm the three incomplete candidate records and the council's missing-mark policy.
5. Confirm the overall mean-total calculation and correct the report output only after source approval.
6. Confirm grade assignment for tabs with ambiguous “6” labels and the mixed-school `MUSABALE 9 6` tab.
7. Verify rank populations and tie handling, formula boundary inclusivity and cached formula values.
8. Obtain authoritative grade-specific learning-area and rubric definitions, effective dates and assessment identifiers.

**Status:** Grade 9 master ↔ cluster rollup candidate identity and population counts reconcile exactly (1,402), with two mark-level differences. Grade 9 master ↔ published aggregate report has a material overall-total mean discrepancy. School-tab provenance is not yet fully reconciled. Grade 6 remains a separate five-area/500-point workflow. No domain schema or migrations have been created.

## 13. Phase 1 — final-report internal population reconciliation — 2026-12-03

A page-level audit of the 41-page combined Grade 6 and Grade 9 final report identified an additional internal population inconsistency. This is separate from the previously recorded overall-mean calculation discrepancy.

### 13.1 Three different Grade 9 population totals appear in one report

- Page 24's overall table reports 1,402 candidates: 1,327 public and 75 private. Its five cluster counts (191, 298, 402, 340 and 171) also sum to 1,402.
- Page 41's category table reports 1,301 public and 105 private, which sum to 1,406.
- Page 41's cluster performance-level table reports five cluster counts (164, 278, 385, 203 and 375), which sum to 1,405. Its performance-level counts (48, 572, 718 and 67) also sum to 1,405.
- Page 41's cluster counts differ from the page 24 cluster counts for every cluster. The public/private split also differs materially between the two pages.
- The three reported totals are therefore not mutually consistent: 1,402, 1,405 and 1,406. The report title and assessment period are the same, but the evidence does not establish whether page 41 is stale, uses a different inclusion rule, or reflects a separate processing snapshot. Do not silently select one population as authoritative.

### 13.2 Grade 9 aggregate figures remain unresolved

- The 1,402-record ALL COMBINED NEW population and page 24 cluster totals reconcile by count and candidate identity, subject to two mark-level differences already recorded.
- Recalculation of the 1,402 candidate totals gives a mean of 364.96/900. Page 24 reports 345.96 for TOTAL, exactly repeating the public mean. This is still a likely output defect, not an approved policy conclusion.
- Because page 41's population differs, its rubric distribution and pass-rate figures must not be joined to the 1,402-record master without a source/version explanation.

### 13.3 Evidence inventory and curriculum reference

- A recursive Library inventory filtered to spreadsheets returned two original Excel workbooks: CHEBUYUSI MUSLIM 6.xlsx and COMBINED RESULT 2026.xlsx. It also returned a generated curriculum source-review CSV, whose entries remain marked REVIEW_REQUIRED; it is not an authoritative council rulebook.
- KICD's official catalogue separates Grade 6 under Upper Primary and Grade 9 under Junior School. The council report's five Grade 6 and nine Grade 9 result columns are assessment/report groupings; they must be mapped explicitly to the applicable curriculum designs and council assessment configuration rather than treated as a complete curriculum catalogue.
- Official reference pages: [KICD Upper Primary Designs](https://kicd.ac.ke/cbc-materials/curriculum-designs/upper-primary-designs/) and [KICD Junior School Designs](https://kicd.ac.ke/cbc-materials/curriculum-designs/junior-school-designs/).

### 13.4 Phase 1 follow-up

1. Ask the council to identify the approved report population and explain the page 24/page 41 differences (1,402 vs 1,405 vs 1,406), including any late additions, exclusions, duplicate handling or category reclassification.
2. Identify the exact source workbook/version and extraction date used to produce page 41.
3. Confirm whether page 41's rubric/pass distribution uses the same candidate population and assessment version as page 24.
4. Continue Grade 9 school-tab provenance work, the 42-candidate source gap and the two mark-level differences.
5. Complete Grade 6 score-level reconciliation and resolve the incomplete source row.
6. Obtain the council-approved grade-specific learning-area mapping, grading rules, missing-mark treatment, rank population and report sign-off/version evidence.

**Status:** The page 24 Grade 9 master/cluster reconciliation remains a valid scoped finding, but it does not reconcile the whole published report. The report itself contains a second population inconsistency on page 41. Phase 1 remains open; no domain schema or migrations have been created.
## 14. Phase 1 — Grade 6 school-source to published-marklist score reconciliation — 2026-12-03

A more complete row-level comparison was performed between CHEBUYUSI MUSLIM 6.xlsx and the 38-page Grade 6 Term 2 2026 published marklist. The comparison used learner-name matching, school context for an ambiguous repeated name, and the five fixed learning-area mark/performance-level pairs, total, overall band and rank.

### 14.1 Score and performance reconciliation

- All 88 non-empty learner records in the school workbook were located in the published Grade 6 marklist.
- All five learning-area marks match for all 88 records when formula-derived values are evaluated.
- All five learning-area performance levels, candidate totals and overall performance bands match for all 88 records.
- One school-workbook mark cell is formula-derived (`AVERAGE`) rather than a literal number. Its cached value is 60 and the corresponding published mark is also 60. The earlier inventory's apparent incomplete five-mark row was therefore a false positive caused by treating a formula cell as missing.
- One learner name occurs twice in the zone PDF under different schools. The matching Chebuyusi Muslim record was disambiguated using the school identity and matches the source workbook; the other same-name record belongs to another school and is not a duplicate of this source record.

### 14.2 Rank scope is intentionally different

- The source workbook's rank formula uses the school worksheet range (rows 6–93), so it ranks within the school cohort.
- The published marklist assigns zone-wide positions. Its rank values are therefore not expected to equal the school workbook's local ranks.
- This is a difference in ranking population, not evidence of a score discrepancy. The product must preserve ranking scope as an explicit report/assessment definition rather than treating rank as an intrinsic learner mark.

### 14.3 Revised Grade 6 evidence status

- Grade 6 source workbook → published Grade 6 marklist is now reconciled for all 88 source learner records across marks, performance levels, totals and overall bands.
- The previous open question about one apparently incomplete source learner row is closed: the cell is a valid formula-derived value with a matching cached result and published mark.
- This reconciliation does not validate the full zone cohort, the council's grading policy beyond the observed workbook/report outputs, the zone-wide rank algorithm, or Grade 6 aggregate statistics.

**Status:** Grade 6 school-source to published-marklist score reconciliation passed for 88/88 records. Grade 9 report population and aggregate discrepancies, Grade 9 school-tab provenance, 42-candidate source gap, two mark-level differences, missing-mark policy, ranking rules and authoritative grading/report approval remain open. No domain schema or migrations have been created.
## 15. Phase 1 — Grade 9 missing-candidate source coverage resolved — 2026-12-03

An exact composite-key reconciliation (learner name, gender, school and cluster) resolves the previously open 42-candidate gap between the master and the 25 cluster-prefixed one-school tabs.

### 15.1 Correction to the provisional worksheet classification

- The tab MUSABALE 9 6 was previously classified as mixed/ambiguous because its row structure appeared to contain two school labels.
- Reinspection shows 42 candidate rows, all assigned to MUSABALE in NAMUCHEMBUCHE, plus a summary row labelled AVERAGE. The summary row is not a candidate and must not be counted as a second school.
- The worksheet is therefore a single-school candidate result tab. Its filename includes both grade numbers, but its nine-learning-area/900-point structure and matching Grade 9 master records support its Grade 9 role. This remains a structural classification, not a substitute for council provenance.

### 15.2 Full master population source coverage

- The 25 cluster-prefixed school tabs contain 1,413 rows representing 1,360 unique composite candidate keys.
- The master contains 1,402 unique composite candidate keys. Forty-two are absent from those 25 tabs.
- All 42 missing composite keys are present in MUSABALE 9 6, with matching school and cluster identity.
- All nine learning-area marks, all nine performance-level values, total and overall band match the master for all 42 candidates.
- The union of the 1,360 unique candidates in the 25 cluster-prefixed tabs and the 42 candidates in MUSABALE 9 6 equals the full 1,402-record master population. No master candidate remains unexplained by these 26 candidate school tabs.

### 15.3 Rank and remaining source caveats

- MUSABALE 9 6 calculates its Z-column position over its own worksheet rows 4–45. Its Z positions therefore differ from the master positions and cannot be treated as zone-wide ranks.
- The two previously identified learning-area mark differences between the master and cluster-tab copies remain unresolved.
- The 20 other school-named tabs still show duplicate, subset, disjoint-roster and/or one-mark-difference relationships. Their assessment period, source status and version provenance remain unconfirmed; they should not be imported as additional canonical submissions without evidence.

**Status:** The 42-candidate master-to-school-tab coverage gap is closed. The 26 candidate school tabs (25 cluster-prefixed tabs plus MUSABALE 9 6) account for all 1,402 master candidates, with 42/42 score/performance/total/band matches in the previously missing tab. Grade 9 master-to-cluster two-mark discrepancy, 20 other school-tab provenance, report population inconsistencies, aggregate mean discrepancy, ranking rules and council approval evidence remain open. No domain schema or migrations have been created.
## 16. Phase 1 — candidate-tab and school-population classification refinement — 2026-12-03

The source-coverage reconciliation also clarifies the school-level structure of the 63-tab workbook.

- The 25 cluster-prefixed one-school tabs represent 24 distinct schools. SIYOMBE appears in two separate tabs (WELUSINA (5) and WELUSINA (7)); the tabs contain repeated rows across the source set, so they must not be counted as two schools.
- MUSABALE 9 6 represents the 25th school in the 1,402-record master population.
- Therefore the 26 candidate school tabs (25 cluster-prefixed tabs plus MUSABALE 9 6) represent 25 distinct schools and cover the full master population.
- The 20 other school-named tabs remain separate, unproven copies/extracts. They are not needed to account for the 1,402 master identities and must not be counted as additional schools or submissions without provenance.
- Updated provisional role map: 46 candidate school-result tabs (25 cluster-prefixed, 20 other school-named, and MUSABALE 9 6), 5 cluster rollups, 11 derived combined/filter/analysis outputs and 1 placeholder = 63 tabs. This is a structural classification, not proof of each tab's submission authority.

## 17. Phase 1 — triangulation of the two Grade 9 mark differences — 2026-12-03

The two previously identified master-to-cluster mark differences were traced to their corresponding candidate rows and compared with other workbook copies. Learner identifiers are intentionally omitted here.

- Difference A: the master has a blank English mark while the cluster-prefixed school tab has numeric zero. The candidate total is unchanged because both the blank and zero contribute zero to SUM. These values are not semantically interchangeable; the council's missing-versus-zero treatment must be confirmed. No independent school-named copy of this candidate was found in the inspected tabs.
- Difference B: the master English cell contains the text value '30-' rather than numeric 30. The cluster-prefixed school tab and the separate LUTASO G9 school-named tab both contain numeric 30. The master total is 330 because SUM ignores the text value; the two other copies total 360. This is corroborating evidence for 30 as the intended numeric mark, but the school-named tab's provenance is unverified, so do not silently overwrite the master.
- The two differences therefore have different causes: one is a blank-versus-zero status issue; the other is a nonnumeric text value versus a numeric mark. Both remain open pending confirmation of the authoritative submitted record/version.

**Status:** Candidate school-tab coverage now accounts for all 1,402 master records across 25 distinct schools. The 42-candidate gap is closed. One mark discrepancy is corroborated by a second school-named copy but remains unapproved; the other requires missing-versus-zero confirmation. The 20 other school-named tabs remain provenance-ambiguous. No domain schema or migrations have been created.
## 18. Phase 1 — correction: Grade 6 and Grade 9 report populations must remain separate — 2026-12-03

**Correction to the interpretation in section 13:** page 24 is part of the Grade 9 results section. Page 25 begins the Grade 6 results section, and pages 38–41 are Grade 6 summaries. Therefore page 41's counts must not be described as alternative Grade 9 population totals or compared directly with the 1,402 Grade 9 candidates on page 24. The earlier cross-page Grade 9 interpretation is superseded by this section.

### 18.1 Grade 6 figures observed in the combined 41-page report

- Pages 38–39 list private-school entry counts totalling 105 and public-school entry counts totalling 1,362. The listed school entries therefore sum to 1,467 (derived arithmetic; not a printed overall total).
- Page 40's gender summary reports 688 boys and 718 girls, totalling 1,406.
- Page 40's cluster-ranking table lists entries of 203, 278, 385, 377 and 165, which sum to 1,408.
- Page 41's category table reports 1,301 public and 105 private, totalling 1,406.
- Page 41's cluster performance-level table lists 164, 278, 385, 203 and 375, which sum to 1,405. Its performance-level counts (48, 572, 718 and 67) also sum to 1,405.
- The page 40 and page 41 cluster counts differ: the Muchesima count differs by 2 and the Sisiluma count by 1. Page 41's cluster total is 3 lower than page 40's cluster-ranking total.

### 18.2 Separate Grade 6 marklist population

- The standalone 38-page Grade 6 marklist explicitly reports a final total of 1,466 candidates. Its final summary reports 1,466 for each learning-area rubric distribution and 1,466 overall; its candidate rank sequence reaches 1,466.
- This differs from the combined report's Grade 6 page 40/41 gender/category total of 1,406 by 60. The combined report's page 38/39 school-entry sum is 1,467, one above the standalone marklist total. The report's cluster tables add further differences (1,408 and 1,405).
- The evidence does not establish whether these are different processing snapshots, inclusion rules, exclusions, late additions, duplicated entries or report errors. Do not select one population as authoritative without council confirmation.

### 18.3 Grade-specific interpretation and evidence chain

- Grade 9 page 24: 1,402 candidates, with its own nine-learning-area/900-point aggregate. This remains the population reconciled to the Grade 9 master and cluster rollups, subject to the two mark-level differences and the published overall-mean issue.
- Grade 6 pages 25–41: five-learning-area/500-point report section. Its internal summary counts are inconsistent as described above.
- Standalone Grade 6 marklist: 1,466 candidates. The Chebuyusi Muslim Grade 6 source workbook's 88 records reconcile exactly to this marklist on all five marks, five performance levels, total and overall band; this does not validate the entire zone population or the combined report's Grade 6 aggregate tables.

### 18.4 Required council confirmation

1. Confirm which Grade 6 population is approved for the published report: standalone marklist 1,466, combined-report school-entry sum 1,467, gender/category total 1,406, or another corrected figure.
2. Explain the page 38–39 school-entry sum versus page 40 gender/category totals.
3. Explain the page 40 cluster-ranking total (1,408) versus page 41 cluster/rubric total (1,405), including the Muchesima and Sisiluma differences.
4. Identify the source workbook versions, cut-off date, candidate inclusion rules and sign-off record for each Grade 6 output.
5. Keep Grade 6 and Grade 9 populations, learning-area structures, scoring and report definitions separate in the requirements and future data model.

**Status:** The earlier section 13 interpretation that treated page 41 as a Grade 9 comparison is superseded. Page 24's 1,402 is Grade 9; page 41's inconsistent totals belong to Grade 6. Grade 6's 88-record school-source reconciliation to the standalone marklist remains valid, while zone-wide Grade 6 population reconciliation is open. No domain schema or migrations have been created.
## 19. Phase 1 — Grade 9 zone-rank formula scope defect — 2026-12-03

A formula audit of the Grade 9 ALL COMBINED NEW master found a distinct rank-scope inconsistency affecting exactly the 42 MUSABALE candidates.

- The master contains 1,402 candidate rows (rows 4–1405). For 1,360 candidates, the ZONE-rank formula references the full total range X$4:X$1405.
- For the 42 MUSABALE candidates, the ZONE-rank formula instead references X$4:X$1330, a 1,327-row range. It excludes 75 rows from the master population.
- All 42 stored rank values match recalculation over that truncated 1,327-row range. Recalculation over the full 1,402-candidate range changes every one of the 42 ranks; the rank shifts range from 18 to 69 positions.
- The source MUSABALE 9 6 worksheet itself ranks within its own 42 rows (X$4:X$45). When incorporated into the master, its ZONE-rank formulas were not updated to the same full-cohort range used by the other 1,360 candidates.

**Interpretation:** This is a confirmed formula-scope inconsistency. If the ZONE column is intended to rank the entire 1,402-candidate Grade 9 cohort, the 42 MUSABALE rank values are wrong relative to the master population. Do not silently edit the source workbook or declare the corrected ranks official; confirm the intended ranking population, tie method and publication policy with the council.

**System implication:** Rank must be calculated from an explicitly configured candidate population and report version, not imported as an unquestioned source field. Keep school rank and zone/council rank as separate, labelled outputs with testable population definitions.

**Status:** All 42 MUSABALE marks, performance levels, totals and bands match the master; their ZONE ranks do not. This rank defect is added to the Phase 1 council-confirmation list. No domain schema or migrations have been created.
## 20. Phase 1 — quantitative audit of the 20 other school-named tabs — 2026-12-03

The 20 school-named tabs (excluding the separately reconciled MUSABALE 9 6 tab) were re-audited using candidate rows, school context and the canonical nine-mark column positions. They are not a coherent, authoritative second submission set.

- The 20 tabs contain 1,249 candidate rows and 1,243 unique learner-name/gender pairs; six name/gender pairs repeat across tabs.
- Seventeen tabs contain 1,048 candidate identities that are also present in the 1,402-record master. Their nine score values in the canonical data-column order match the master for 1,047 records; the only mark-level difference is the previously recorded LUTASO English value (master text '30-' versus numeric 30 in the school tab and cluster copy).
- Three tabs contain 195 candidate records with no matching master learner-name/gender key: SIKUBALE 6 (65), EMUHUNI G9 (47) and BUCHANGU G9 (83). These rosters are disjoint from the master; their assessment period, grade and submission status are unknown.
- Performance-level cells in the overlapping school-named tabs contain several differences across four tabs, including blank and non-level numeric values. These columns should not be trusted as authoritative grading outputs without formula and source validation.
- Two tabs (SIVILIE G9 and simuli 9) label the learning areas in a different order from the actual score data columns. Their raw score values align with the master's canonical column order, not the visible header order. Importing by header position alone would mis-map learning areas.
- SIKUBALE 6 has its school/gender header labels swapped relative to the actual data values and is one of the disjoint rosters.

**Interpretation:** These 20 tabs likely represent alternate extracts, prior/other cohort data, or copies with inconsistent layouts, but the evidence cannot establish which. Do not auto-import them, treat them as canonical school submissions, or use their performance-level/rank columns as policy evidence until the council supplies provenance and confirms the applicable assessment period.

**Status:** The 26 candidate school tabs already identified cover all 1,402 master candidates. The 20 other school-named tabs add no necessary master coverage and contain 195 additional unmatched candidate rows, six repeated name/gender pairs, header-order anomalies and derived-level inconsistencies. Provenance remains a council-confirmation gate.
## 21. Phase 1 closure and Phase 2 baseline adoption — 2026-12-03

The user confirmed that the currently available files are the complete evidence set and instructed the project to proceed using the recommended solutions. Phase 1 is therefore closed as an evidence-availability gate, not as proof that every historical discrepancy has been resolved.

### Adopted implementation defaults

- Preserve source files and original cell values; all corrections are explicit, attributed and revisioned.
- Distinguish RECORDED (including zero), MISSING, EXEMPT, NOT_ASSESSED and INVALID. Never coerce blank to zero or parse malformed text such as 30- automatically.
- Use candidate-level rosters as the population source for calculations. Recompute summaries and means from validated records and show denominators/exclusions.
- Use the 1,402-record Grade 9 master as a provisional historical cohort baseline, with two unresolved mark exceptions retained as review cases. Discard imported ranks as canonical; calculate ranks from explicit population definitions.
- Use the standalone Grade 6 marklist's 1,466 candidate rows as the provisional historical roster baseline. Do not adopt conflicting combined-report summary counts as authoritative.
- Exclude the 20 provenance-ambiguous school-named tabs from canonical imports; retain them as quarantined reference evidence.
- Use configurable, versioned Grade 6/Grade 9 learning-area, scoring and rubric definitions. Historical rubric outputs are source evidence, not approved policy.
- Default rank tie handling to standard competition ranking (1, 1, 3), configurable per report. Ranking scopes are explicit and separate.
- Publish immutable report snapshots; corrections create a new revision/publication version.

### Phase 1 status

**Closed with limitations.** The available workbooks and reports have been inventoried and the material source-to-report comparisons documented. The remaining historical conflicts cannot be resolved from the available files. They are preserved as data-quality exceptions and do not block the design of a safe intake, validation and reporting system.

### Phase 2 requirements baseline

Created [Phase 2 Requirements & Provisional Business Rules](../requirements/2026-12-03-phase-2-requirements-and-provisional-rules.md). This document defines scope, domain concepts, result-state semantics, historical baselines, import workflow, assessment lifecycle, permissions/audit, reporting, non-functional requirements and first vertical-slice acceptance criteria.

**Next phase:** review the conceptual domain model and tenancy/authorization boundaries, then prepare the logical relational model and migration design. Do not create or apply domain migrations until that design has been reviewed and the implementation gates in this plan are satisfied.
## 22. Phase 3 — conceptual domain model drafted — 2026-12-03

Created [Conceptual Domain Model & Tenancy Design](../architecture/2026-12-03-conceptual-domain-model.md). It defines bounded contexts, core entities, relationships, tenant isolation, critical invariants, revision/publication semantics and the decisions that remain for logical design.

Key architecture choices in the conceptual model:
- Modular monolith boundaries; no microservices or extra infrastructure.
- Supabase Auth remains identity provider; Aiven PostgreSQL remains the application source of truth.
- Council-owned assessment data is separated from school identity and school participation through explicit relationships.
- Candidate identity is stable, while assessment participation snapshots school, grade and stream context.
- Source files, imports, result revisions and published snapshots are separate concepts.
- All access is enforced server-side by scoped membership and capability checks.

**Status:** Conceptual model drafted; not yet a physical Prisma schema. Next deliverable is the logical relational model, uniqueness/constraint catalogue and permission matrix. No migrations or database writes have been made.
## 23. Phase 3 — logical relational model and access matrix drafted — 2026-12-03

Created [Logical Relational Model & Permission Matrix](../architecture/2026-12-03-logical-data-model-and-permissions.md). It defines the proposed table catalogue, key constraints, index/query paths, scoped permission matrix, separation-of-duties defaults and transaction boundaries for import, submission, verification and publication.

**Status:** Logical design drafted; no Prisma domain models, SQL migrations or database writes have been made. The next gate is a consistency review of the conceptual and logical models, followed by a physical Prisma schema proposal. Database backup/restore and migration rollback readiness must be established before applying the first migration.

## 24. Phase 3 — physical PostgreSQL design drafted — 2026-12-03

Created [Physical PostgreSQL Design](../architecture/2026-12-03-physical-database-design.md). The proposal maps the logical entities to PostgreSQL 18.7 types, UUID keys, timestamp and numeric conventions, enum-backed state, tenancy constraints, mark-state checks, indexes, deletion/retention controls, Prisma-versus-SQL migration responsibilities, and backup/restore and migration gates.

The consistency pass makes several physical constraints explicit:
- Council ownership of an assessment and council-school affiliation must be enforced with composite foreign keys, not application checks alone.
- Assessment-school-grade, candidate-grade and result-learning-area relationships must prove they belong to the same assessment/grade.
- Membership scope and mark-state/value combinations require PostgreSQL CHECK constraints.
- Effective-dated geography/enrolment overlaps and immutable historical records require PostgreSQL-specific constraints/triggers or controlled transaction paths.
- Prisma owns ordinary relational structure; reviewed SQL migrations own PostgreSQL-specific checks, partial indexes, exclusion constraints and triggers that Prisma cannot represent.

**Status:** Physical database design proposal committed and readback-verified. CI run 47106167979 was in progress at the time of this update; its result must be checked before claiming green. No Prisma domain models, migrations, tables, or database writes have been created. No production migration is authorized by this design step.

**Next gate:** resolve the open physical decisions (identifier normalization, mark precision, retention, RLS suitability with Hyperdrive, and cross-grade composite FK implementation), then implement and validate the Prisma schema and SQL constraints against a disposable PostgreSQL 18.7 database. Verify backup/restore before any migration against the existing Aiven service.


## 25. Phase 3 — executable physical schema and PostgreSQL constraints implemented — 2026-12-03

Created the executable Prisma domain schema in `prisma/schema.prisma` (54 models, 16 mapped enums), reviewed PostgreSQL-specific integrity rules in `prisma/migrations/0002_physical_constraints/migration.sql`, and documented the safe migration workflow in `prisma/migrations/README.md`.

Resolved implementation defaults:
- Learner identifiers are preserved verbatim and uniquely indexed by a canonical uppercase, whitespace-stripped representation. Collisions require explicit identity review; no automatic merges.
- School official codes use the same canonical normalization while allowing absent codes.
- Marks use `numeric(8,3)`, totals `numeric(10,3)`, and aggregate values `numeric(18,6)` for exact arithmetic. Display rounding is versioned calculation/report behaviour.
- Retention periods are not invented; retention/anonymisation requires an approved council policy. Operational evidence is protected from routine hard deletion.
- RLS is deferred until transaction-local tenant context is proven safe with Hyperdrive pooling. No direct browser-to-database access; server-side authorization and relational constraints remain mandatory.
- Geography/enrolment overlap checks use triggers without a `btree_gist` extension. Concurrent writes must use transaction-scoped advisory locks or SERIALIZABLE isolation.

CI run [47109003760](https://github.com/poptramark-eng/school/actions/runs/47109003760) passed Prisma generation, security audit, lint, Worker binding generation, typecheck, tests and production build for the executable schema. A subsequent SQL cleanup removed a duplicate FK definition already represented in Prisma. The PostgreSQL-specific SQL has not yet been executed against PostgreSQL.

**Status:** Prisma domain schema and SQL constraints committed. Baseline migration has not been generated or applied. No production schema/data changed.

**Next gate:** generate/review baseline migration; run baseline plus SQL on disposable PostgreSQL 18.7; test invalid tenant/grade references, mark-state/value constraints, maximum marks, revision/snapshot immutability, cross-participation result writes and concurrent overlap attempts; verify backup/restore before any Aiven migration.


## 26. Phase 3 — disposable PostgreSQL 18.7 migration and recovery validation passed — 2026-12-03

**Implementation**
- Added a dedicated GitHub Actions job using a disposable `postgres:18.7` service container.
- Generated and committed the Prisma baseline migration: `prisma/migrations/0001_initial/migration.sql`.
- Committed the PostgreSQL-specific integrity migration: `prisma/migrations/0002_physical_constraints/migration.sql`.
- Added integration SQL fixtures and a two-connection concurrency test for geography and enrolment overlaps.
- Added a successful-only workflow step to persist the generated baseline after all validation gates pass.

**Verified in CI run [47112787842](https://github.com/poptramark-eng/school/actions/runs/47112787842):**
- PostgreSQL 18.7 service starts and version is checked.
- Baseline and PostgreSQL-specific migration apply successfully.
- Cross-council, cross-grade and cross-school invalid writes are rejected.
- Zero remains a valid recorded mark; inconsistent mark-state/value pairs and marks above the learning-area maximum are rejected.
- Submitted revision and published snapshot mutations are rejected.
- Concurrent overlapping geography and learner enrolment writes cannot both commit.
- Both migrations replay cleanly into a second empty database with normalized schema comparison.
- A custom-format backup restores into a third database; schema and selected table counts match.

**Scope boundary:** all databases in this job are ephemeral GitHub Actions service databases. The existing Aiven database, Hyperdrive and deployed Worker were not used or modified. No production migration was run.

**Next gate:** production readiness review remains separate: target-specific Aiven backup/restore, Hyperdrive TLS/connection verification, deployment/rollback plan, and explicit approval before any production migration.
