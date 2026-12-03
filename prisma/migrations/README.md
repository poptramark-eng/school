# Prisma migration workflow

The committed migration history is the deployable source of truth. Prisma schema language owns ordinary tables, enums, relations, indexes and constraints; the second migration adds PostgreSQL-specific checks and triggers.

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

1. Generates the initial baseline from the Prisma schema and applies it to an empty database.
2. Applies the committed PostgreSQL-specific migration.
3. Tests cross-council participation, cross-grade candidate mapping, cross-school stream/result writes, mark-state/value semantics, zero marks, maximum marks, submitted revision immutability and published snapshot immutability.
4. Runs concurrent transactions to prove geography and enrolment overlap conflicts are serialized by transaction-scoped advisory locks.
5. Replays both migrations into a second empty database and compares normalized schema dumps.
6. Creates a custom-format backup, restores it into a third database, and compares schema plus selected table row counts.
7. Commits the generated baseline only after every validation step succeeds.

The CI databases are disposable. No migration is applied to the existing Aiven database, and no production data is touched by this job.

## Applying to a target database

Do not run `prisma migrate deploy` against Aiven until the separate production gates are approved: backup/restore evidence for that target, TLS and connection validation through Hyperdrive, deployment rollback plan, and explicit go-ahead. The disposable CI tests are necessary but do not constitute approval to migrate production.
