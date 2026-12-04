# Prisma migration workflow

The committed migration history is the deployable source of truth. Prisma schema language owns ordinary tables, enums, relations, indexes and constraints; the second migration adds PostgreSQL-specific checks and triggers. The committed `migration_lock.toml` declares PostgreSQL as the migration provider.

## Initial baseline

The initial migration is committed at `prisma/migrations/0001_initial/migration.sql`. It was generated from `prisma/schema.prisma` with the Prisma 7 CLI:

```bash
npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > prisma/migrations/0001_initial/migration.sql
```

The command uses `--to-schema` (Prisma 7), not the removed `--to-schema-datamodel` option.

## PostgreSQL-specific integrity migration

`prisma/migrations/0002_physical_constraints/migration.sql` adds the reviewed PostgreSQL-specific constraints and triggers that Prisma Schema Language cannot fully express. It follows the initial baseline and is part of the normal Prisma migration history.

## Disposable PostgreSQL validation

GitHub Actions runs a dedicated PostgreSQL 18.7 service container for each integration run. The job:

1. Regenerates the initial baseline from the Prisma schema and checks that it exactly matches the committed migration; schema drift fails CI.
2. Applies the committed migration history with `npx prisma migrate deploy` and verifies it with `npx prisma migrate status`.
3. Tests cross-council participation, cross-grade candidate mapping, cross-school stream/result writes, mark-state/value semantics, zero marks, maximum marks, submitted revision immutability and published snapshot immutability.
4. Runs concurrent transactions to prove geography and enrolment overlap conflicts are serialized by transaction-scoped advisory locks.
5. Replays the committed migration history into a second empty database with Prisma Migrate and compares normalized schema dumps.
6. Creates a custom-format backup, restores it into a third database, and compares schema plus selected table row counts.

The CI job uses read-only repository permissions for validation and does not push generated migrations or otherwise modify branches. The CI databases are disposable. No migration is applied to the existing Aiven database, and no production data is touched by this job.

## Verified CI run

GitHub Actions run [47114138975](https://github.com/poptramark-eng/school/actions/runs/47114138975) passed both jobs. The PostgreSQL 18.7 migration/integrity job passed baseline drift validation, Prisma Migrate deploy/status, all integrity and concurrency tests, clean replay, and backup/restore recovery. The application verification job passed Prisma Client generation, security audit, lint, Worker binding type generation, type-check, tests and production build.

## Applying to a target database

Do not run `prisma migrate deploy` against Aiven until the separate production gates are approved: target-specific backup/restore evidence, TLS and connection validation through Hyperdrive, deployment rollback plan, and explicit go-ahead. The disposable CI tests are necessary but do not constitute approval to migrate production.
## Council administrator membership and role provisioning test

`prisma/tests/council_admin_membership_role.integration.mjs` runs against the same disposable PostgreSQL 18.7 CI database after the access catalogue is seeded and before the separate CI-only platform-admin bootstrap check. It creates uniquely identified synthetic application-user, council, active council membership and `membership_role` records inside a transaction, then resolves effective access using the production `resolveAccessContext` and `hasPermission` functions. It verifies council workspace and workbook permissions, denies platform permissions and access to another council, confirms a membership without a role grants no capabilities, and confirms an invited membership fails closed. A `finally` cleanup removes only its own fixture rows; the entire CI database is also discarded with the runner. The test does not connect to Aiven or Supabase Auth, create a production identity, or enable production administrator bootstrap.

## Application-level council administrator provisioning test

`prisma/tests/council_admin_provisioning.application.integration.mjs` runs after the access catalogue seed in the same disposable PostgreSQL 18.7 CI job. The production server action delegates its council provisioning transaction to `lib/admin/provision-council-administrator.ts`; the test invokes that same service with a real Prisma client connected to the ephemeral PostgreSQL instance.

The test starts a loopback-only, in-process Auth API test double and uses the actual `@supabase/supabase-js` client `auth.getUser(accessToken)` call to resolve a synthetic authenticated identity. It then verifies:
- the actual council-admin input validator accepts the Auth identity;
- an identity without an active platform profile/role is denied and creates no target profile;
- an authorised platform actor provisions the app profile, active council membership, `COUNCIL_ADMIN` membership-role link and audit event;
- the resulting profile resolves the expected council workspace, workbook-import and assessment-create permissions, but no platform permissions or other-council context;
- a repeated provisioning attempt is rejected as already provisioned without duplicate membership or role rows;
- the test runs in its own migrated and seeded `school_provisioning` database; its immutable audit records and all synthetic fixtures are removed together when the workflow drops that entire database in an `if: always()` cleanup step.

**Boundary:** this is an application integration test using a local Auth API test double, not a full GoTrue/Supabase Auth server. It validates the real Supabase JS client's user lookup contract and the exact production provisioning service, but it does not exercise password sign-in, refresh-token rotation, Supabase cookie persistence, Next.js Server Action transport, or a live GoTrue instance. Those remain separate authentication/browser E2E coverage. It never calls the production Supabase project, Aiven, or the Cloudflare Worker. The CI PostgreSQL service and local Auth test server are disposable and are closed after the test.
