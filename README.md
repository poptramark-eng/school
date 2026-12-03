# Softflix Assessment Platform

A council-centred platform for collecting, validating, consolidating, analysing and reporting school assessment results.

## Product boundary

This application is distinct from CBE Sentinel and SheetBrief. Its first priority is reducing the council's manual work of receiving school workbooks, validating marks, consolidating results and producing reports.

### Initial scope

- Council and school assessment administration.
- Excel import and manual result entry.
- Staging, validation, review and auditable correction workflows.
- Reproducible assessment snapshots and reports.
- Learner, school, learning-area, cluster, zone and council reporting.

PDF ingestion, payments/wallets, Kafka and additional databases are out of scope for the initial implementation.

## Technology

- Next.js App Router and TypeScript (Cloudflare's vinext runtime for Workers, subject to compatibility validation).
- Prisma ORM with PostgreSQL.
- Aiven PostgreSQL as the canonical application database.
- Supabase Auth for identity and Supabase Storage for private source files.
- Cloudflare Workers and the existing Hyperdrive configuration for database connectivity.
- npm with a committed `package-lock.json`; CI uses `npm ci`.

## Local development

Requirements: Node.js 24 LTS (24.11+), npm.

1. Copy `.env.example` to `.env.local`.
2. Fill in the local development values in your private environment file.
3. Install dependencies with `npm ci`.
4. Generate Prisma Client with `npm run db:generate`.
5. After the approved development database migration, run `npm run db:seed:access` to create the `PLATFORM_ADMIN`, `COUNCIL_ADMIN` and `SCHOOL_ADMIN` roles and their permissions.
6. For a controlled first-admin bootstrap only, set `PLATFORM_ADMIN_AUTH_USER_ID`, `PLATFORM_ADMIN_NAME` and `PLATFORM_ADMIN_EMAIL` for an already-existing Supabase Auth identity, then run `npm run db:bootstrap:platform-admin`.
7. Start the app with `npm run dev`.

Both database commands require an explicit `DATABASE_URL` and are never run automatically. The access seed creates role/permission reference data only. The bootstrap command creates the first application profile and platform membership for the supplied existing Supabase Auth UUID; it refuses to replace an existing active platform administrator and records an audit event. It does not create or invite a Supabase Auth user. Keep the bootstrap environment values private to the operator-controlled setup process.

Do not use production credentials or production learner data for local development. The Cloudflare Hyperdrive binding is configured for deployed Workers; local Worker development requires a separate development PostgreSQL connection string.

## Environment variables

See `.env.example` for names and descriptions only. Never commit `.env`, `.env.local`, `.dev.vars`, credentials, tokens or private keys.

- Browser-safe: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Server-only: `SUPABASE_SECRET_KEY` (only if a trusted administrative operation requires it).
- Local-only database CLI connection: `DATABASE_URL`.
- Deployed runtime database connection: Cloudflare `HYPERDRIVE` binding, not a committed connection string.

Use Cloudflare Worker Secrets for private runtime values and GitHub Actions secrets only for CI/CD credentials that are actually needed.

## Current implementation status

### Completed foundation

- Supabase SSR server and browser client helpers.
- Email/password sign-in through a server action and Supabase Auth.
- Server-side sign-out.
- Auth callback exchanges the code for a session and redirects to the authenticated account page.
- Server-side application profile lookup maps Supabase Auth UUIDs to existing AppUser records; no profile is silently created.
- Membership retrieval resolves active platform, council and school contexts with the fail-closed access policy.
- Protected council workspace routes enforce council permissions on the server.
- Protected platform administration workspace enforces `platform.workspace.read` and `platform.users.provision`.
- Explicit first-platform-admin bootstrap maps an existing Supabase Auth UUID to an AppUser and PLATFORM membership; it does not create Supabase Auth identities.
- Platform administrators can provision an existing application identity as a Council Administrator for one active council or a School Administrator for one active school, with audit events written in the same transaction.
- Council administrators can create draft assessments with a selected subset of Grades 1–9; assessment and grade rows plus the audit event are committed atomically.
- Assessment configuration lets authorised council users add manually approved learning areas to each selected grade (max mark 100), set opening/closing date-times in the council timezone, and add active affiliated schools with explicit grade eligibility.
- Configuration changes are audited. A DRAFT can transition to CONFIGURED only after every grade has a learning area, each selected school has at least one grade, every assessment grade is covered by a participating school, and a valid date window is present. CONFIGURED does not open the assessment or send school invitations.
- School administrators can view configured invitations for their own active school and accept or decline once while the assessment remains CONFIGURED and before its scheduled closing time. The response is scoped to the school membership, updates the participation record and writes an audit event atomically.
- School administrators maintain an active school learner register using the globally unique normalized learner identifier. Existing learner identities are reused only when the supplied name matches; overlapping school enrolments are rejected under a transaction-scoped advisory lock. The register intentionally avoids collecting date of birth, gender or guardian data in this workflow.
- For an accepted participation, school administrators can select currently enrolled learners into the grades assigned to that school while the assessment is OPEN and before its deadline. Each learner can be selected once per school participation; optional streams must belong to the same school. Candidate snapshots and audit events are created atomically. Candidate selection locks when draft result intake starts.
- School administrators can enter manual learning-area results for selected candidates. The first save creates one DRAFT submission and revision and initial MISSING rows for every active learning area; each subsequent mark save is permission-gated, revalidated against the server-side configured maximum, and audited. Numeric zero is distinct from MISSING, EXEMPT and NOT_ASSESSED. Required-area completeness is tracked as NOT_STARTED, INCOMPLETE or COMPLETE. Required-area completeness is rechecked server-side before the school can submit. Submission freezes the revision; a returned submission can be corrected by creating a new draft revision copied from the immutable submitted revision, while the assessment remains open and before its deadline.
- School administrators can upload private XLSX workbooks (8 MiB limit) through short-lived signed upload URLs after server-side school/assessment permission and lifecycle checks. Source file metadata, SHA-256, workbook worksheets and upload audit events are recorded.
- Workbook import supports worksheet preview and configurable multi-grade mapping (one worksheet per grade in a batch) of learner identifiers, optional names/grade codes and each configured learning area. Each batch is bounded to 1,000 staged rows and 30,000 result cells. Formula cells use cached values; malformed, encrypted, macro-enabled and externally linked workbooks are rejected.
- Workbook rows are staged separately from school draft results. Learner identity is matched against already-selected candidates; duplicate, unmatched, name/grade mismatch, invalid mark, missing required mark and absent selected-candidate rows become blocking validation issues. Missing selected candidates receive explicit manual correction rows.
- School administrators can resolve learner identity issues and correct staged marks. A batch commits only after every selected learner is matched exactly once and every required result is valid. The commit is serializable and atomic into an empty DRAFT revision; it never overwrites existing manual marks, submits the school revision or publishes results.
- Council administrators can add replacement school-grade coverage before opening. Adding a grade to an already accepted school resets that participation to INVITED so the school must accept the changed scope again; declined and withdrawn participation is never silently reactivated. Council administrators can explicitly open a CONFIGURED assessment only inside its scheduled window, after all required schools accept, all required affiliations and schools remain active, every grade has learning areas and grade coverage is complete. The OPEN transition is permission-gated and audited atomically.
- Idempotent access reference-data seed defines PLATFORM_ADMIN, COUNCIL_ADMIN and SCHOOL_ADMIN roles with their currently implemented permissions.
- Formal, restrained and responsive authentication and workspace styling.
- Prisma domain schema and committed migration history, validated on disposable PostgreSQL 18.7 through Prisma Migrate in CI.
- CI checks the committed baseline against the Prisma schema and does not push generated files to the repository.

### Not yet complete

- Live Supabase Auth identity provisioning/invitation integration; the current platform flow expects an existing Auth UUID.
- Applying the committed migration history and access seed to Aiven. This requires a separate approved migration/recovery step.
- Supabase Auth project configuration and deployed sign-in verification.
- Actual school email notifications, invitation reissue/replacement and later participation changes.
- Assessment closing and lifecycle completion.
- Council-side verification against source workbooks, approval, publication and reporting workflows.
- School affiliation management and broader staff administration workflows.
- Testing against an anonymised representative council workbook; the current parser and mapping tests use synthetic fixtures and do not certify a particular council template.
- Aiven schema migration and access-reference seed remain separate approved operational steps. The new workbook import permission is defined in the seed but has not been applied to Aiven.

Council administrators can review each submitted school revision in the assessment workspace. After the configured closing time, a separately permission-gated council action can move an OPEN assessment to CLOSED_TO_SUBMISSIONS. This closes further school intake without changing participation or submission states; outstanding schools and submissions remain visible for council follow-up. Closure is audited and does not accept, reject, consolidate or publish results. Verification moves SUBMITTED to VERIFIED and records a VerificationReview; explicit acceptance moves VERIFIED to ACCEPTED. A council can return a SUBMITTED or VERIFIED revision for correction only while the assessment remains OPEN and before its closing time. The school starts a new DRAFT revision copied from the returned revision; submitted revisions and their result rows remain immutable. Each transition is permission-gated and audited. ACCEPTED is the state intended for later council consolidation; consolidation and publication are not implemented by this workflow.

The workspace selector, platform administration, council overview, assessment configuration, school workspace and assessment lifecycle actions are protected by server-side application membership and permission checks. A signed-in Supabase identity without an AppUser profile or active membership receives no organisation data. Platform provisioning, council draft creation and assessment configuration are implemented but cannot be exercised against the live Aiven database until the separately approved migration and reference-data seed have been applied.

## Security and release boundaries

- Do not treat a successful Supabase login as business authorisation.
- Enforce all council, school, assessment and learner permissions server-side.
- Keep database credentials and Supabase administrative keys server-only.
- The existing Aiven `avnadmin` identity is being used temporarily for development; replace it with a least-privilege runtime identity before real customer data is onboarded.
- Supabase Storage bucket `school-assessment-imports` is private, limited to 8 MiB XLSX files, and has per-user-folder INSERT/SELECT/DELETE policies. Its applied migration is tracked at `supabase/migrations/20261203203127_school_assessment_imports_private_bucket.sql`. Signed URLs are created only after the application checks the user's school permission and assessment state. The Storage policy prevents cross-user file access; application database records are created only by the permission-checked server workflow.
- CI databases are disposable. Do not apply migrations to Aiven or change production data/configuration without the required approval and recovery checks.

## Council consolidation preview

The council reporting workspace creates an immutable, auditable preview from school submissions whose submission state is explicitly `ACCEPTED` and whose current revision is `SUBMITTED`. It does not read draft, submitted-only, returned or merely verified revisions.

- The assessment must be `CLOSED_TO_SUBMISSIONS` before a new preview can be generated.
- Required schools without an accepted current revision are listed as outstanding. The preview is labelled `PREVIEW_INCOMPLETE` while any required school is outstanding; otherwise it is `PREVIEW_COMPLETE`. Both statuses are previews, not approvals or publications.
- Candidate totals are calculated from recorded numeric marks in required learning areas; optional areas remain visible in subject analysis but do not change the comparable required-area total. Incomplete candidates have no complete total or rank; a partial recorded total is separately labelled for review.
- A candidate is complete when every required learning area is RECORDED, EXEMPT or NOT_ASSESSED. Candidate ranking is more restrictive: every required area must be RECORDED so totals are comparable. Rankings are per grade, descending, using standard competition ties (1, 1, 3).
- Learning-area means use RECORDED marks only. Recorded, exempt, not-assessed, missing and invalid counts remain separate; zero is a valid recorded mark.
- Grade and school summaries use complete-candidate totals and disclose the denominator. The snapshot manifest identifies exact accepted submission revisions, calculation/report/ranking versions, coverage and exclusions. A SHA-256 hash identifies the candidate and aggregate snapshot.
- The preview creates a ReportRun and immutable snapshot rows. It does not create Publication or PublicationApproval records, change assessment status, or release results.
- Cluster/zone, gender and historical comparison reports are not included in this increment: candidate geography is not yet captured as an assessment-time snapshot, gender is not collected by the current learner workflow, and comparable historical source data has not been reconciled into canonical assessment records.
- PDF/Excel export and editable report narratives remain later increments. The current workspace is table-first and on-screen.

The new `council.reports.consolidate` capability is included in `prisma/seed-access.ts`; it is not active in Aiven until the separately approved access seed is executed. No schema migration is required for this increment.
