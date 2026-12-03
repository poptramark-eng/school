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
5. Start the app with `npm run dev`.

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
- Authenticated account page verifies the current user server-side and makes clear that authentication alone does not grant application permissions.
- Formal, restrained and responsive authentication styling.
- Prisma domain schema and committed migration history, validated on disposable PostgreSQL 18.7 through Prisma Migrate in CI.
- CI checks the committed baseline against the Prisma schema and does not push generated files to the repository.

### Not yet complete

- Supabase Auth project configuration and deployed sign-in verification.
- Application user provisioning and council/school membership authorisation.
- Applying the committed migration history to Aiven. This requires a separate approved migration/recovery step.
- Supabase private Storage bucket and policies.
- Council, school and assessment administration screens.
- Excel upload, mapping, staging, validation, correction, atomic commit and reporting workflows.

The current account page is an identity/session checkpoint only. It deliberately exposes no assessment or learner records until application-level membership and permissions are implemented.

## Security and release boundaries

- Do not treat a successful Supabase login as business authorisation.
- Enforce all council, school, assessment and learner permissions server-side.
- Keep database credentials and Supabase administrative keys server-only.
- The existing Aiven `avnadmin` identity is being used temporarily for development; replace it with a least-privilege runtime identity before real customer data is onboarded.
- CI databases are disposable. Do not apply migrations to Aiven or change production data/configuration without the required approval and recovery checks.
