# Physical database decisions — 2026-12-03

**Status:** Adopted implementation defaults; validate in disposable PostgreSQL 18.7 before production use.  
**Scope:** Prisma domain schema and PostgreSQL integrity constraints for the first implementation baseline.

## Resolved design choices

| Decision | Adopted choice | Rationale and consequence |
|---|---|---|
| Learner identifier | Preserve the supplied identifier in `learner_identifier`; maintain a unique canonical `normalized_identifier` equal to uppercase identifier with surrounding and embedded whitespace removed | Supports stable global matching while preserving source evidence. Normalization collisions are treated as identity-review cases; never auto-merge learners. Identifier format remains configurable at the validation layer. |
| School official code | Preserve `official_code`; unique nullable `normalized_official_code` uses the same uppercase/whitespace normalization | School names are not identifiers. Null codes remain allowed; duplicates are blocked only when a code exists. |
| Mark precision | `numeric(8,3)` for marks; totals `numeric(10,3)`; aggregate numerators/values `numeric(18,6)` | Exact decimal arithmetic and room for future fractional marks. Historical integer marks remain represented exactly. Display rounding belongs to a versioned calculation/report definition, not storage. |
| Result states | PostgreSQL enum `MarkState`; RECORDED requires a non-negative numeric mark, all other states require NULL | Zero remains a valid recorded score and cannot be confused with missing/exempt/not-assessed/invalid. |
| Retention | No fixed retention period invented. Submitted revisions, source evidence, snapshots and audit events are append-only in the application database; retention/deletion or anonymisation requires a council-approved schedule before live production | Avoids accidental loss and avoids claiming indefinite retention is legally required. A future approved retention process must be auditable and may use controlled anonymisation rather than destructive cascading deletes. |
| RLS | Not enabled in the initial Worker/Hyperdrive runtime | Hyperdrive uses pooled connections; session-scoped tenant state is unsafe unless every operation is transaction-bound and uses transaction-local context. Initial control is server-side authorization, no direct browser DB access, least-privilege DB credentials and database-enforced relational invariants. Reassess transaction-local RLS after a tested adapter/transaction design exists. |
| Geography/enrolment overlaps | Trigger-based overlap rejection, no `btree_gist` extension | Avoids extension dependency. Concurrent writers must acquire a transaction-scoped advisory lock for the affected school/learner before insert/update; integration tests must exercise concurrent conflicts. |
| Cross-tenant integrity | Composite foreign keys for assessment↔council, council-school affiliation, assessment participation↔grade, candidate↔assessment/grade and result↔grade/learning area | Prevents cross-council and cross-grade references even if application validation fails. |
| Migration ownership | Prisma models ordinary tables, relations, enums and indexes; reviewed SQL owns CHECK constraints, triggers and append-only rules | Prisma cannot express every PostgreSQL-specific invariant. The SQL must be retained and tested alongside the Prisma schema. |

## Files created

- `prisma/schema.prisma`: physical relational models and typed relations.
- `prisma/migrations/0002_physical_constraints/migration.sql`: PostgreSQL-specific constraints and triggers to apply after the baseline tables exist.

## Safety and validation status

- No production migration was generated or applied.
- No application tables or data were written.
- The SQL constraints file is an ordered post-baseline SQL layer, not a standalone initial migration.
- The first baseline migration must be generated from the validated Prisma schema, reviewed, applied only to a disposable PostgreSQL 18.7 database, then tested with invalid cross-tenant references, invalid marks, overlap races, submitted-revision mutation and snapshot mutation.
- Backup/restore and the target database's isolation status remain mandatory gates before touching the existing Aiven service.

## Known implementation boundary

The schema is the first executable domain baseline, not permission to skip the remaining domain behaviours. Import-profile versioning, identity-review workflow, full source-row staging semantics, candidate geography snapshots, report approval, publication approval, and policy-driven retention still need their dedicated tables/workflows before the corresponding features are considered complete. These are explicitly not to be approximated by JSON blobs or silently assumed complete.


## Implementation and validation status — 2026-12-03

- Prisma schema: `prisma/schema.prisma` — 54 models and 16 mapped enums.
- PostgreSQL-specific integrity SQL: `prisma/migrations/0002_physical_constraints/migration.sql`.
- Migration workflow: `prisma/migrations/README.md`.
- CI passed for the executable schema commit: [run 47109003760](https://github.com/poptramark-eng/school/actions/runs/47109003760).
- The SQL file is reviewed but not yet executed against a live or disposable PostgreSQL instance.
- No baseline migration, production tables or data writes have been applied.


## Executed validation status — 2026-12-03

The implementation defaults above have passed execution-level validation on disposable PostgreSQL 18.7 in GitHub Actions run [47113052365](https://github.com/poptramark-eng/school/actions/runs/47113052365).

The generated Prisma baseline is committed at `prisma/migrations/0001_initial/migration.sql`; PostgreSQL-only constraints and triggers are committed at `prisma/migrations/0002_physical_constraints/migration.sql`. Tests cover cross-council, cross-grade and cross-school integrity, mark-state/value and maximum-mark enforcement, revision/snapshot immutability, concurrent overlap races, clean replay and backup/restore.

This closes the disposable-database validation gate only. It does not authorize applying migrations to the existing Aiven database.
