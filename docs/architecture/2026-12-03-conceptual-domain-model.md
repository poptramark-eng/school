# Softflix Assessment Platform — Conceptual Domain Model & Tenancy Design

**Date:** 2026-12-03  
**Status:** Design proposal derived from accepted Phase 2 requirements; no physical schema or migration created  
**Repository:** `poptramark-eng/school`  
**Requirements baseline:** [Phase 2 Requirements & Provisional Business Rules](./2026-12-03-phase-2-requirements-and-provisional-rules.md)

## 1. Design objectives

The model must support a school participating in multiple councils, assessments owned by exactly one council, candidate participation scoped to a particular assessment and school, grade-specific learning-area configurations, immutable import provenance, explicit mark states, reviewable revisions and reproducible reports.

The canonical application data store remains Aiven PostgreSQL. Supabase Auth provides authentication only; its user UUID is stored as an external identity reference. There are no cross-database foreign keys.

## 2. Bounded contexts

1. **Identity and access:** application user profile, memberships, role assignments, scoped capabilities and platform administration.
2. **Organisation and geography:** councils, schools, council-school participation relationship and official geographic hierarchy.
3. **Assessment configuration:** assessment lifecycle, grades, participating schools, learning areas, mark maximums and versioned grading/ranking/report definitions.
4. **Candidate registry:** stable learner identity and school enrolment/association history.
5. **Intake and validation:** private source files, import profiles, import batches, row/cell provenance, staging records and validation issues.
6. **Assessment operations:** school participation, submissions, candidate result revisions, verification and publication readiness.
7. **Reporting and publication:** report definitions, runs, immutable snapshots, generated exports and approval history.
8. **Audit and operations:** append-only audit events and operational processing status.

These are logical boundaries within a modular monolith, not separate microservices.

## 3. Conceptual entities and ownership

### Identity and access

- **AppUser:** internal profile linked to one Supabase Auth UUID. Authentication credentials remain in Supabase.
- **Role:** named application responsibility such as Platform Admin, Council Admin, Assessment Coordinator, Data Entry Officer, Verification Officer, School Admin or Report Viewer.
- **Membership:** associates a user with a scope such as platform, council or school.
- **MembershipRole / CapabilityGrant:** assigns roles/capabilities to a membership and may further scope them to an assessment, geography or assigned school.
- **Access policy:** server-side policy layer resolves whether a principal can perform an action on a resource. Role names alone do not grant global access.

### Organisation and geography

- **Council:** owns assessments and council-level settings.
- **School:** independent institution.
- **CouncilSchool:** relationship between council and school, with participation/affiliation status and effective dates. Unique per council-school pair.
- **Region, County, Subcounty, Zone, Cluster:** controlled geographic reference entities, linked in a validated hierarchy.
- **SchoolGeographyHistory:** effective-dated school geography assignment; assessment participation captures a geography snapshot so later boundary changes do not rewrite historical reports.

### Assessment configuration

- **Assessment:** belongs to exactly one Council; has period, title, lifecycle state, dates and publication policy.
- **AssessmentGrade:** grade(s) included in an assessment, with grade-specific configuration.
- **AssessmentSchool:** school invited/selected to participate, acceptance/status, expected grade/streams and submission requirements.
- **AssessmentLearningArea:** assessment-grade-specific learning-area definition, stable code, display name, order, maximum mark and required/optional status.
- **RubricVersion:** effective-dated version of performance bands and boundaries; attached explicitly to assessment configuration.
- **CalculationDefinitionVersion:** versioned total, average, completeness and rounding rules.
- **RankingDefinitionVersion:** population scope, eligibility, sort direction and tie method.
- **ReportTemplateVersion:** layout and narrative structure, independent from underlying marks.

### Candidate registry and participation

- **Learner:** stable system-wide learner identity; unique learner identifier; no self-service account in the initial release.
- **SchoolEnrolment:** effective-dated association of a learner with a school. Transfers create a new enrolment period; historical assessment records retain their school snapshot.
- **AssessmentCandidate:** candidate's participation in one assessment at one school and grade, with stream and candidate/assessment number snapshots. Unique within assessment by the configured identity rules.
- **CandidateIdentityReview:** manual resolution record for ambiguous or duplicate learner identities; no fuzzy auto-merge.

### Intake, staging and validation

- **SourceFile:** immutable private uploaded file, checksum, size, content type, uploader, received time and declared scope.
- **ImportProfileVersion:** versioned workbook layout mapping (sheet/header/cell mapping, formula handling, expected learning areas and identity columns).
- **ImportBatch:** one processing attempt using a source file and profile version; status and idempotency key.
- **ImportSheet:** worksheet inventory and visibility/structure metadata.
- **ImportRow:** source row number, sheet, row classification and parsed identity/context.
- **ImportCellValue:** source cell coordinate, raw value/type, formula text and cached value where available, plus mapped target field.
- **StagedResult:** normalized candidate/learning-area result and explicit mark state, linked to source row/cell provenance.
- **ValidationIssue:** severity, rule code, message, affected row/cell/entity, resolution status and resolution audit.
- **ImportCommit:** atomic promotion record linking the batch to the created submission revision.

### Assessment operations and revisions

- **AssessmentSubmission:** one school's submission for an assessment participation; current state and current revision pointer.
- **SubmissionRevision:** immutable numbered revision with submitted-by/time, source import batches and revision reason.
- **CandidateResultRevision:** candidate-level result set within a submission revision.
- **LearningAreaResult:** one learning-area result with mark state, numeric value only when RECORDED, and provenance reference.
- **VerificationReview:** reviewer decision, findings, reason, timestamp and target revision.
- **CorrectionRequest:** explicit return-for-correction record with issue list, deadline and status.
- **PublicationApproval:** authorisation record for a specific candidate dataset/report version.

### Reporting and publication

- **ReportDefinitionVersion:** report type, population filters, dimensions, formulas, completeness rules, ranking scope/tie method and output template version.
- **ReportRun:** execution metadata, source assessment revision set, calculation versions, status and generated timestamp.
- **PublishedSnapshot:** immutable snapshot identifier and source revision manifest used for publication.
- **SnapshotCandidateResult / SnapshotAggregate:** materialised, reproducible report data for the selected snapshot. Derived output is never the canonical source mark.
- **ReportArtifact:** private PDF/Excel export, checksum, format, storage key and report-run reference.
- **ReportNarrativeRevision:** editable narrative text/version, separate from calculated figures.
- **Publication:** released report version, approval, release time, audience/scope and supersedes reference.

### Audit

- **AuditEvent:** append-only record of actor, action, resource type/id, scope, timestamp, correlation id, reason and before/after references. Sensitive values are not copied into diagnostic logs.

## 4. Core relationships

```mermaid
erDiagram
  COUNCIL ||--o{ ASSESSMENT : owns
  COUNCIL ||--o{ COUNCIL_SCHOOL : affiliates
  SCHOOL ||--o{ COUNCIL_SCHOOL : participates
  SCHOOL ||--o{ SCHOOL_ENROLMENT : has
  LEARNER ||--o{ SCHOOL_ENROLMENT : enrols
  ASSESSMENT ||--o{ ASSESSMENT_GRADE : configures
  ASSESSMENT ||--o{ ASSESSMENT_SCHOOL : includes
  SCHOOL ||--o{ ASSESSMENT_SCHOOL : joins
  ASSESSMENT_GRADE ||--o{ ASSESSMENT_LEARNING_AREA : defines
  ASSESSMENT_SCHOOL ||--o{ ASSESSMENT_SUBMISSION : receives
  LEARNER ||--o{ ASSESSMENT_CANDIDATE : enters
  ASSESSMENT_SCHOOL ||--o{ ASSESSMENT_CANDIDATE : scopes
  ASSESSMENT_CANDIDATE ||--o{ SUBMISSION_REVISION : revises
  ASSESSMENT_SUBMISSION ||--o{ SUBMISSION_REVISION : contains
  SUBMISSION_REVISION ||--o{ LEARNING_AREA_RESULT : stores
  ASSESSMENT_LEARNING_AREA ||--o{ LEARNING_AREA_RESULT : measures
  SOURCE_FILE ||--o{ IMPORT_BATCH : processed_as
  IMPORT_BATCH ||--o{ IMPORT_ROW : parses
  IMPORT_ROW ||--o{ IMPORT_CELL_VALUE : contains
  IMPORT_BATCH ||--o{ VALIDATION_ISSUE : reports
  IMPORT_BATCH ||--o| IMPORT_COMMIT : promotes
  SUBMISSION_REVISION ||--o{ VERIFICATION_REVIEW : reviewed
  REPORT_DEFINITION_VERSION ||--o{ REPORT_RUN : executes
  REPORT_RUN ||--|| PUBLISHED_SNAPSHOT : freezes
  PUBLISHED_SNAPSHOT ||--o{ REPORT_ARTIFACT : renders
  APP_USER ||--o{ MEMBERSHIP : holds
  MEMBERSHIP ||--o{ MEMBERSHIP_ROLE : grants
```

The diagram is conceptual. A later logical model must refine cardinalities, composite uniqueness, foreign keys and the exact result-revision shape.

## 5. Tenant and authorization boundaries

- Council-owned resources always carry a council ownership path. A request must resolve an authorised council membership before reading or mutating them.
- School records are not globally visible to council members merely because they know a school ID. Access is granted through council-school affiliation and assessment participation.
- A school user can access only the school memberships and assessment submissions explicitly assigned to them.
- A user serving multiple councils must select or resolve the active council context; every query and mutation is scoped server-side.
- Platform administrators have a separate platform-level grant. This is not inherited by council roles.
- Report access is scoped to the publication audience and report dimensions; exports use the same authorization checks as on-screen views.
- File downloads are issued only after authorization and use short-lived private access paths. Object keys are never treated as authorization.
- Never rely on client-side filters, route parameters or hidden UI controls for tenant isolation.

## 6. Critical invariants to encode in logical design

1. An assessment belongs to one council only.
2. A school may affiliate with multiple councils, but each council-school pair is unique.
3. An assessment-school participation is unique within an assessment.
4. An assessment candidate belongs to one assessment participation, one school and one grade.
5. A learner can have historical enrolments at multiple schools, but assessment participation snapshots the school/grade/stream used at the time.
6. A result references a learning area configured for the same assessment and grade as its candidate.
7. RECORDED requires a numeric mark within the configured range; non-RECORDED states have no numeric mark.
8. MISSING, EXEMPT, NOT_ASSESSED and INVALID cannot be collapsed into zero.
9. Published snapshots and source files are immutable.
10. A submission revision is immutable after submission; corrections create a new revision.
11. Only authorised transitions can change assessment/submission/publication state.
12. A report run identifies exact source revisions and calculation/template versions.
13. Duplicate candidate identity resolution is explicit and auditable.
14. Import commits are atomic and idempotent.
15. No school/council data is exposed outside the request principal's authorised scope.

## 7. Revision and publication model

- Source file receipt is immutable.
- Each import attempt is a new ImportBatch; retrying the same file/profile/scope uses an idempotency key and cannot duplicate committed results.
- Staging can be corrected before commit, but every correction records original value, corrected value, actor, time and reason.
- A committed submission revision is immutable. A subsequent correction creates revision N+1 and records which earlier revision it supersedes.
- Verification decisions reference a specific revision. A change after verification invalidates or requires re-evaluation of the previous approval.
- Publication approval references exact assessment revision(s), report definition, rubric/calculation/ranking versions and candidate population.
- Publication creates an immutable snapshot. Later corrections create a new publication version; the old version remains accessible according to retention policy.

## 8. Decisions deliberately deferred until logical design

- Exact physical table decomposition for candidate results and revisions.
- Whether a small set of controlled lookup entities are global or council-owned.
- Fine-grained permission storage representation (role-permission matrix versus capability grants).
- Exact database constraints/indexes and transaction implementation.
- Source-cell retention granularity and file retention period.
- Snapshot materialisation strategy and report artifact retention.
- Whether geography is a globally managed reference dataset or council-scoped with a shared canonical catalogue.

These choices should be resolved in the logical model with query patterns, integrity constraints and cost considered. No additional infrastructure is justified.

## 9. Design review checklist

Before a physical Prisma schema is written:
- Verify every relationship against Phase 2 requirements.
- Prove council/school isolation with negative access test cases.
- Define uniqueness for learner identity, school enrolment and assessment candidate participation.
- Define the exact revision strategy for submissions and results.
- Define transactional import commit and publication boundaries.
- Define all mark-state constraints and calculation denominators.
- Define historical snapshot reproducibility and report regeneration.
- Define retention, backup, restore and migration rollback.
- Confirm the model does not introduce duplicated identity/auth databases or unneeded services.

**Next:** convert this conceptual model into a logical relational model and authorization matrix, then review before creating the first Prisma domain schema.
