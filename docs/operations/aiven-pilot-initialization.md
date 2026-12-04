# Controlled Aiven pilot initialization

This runbook initializes the existing, currently empty Aiven `defaultdb`. It does not create infrastructure, change the Aiven allowlist, deploy a Worker, merge application code, or load school data.

## Preconditions

- Review the exact selected Git ref and confirm its Prisma schema, complete migration history, seed and bootstrap scripts.
- Confirm the existing Aiven service is `RUNNING`, PostgreSQL 18.x, and uses TLS (`sslmode=require`).
- Confirm the connected Supabase Auth identity exists and has completed email confirmation.
- Confirm the repository Actions secret `DATABASE_URL` is present. Never print or paste its value.
- This runner refuses to proceed unless the target has zero user relations and no `public._prisma_migrations` table.

## Run

1. Merge this workflow-only change through the normal review process so the manual workflow is available from the default branch.
2. Open **Actions → Initialize Aiven pilot database → Run workflow**.
3. Select the reviewed application ref containing the migrations to apply.
4. Enter `INITIALIZE_EMPTY_AIVEN_PILOT` exactly.
5. Leave administrator bootstrap disabled unless the three dedicated Actions secrets are configured:
   - `PLATFORM_ADMIN_AUTH_USER_ID`
   - `PLATFORM_ADMIN_NAME`
   - `PLATFORM_ADMIN_EMAIL`
6. Review the workflow result and the `aiven-pre-migration-recovery` artifact.

## What the workflow verifies

- The target is PostgreSQL 18.x and has no user relations or existing Prisma migration history.
- A custom-format backup is created from the target before any write.
- That exact backup is restored into an ephemeral PostgreSQL 18.7 database; schema-only dumps are compared.
- The complete committed Prisma migration history is applied with `prisma migrate deploy`.
- Prisma migration status and schema drift are checked.
- The idempotent access seed is run and verified to contain 3 roles, 20 permissions and 20 role-permission links.
- Optional administrator bootstrap uses only the pre-existing Supabase Auth UUID and the existing audited bootstrap script.

## Recovery boundary

The workflow preserves a verified pre-migration dump as a 30-day Actions artifact. It does not automatically restore or drop objects if a migration fails. On failure, stop further writes, retain the artifact and logs, inspect Prisma migration status and the exact failed migration, then choose a forward fix or a deliberate restore. Do not use Prisma `migrate reset`, manual partial SQL, or an automatic destructive rollback against the shared database.

The target is intentionally empty at initialization. Do not onboard learner or school data until the migration and access seed have passed verification and the application runtime has independently passed its Hyperdrive connectivity check. A database dump artifact is a recovery aid, not a substitute for validating Aiven's provider-level backup retention and restore objectives.

## Operational boundaries

- No deployment or PR merge is performed by this workflow.
- The Aiven allowlist remains as configured for the pilot, per the user's explicit deferral of network hardening.
- The workflow is manual-only and serialised to prevent concurrent initialization runs.
