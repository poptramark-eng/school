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
- Server-only: `SUPABASE_SECRET_KEY` (only if a server-side administrative operation requires it).
- Local-only database CLI connection: `DATABASE_URL`.
- Deployed runtime database connection: Cloudflare `HYPERDRIVE` binding, not a committed connection string.

Use Cloudflare Worker Secrets for private runtime values and GitHub Actions secrets only for CI/CD credentials that are actually needed.

## Project status

This repository starts with the application scaffold only. No business schema, migrations, authentication provider configuration, Storage bucket/policies, Cloudflare Worker deployment or database connectivity is considered complete until separately tested and recorded.
