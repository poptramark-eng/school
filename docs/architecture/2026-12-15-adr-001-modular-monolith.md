# ADR-001: Adopt a modular monolith for the School assessment platform

- **Date:** 2026-12-15
- **Status:** Accepted; modular-monolith foundation merged to `main` on 2026-12-15; incremental module extraction in progress
- **Scope:** `poptramark-eng/school`
- **Decision owner:** Product owner

## Context

The School application is a TypeScript application deployed as one Cloudflare Worker, using one PostgreSQL database through Prisma. Its code already contains useful domain-oriented slices (`lib/assessments`, `lib/schools`, `lib/imports`, `lib/geography`, `lib/authz`), but server actions, domain services and persistence access are not yet governed by explicit module contracts. The Prisma schema is a shared physical schema, so code organisation alone does not establish domain ownership.

The product roadmap adds authoritative CBE curriculum catalogue and competency/rubric governance alongside the existing school, council, learner, assessment, intake and reporting workflows. These capabilities need clear boundaries without introducing distributed-system complexity.

## Decision

Adopt a **domain-partitioned modular monolith**:

1. Keep one application deployment, one runtime, one PostgreSQL database and the existing Prisma client.
2. Organise business capabilities into explicit modules with owned domain rules, application use cases, persistence adapters and public contracts.
3. Keep Next.js/Vinext routes, server actions and API handlers as thin transport adapters. They authenticate/authorise the request, validate transport input, invoke one module use case and translate the result to a response.
4. A module may access its own persistence through its repository/adapter. Cross-module reads and commands must go through the owning module's public application contract; no direct imports of another module's internal files and no writes to another module's tables.
5. Use synchronous in-process application contracts for immediate workflows. Use typed domain events only for genuine decoupling, audit/outbox needs or post-commit side effects; do not introduce Kafka, queues or an event bus by default.
6. Keep shared kernel deliberately small: identifiers, clocks, result/error primitives, transaction boundary, logging/correlation and common security primitives. Domain-specific rules must not migrate into a generic shared folder.
7. Keep the physical schema and current table names stable during the initial modularisation. No schema migration, data backfill, database split or production data change is part of this ADR.
8. Keep CBE curriculum catalogue and competency/rubric governance as separate modules from assessment execution. Assessment configuration references versioned curriculum/rubric contracts; it does not own authoritative curriculum definitions.
9. Preserve tenant isolation, role/scope authorization, audit trails, transactionality, import lineage and immutable report snapshots. Module boundaries must not weaken existing controls.

## Initial bounded modules

- **Identity & Access:** application identity, memberships, invitations, role/capability resolution and authorization policy.
- **Organisations & Geography:** councils, schools, affiliations, school streams and controlled geography reference data.
- **Learner Registry:** learner identity, school enrolments, transfer history and identity resolution.
- **CBE Curriculum:** versioned grades, learning areas, curriculum sources, provenance and effective dates.
- **Competency & Rubric Governance:** curriculum-linked outcomes/criteria, rubric versions, provenance, verification and approved council overrides.
- **Assessment Management:** assessment setup, grade participation, learning-area configuration, lifecycle and assessment-specific configuration snapshots.
- **Assessment Operations:** candidate selection, submissions, marks, revisions, review and acceptance.
- **Intake & Imports:** source files, workbook parsing, staging, validation, reconciliation, commit and import lineage.
- **Reporting & Publication:** calculations, rankings, report runs, snapshots, approval, publication and exports.
- **Audit & Operations:** append-only audit records, correlation and operational health. This is a cross-cutting capability, not a dumping ground for domain workflows.

The module map in `docs/architecture/modular-monolith-module-map.md` is the current migration guide. It records where existing code lives and where it should move incrementally.

## Module contract rules

- Public entry points are explicit and small (for example, `modules/<module>/index.ts` or `modules/<module>/contracts.ts`).
- Internal implementation files are not imported by other modules.
- Dependencies point inward toward domain/application logic; transport and infrastructure are outer adapters.
- Avoid circular module dependencies. If two modules need each other's internals, redesign the contract or extract a genuinely shared concept.
- A module owns its invariants and persistence writes. Cross-module workflows are orchestrated by an application use case and use one database transaction where atomicity is required.
- Shared Prisma models do not imply shared ownership. Table/model ownership is documented per module; cross-module foreign keys are acceptable where they encode real domain relationships, but they do not grant write permission.
- Authorization is checked server-side at the use-case boundary using the existing policy layer. UI visibility is never an authorization control.
- Domain events are emitted only after successful state changes. Do not publish an event before the transaction commits.

## Migration strategy

1. **Foundation (this branch):** document the decision and module map, establish dependency rules and identify shared-kernel constraints. No runtime behaviour or database schema changes.
2. **Boundary extraction:** introduce module public contracts around existing services; keep old imports temporarily as compatibility adapters where necessary.
3. **Vertical migration:** move one capability at a time, starting with a cohesive low-risk module. Update all callers and tests in the same change.
4. **Enforcement:** add automated dependency checks preventing internal cross-module imports and cycles; add module-level tests for public contracts.
5. **Persistence ownership:** progressively isolate Prisma access behind module repositories. Do not split the database unless measured scaling, security or independent lifecycle needs justify it.
6. **CBE capabilities:** establish curriculum catalogue contracts before migrating rubric governance and assessment references to them. Resolve source provenance and reproduction permissions before importing full descriptors.

Every migration step must preserve behaviour and be independently reviewable. Avoid a repository-wide big-bang rewrite.

## Alternatives considered

### Keep the current loosely layered monolith
- **Pros:** no migration effort.
- **Cons:** domain ownership remains implicit; CBE growth increases coupling and makes changes harder to reason about.
- **Disposition:** rejected as the long-term structure.

### Microservices
- **Pros:** independent deployment and scaling boundaries.
- **Cons:** distributed transactions, network failure modes, service operations, deployment complexity and higher cost without demonstrated independent scaling or team ownership needs.
- **Disposition:** rejected for the current product stage.

### Separate databases per domain
- **Pros:** stronger physical isolation and independent data lifecycle.
- **Cons:** premature duplication and cross-domain consistency complexity; current workflows require atomic operations spanning related records.
- **Disposition:** deferred unless evidence justifies it.

## Consequences

### Positive
- Clear ownership of domain rules, data writes and APIs.
- CBE curriculum governance can evolve without leaking into assessment execution.
- Easier testing and incremental change; one deployable unit keeps operations simple.
- A future extraction path exists if an independently deployable domain becomes necessary.

### Negative / trade-offs
- Requires disciplined contracts and dependency enforcement.
- One database still requires explicit ownership conventions; module folders alone do not guarantee isolation.
- Some cross-module workflows need application orchestration and deliberate transaction boundaries.
- Incremental migration creates a temporary period with legacy and new paths.

## Security, reliability and operational constraints

- Preserve fail-closed authorization and tenant scoping.
- Keep secrets and credentials outside code and documentation.
- Maintain transaction boundaries for audit + state transitions and import commits.
- No network calls from domain logic.
- No new runtime dependency, database, queue, microservice or deployment target is introduced by this decision.

## Architecture characteristics and fitness functions

The architecture is evaluated against explicit characteristics rather than treating the folder structure as proof of modularity.

### Primary characteristics

- **Modularity and change isolation:** a domain change should be contained within its owning module and its explicit consumers.
- **Correctness and data integrity:** tenant, assessment, mark, revision, publication and import invariants remain protected by database constraints and transaction tests.
- **Security:** authorization remains fail-closed and scoped at the server-side use-case boundary; module APIs do not bypass tenant checks.
- **Operability:** one Worker and one PostgreSQL database remain straightforward to build, deploy, observe and recover.
- **Cost efficiency:** no extra runtime, network hop, database, queue or event platform is introduced without measured need.

### Fitness functions

- Module boundary tests enforce public entry points and prohibit cross-module imports into internal implementation folders.
- Domain tests verify policy invariants without requiring Next.js, Prisma or Cloudflare runtime dependencies.
- CI verifies type safety, application and Worker builds, database integrity/concurrency/recovery, and authenticated Worker/browser workflows.
- The production workflow deploys only after successful mainline CI, then verifies public routes. The deployed Worker version is read back from Cloudflare after deployment.
- Do not invent numeric performance or availability thresholds before collecting a representative baseline. Add thresholds only when tied to an observed user or operational requirement.

These checks are evolutionary guardrails: they should be updated when the architecture or measured quality requirements change, not bypassed to make a migration pass.

## Acceptance criteria for the foundation

- This ADR and the module map are committed on the dedicated branch.
- Existing schema, migrations, environment variables, runtime and deployment configuration remain unchanged.
- Follow-up implementation issues are scoped as incremental boundary extraction, dependency enforcement and module migration.
- No merge or deployment occurs without review and passing repository CI.
