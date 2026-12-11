# Report approval and publication — design

**Date:** 2026-12-04  
**Status:** Approved by user on 2026-12-04; implementation in progress  
**Project:** Softflix Assessment Platform  
**Repository:** `poptramark-eng/school`  
**Base:** `fbd23f4e0a9bd3cc8559e538d0746afa33c62f18`

## Intent

Give a council a controlled, auditable path from a completed consolidation preview to an official report. Reviewers must be able to inspect the exact source cohort and report snapshot, return or reject it with a reason, and approve it. A separately permissioned publishing action makes the approved version official. Published versions remain immutable. A correction creates and approves a new version that explicitly supersedes the current publication; it never edits the old version.

## User and business outcome

Council administrators can confidently review and release official assessment results while preserving evidence of what was reviewed, who approved and published it, and what version was later superseded.

## Goals

- Council-scoped review of a complete consolidation preview.
- Enforce separation of duties: the report-run creator cannot approve that run.
- Separate `council.reports.approve` and `council.reports.publish` permissions, evaluated server-side against the assessment's council.
- Approvals bind to the exact report-run ID and source-manifest hash.
- Publication creates an immutable version linked to the approved snapshot.
- Corrected publication is a new report run, new approval, and new publication version, with a mandatory reason and explicit supersession link.
- Record every state transition in the existing audit log.
- Preserve a clear read-only history of current and superseded publications.

## Non-goals

- No public/learner-facing release portal or individual result notifications in this increment.
- No PDF/Excel export or report narrative editor.
- No cluster/zone or gender reporting; previously deferred data requirements remain.
- No change to assessment closure or consolidation calculation rules.
- No Aiven migration/seed execution, Hyperdrive/Worker configuration, deployment, or production data operation without separate authorization.

## Existing implementation and reuse

The schema already has `ReportRun`, `PublishedSnapshot`, candidate and aggregate snapshot rows, `PublicationApproval`, `Publication` with version/status/supersession fields, `ReviewDecision`, and `AuditEvent`. Existing report previews are generated only after assessment closure and carry a source manifest and snapshot hash. The preview status literals are `PREVIEW_COMPLETE` and `PREVIEW_INCOMPLETE`. Reuse these records; do not create a second publication system.

The current permission seed already includes `council.reports.consolidate`. Add the two lifecycle permissions to the seed for the Council Admin role, but do not apply the seed to Aiven in this task.

## Proposed lifecycle

1. **Preview ready:** only a `PREVIEW_COMPLETE` report run with a persisted snapshot is eligible. `PREVIEW_INCOMPLETE` is not reviewable or publishable.
2. **Submit for review:** the run creator submits the run for council review. Record this state on `ReportRun`; verify the source manifest and snapshot hash. No snapshot data can change after this point.
3. **Review:** a council member with `council.reports.approve` can inspect the report tables, coverage, exclusions, source manifest summary and snapshot hash. The creator is barred from approving their own run.
4. **Decision:** reviewer can approve, return for correction, or reject. Return/reject require a non-empty reason. Approval records the reviewer, timestamp, run ID and manifest hash. A decision applies only to that exact run/hash; any changed source data requires a new run and review.
5. **Publish:** a council member with `council.reports.publish` can publish an approved run. Publication is transactional and idempotent. The system checks approval, snapshot integrity, council scope and current version/supersession target again inside the transaction.
6. **Correct:** when a published report needs correction, a council operator generates a fresh consolidation preview from the accepted current source revisions. The new run goes through the same independent review and approval. Publishing the corrected run requires a mandatory correction/supersession reason and links the new publication to the previously current publication. The old publication becomes `SUPERSEDED`; its snapshot and artifacts remain readable and unchanged.

A returned or rejected run is not editable in place. Corrections are represented by a new run, preserving the reviewed evidence.

## State and invariants

- Report-run lifecycle states: `PREVIEW_COMPLETE` → `SUBMITTED_FOR_REVIEW` → `APPROVED` → `PUBLISHED`; a reviewer may instead transition a submitted run to `RETURNED` or `REJECTED`. Preserve `PREVIEW_INCOMPLETE` as a non-reviewable preview status.
- Approval must reference the exact `reportRunId` and `sourceManifestHash`; reject stale/mismatched approvals.
- A creator cannot approve their own run, even if they hold both permissions.
- Publishing requires the approval record and publish permission. The publisher may be the approver; a separate third person is not required in this increment.
- At most one current `PUBLISHED` publication exists per assessment/report type. Version numbers are monotonic within that scope.
- First publication has no supersession parent. Each correction links to the exact current publication it supersedes. Reject stale concurrent attempts if the target is no longer current.
- Serialize publication allocation by locking the parent assessment row within the transaction, then calculate the next version and current publication for the report type. This avoids denormalizing assessment/report type onto `Publication`; handle serialization/deadlock conflicts as retryable user-safe conflicts.
- Publication and supersession updates occur in one database transaction. The new publication is created and the prior current publication changes to `SUPERSEDED` in that same transaction.
- Published snapshot rows, source manifest, hash, approval decision and report content/artifacts are immutable. Do not implement edits or deletes to published records. Supersession changes only the prior publication's lifecycle status; the new publication stores the supersession link and reason in its audit event.
- Hash verification is performed before approval and publication using the canonical snapshot data already covered by the existing hash implementation.
- Every submit, approve, return, reject, publish and supersede action writes an audit event with actor, scope, resource, timestamp, reason and relevant before/after references.
- All reads and mutations enforce assessment council scope server-side; hiding UI controls is not authorization.

## Permissions

| Permission | Purpose | Default role |
| --- | --- | --- |
| `council.reports.approve` | Submit/review/approve/return/reject report runs; actual approval must be by someone other than run creator | Council Admin |
| `council.reports.publish` | Publish an approved report and supersede the current version when correcting it | Council Admin |

The server must still enforce the separation-of-duties rule at the action boundary. Role defaults do not bypass council membership, active membership, resource scope or capability overrides. Existing consolidation permission remains required to generate a preview.

## UI

- Extend the existing council report workspace, not a new dashboard.
- Use formal, restrained, table-first presentation.
- Show report version, preview/review/publication status, generated-by, generated time, cohort coverage, snapshot hash (copyable), reviewer/decision, publisher/time, and superseded-by/supersedes links.
- Provide explicit actions only when the current user has the relevant permission and the state permits the action.
- Show return/rejection reasons and correction reasons in the history.
- Confirm publish/supersede with a clear summary of the target version and mandatory reason for supersession.
- Published report detail is read-only.

## Data and implementation approach

Prefer the existing schema and models. Add only the minimum schema fields/constraints or migration needed to represent submission-to-review and publication metadata robustly. If the existing `PublicationApproval` decision record can represent all decisions without ambiguity, reuse it; otherwise introduce the smallest explicit review-state model. Do not create parallel approval tables by default.

Enforce immutable data at both application and database layers: application code never updates snapshot content; PostgreSQL constraints/triggers prevent UPDATE/DELETE of immutable snapshot rows and prevent mutation of published report content. A publication status transition from `PUBLISHED` to `SUPERSEDED` is the sole permitted lifecycle mutation; all other changes to that row are rejected. Document and test the trigger invariants on PostgreSQL 18.7. Keep storage artifact references immutable after publication.

Use transactions and explicit conflict handling for publication version allocation and supersession. Avoid new dependencies.

## Approaches considered

1. **Reuse existing snapshot/approval/publication schema (recommended):** extend the current report workflow and enforce its existing lifecycle models. Lowest migration and operational complexity; consistent with current consolidation design.
2. **Create a separate report-release aggregate:** new release, approval, and artifact tables. Strong explicitness but duplicates existing `Publication` and `PublicationApproval` models and adds unnecessary migration complexity.
3. **Treat approval as a UI flag on ReportRun:** simplest superficially, but weak auditability, no immutable approval evidence, and easy to bypass. Rejected.

**Selected:** approach 1. It reuses the canonical source snapshot and publication records already present, while tightening lifecycle invariants and server-side authorization.

## Acceptance criteria

- Incomplete preview cannot be submitted, approved or published.
- Creator cannot approve own report run; test both UI and direct server action.
- User without council scope or permission cannot review, approve, publish or view another council's report.
- Approval is rejected when the run ID/hash does not match the current immutable snapshot.
- Return/reject without a reason fails validation; returned/rejected run remains preserved and cannot be published.
- Only approved report runs can be published.
- Publishing is idempotent under retry and concurrent calls; no duplicate current publication or version.
- First publication gets version 1; each corrected publication increments version and links to exactly the prior current publication.
- Supersession requires a reason, changes the old publication status only, and leaves old snapshot rows/hash unchanged.
- Attempted mutation/deletion of published snapshot data is rejected at database level.
- Audit trail contains actor, action, reason, scope and relevant references for every transition.
- Existing consolidation preview and calculations remain unchanged.
- CI runs lint, typecheck, unit/integration tests, production build, and PostgreSQL 18.7 migration/integrity/replay/backup-restore checks.
- No production migration, access seed, deployment or data mutation occurs in this increment.

## Risks and open implementation checks

- Inspect all report status literals and approval writes before coding; reconcile with the lifecycle above without breaking Phase 13.
- Confirm the current hash function's canonical input includes every candidate and aggregate row; expand tests if needed.
- Check existing constraints and transaction behavior for publication concurrency; verify the assessment-row lock serializes all publication attempts for a report type.
- Check all report detail/query routes for council scope and read-only behavior.
- The source-data correction path depends on accepted school revisions and current report-run generation; do not mutate historical source revisions.

## Delivery and operational boundary

Implementation is expected on `feature/report-approval-publication`, with tests and a pull request to `main`. Merge only after CI verification. This design does not authorize applying migrations or access seeds to Aiven, changing Hyperdrive/Cloudflare settings, deploying the Worker, or publishing any real assessment results.


## 2026-12-07 — Governance policy supersession: report-generator self-approval

**Status: Accepted and implemented; supersedes the earlier separation-of-duties rule above.**

The later approved product decision allows an active Council Admin with `council.reports.approve` to approve a complete, hash-verified report run they generated. The same person may publish that approved run when they separately hold `council.reports.publish`. The application must continue to enforce council scope, active membership, the exact snapshot hash, valid state transitions, audit evidence and publication immutability. This is a deliberate small-council operating policy, not an implicit permission bypass.

The policy is recorded in the canonical project history: https://app.notion.com/p/42b1f787c2ef81b9914bd776eeb12661?pvs=204 (2026-12-07, “Report views and generator publication policy merged and deployed”). The browser E2E asserts that the generator is the recorded approver and publisher.

The original separation-of-duties language above is retained as historical context only; it is not the current acceptance rule.
