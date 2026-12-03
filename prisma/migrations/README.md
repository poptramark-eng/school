# Prisma migration workflow

The Prisma domain schema is the canonical declaration of ordinary tables, enums, foreign keys, unique constraints and indexes.

## Generate the initial baseline SQL

Run against the repository's locked dependencies:

```bash
npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > /tmp/0001_initial.sql
```

Review the generated SQL before placing it in a timestamped directory under `prisma/migrations/`. Do not run `migrate dev` or `migrate deploy` against the existing Aiven service until backup/restore and disposable-database validation gates are satisfied.

## Apply PostgreSQL-specific constraints

After the generated baseline creates the Prisma-managed tables, enums and foreign keys, apply `prisma/sql/physical_constraints.sql` as the next reviewed migration. Move its contents into a timestamped migration directory only after reviewing the generated baseline and verifying that no SQL constraint duplicates a Prisma-managed constraint.

## Required validation before any target database migration

1. Create an isolated disposable PostgreSQL 18.7 database.
2. Apply the baseline migration from empty.
3. Apply the PostgreSQL-specific constraint migration.
4. Run negative tests for invalid tenant/grade references, mark-state/value mismatches, marks above the configured maximum, overlapping geography/enrolment, cross-participation result writes, and mutation of submitted/published records.
5. Test concurrency for overlap checks using transaction-scoped advisory locks or SERIALIZABLE transactions.
6. Verify clean schema diff and migration replay from empty.
7. Demonstrate backup restore before considering the existing Aiven database.

The CI pipeline currently validates Prisma Client generation, lint, typecheck, tests and production build. It does not apply migrations or execute PostgreSQL-specific SQL. No migration has been applied to the existing Aiven database.
