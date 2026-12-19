# ADR: Explicit rights gate for curriculum rubric reuse

- Status: Accepted
- Date: 2026-12-15

## Context
Content verification does not establish legal permission to reproduce source descriptors. Curriculum material may be publicly accessible while still requiring prior written permission. Assessment selection copies descriptors into immutable snapshots; council overrides may also copy catalogue content.

## Decision
- Record rights decisions separately from content verification in an append-only source-rights review history.
- Order review decisions with a database-generated monotonic `review_sequence`; transaction timestamps can tie and UUIDs do not encode chronology.
- A source with no review is NOT_REVIEWED.
- Only the latest PERMISSION_GRANTED or OPEN_LICENSE decision permits descriptors to be copied into an assessment snapshot or used as an override base.
- PERMISSION_REQUIRED, RESTRICTED_REFERENCE_ONLY, NOT_REVIEWED and missing decisions fail closed.
- Enforce the policy in application use cases and the PostgreSQL selection trigger.
- Council-authored-from-scratch overrides remain available when no catalogue source is attached and must retain council provenance.
- Do not ingest, OCR, bulk-paraphrase, cache or redistribute protected descriptors without documented permission.

## Alternatives
- Reusing verified as a proxy for rights was rejected because accuracy and permission are distinct.
- Mutable rights columns were rejected because they erase decision history and conflict with immutable catalogue records.
- Application-only checks were rejected because database writes could bypass them.
- Allowing reference-only sources in snapshots was rejected because snapshots copy descriptor text.

## Consequences
- Catalogue entries without rights evidence remain unavailable for reuse.
- Rights decisions are auditable and superseded by append-only records.
- Existing assessment snapshots are not rewritten.
- No production catalogue data is seeded by this migration.
- A future rights-review admin workflow may be needed; until then, rights reviews require a controlled audited process.

## Rollout
Add Prisma model, forward-only migration, application checks, protected-content filtering, and PostgreSQL tests. Run all three CI gates. Do not apply to production Aiven without separate explicit migration approval and backup/restore gates.
