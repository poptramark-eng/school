import assert from "node:assert/strict";
import test from "node:test";
import { hasPermission, resolveAccessContext } from "../lib/authz/access.ts";
import type { AccessMembership, AccessUser } from "../lib/authz/access.ts";

const now = new Date("2026-12-03T12:00:00.000Z");

function membership(overrides: Partial<AccessMembership> = {}): AccessMembership {
  return {
    id: "membership-1",
    scope: "COUNCIL",
    councilId: "council-a",
    schoolId: null,
    status: "ACTIVE",
    startsAt: null,
    endsAt: null,
    council: { status: "ACTIVE" },
    school: null,
    roles: [{ permissions: [{ code: "assessment.read" }] }],
    overrides: [],
    ...overrides
  };
}

function user(overrides: Partial<AccessUser> = {}): AccessUser {
  return {
    id: "user-1",
    status: "ACTIVE",
    memberships: [membership()],
    ...overrides
  };
}

test("resolves an active membership only for its exact council", () => {
  const context = resolveAccessContext(user(), { type: "COUNCIL", councilId: "council-a" }, now);
  assert.ok(context);
  assert.equal(context.userId, "user-1");
  assert.equal(hasPermission(context, "assessment.read"), true);
  assert.equal(resolveAccessContext(user(), { type: "COUNCIL", councilId: "council-b" }, now), null);
});

test("denies inactive application users", () => {
  assert.equal(resolveAccessContext(user({ status: "SUSPENDED" }), { type: "COUNCIL", councilId: "council-a" }, now), null);
});

test("denies invited, suspended, revoked and expired memberships", () => {
  const statuses: AccessMembership["status"][] = ["INVITED", "SUSPENDED", "REVOKED", "EXPIRED"];
  for (const status of statuses) {
    assert.equal(resolveAccessContext(user({ memberships: [membership({ status })] }), { type: "COUNCIL", councilId: "council-a" }, now), null, status);
  }
});

test("enforces membership start and end timestamps", () => {
  assert.equal(resolveAccessContext(user({ memberships: [membership({ startsAt: new Date("2026-12-03T12:00:01.000Z") })] }), { type: "COUNCIL", councilId: "council-a" }, now), null);
  assert.equal(resolveAccessContext(user({ memberships: [membership({ endsAt: now })] }), { type: "COUNCIL", councilId: "council-a" }, now), null);
});

test("denies access when the council is inactive", () => {
  assert.equal(resolveAccessContext(user({ memberships: [membership({ council: { status: "SUSPENDED" } })] }), { type: "COUNCIL", councilId: "council-a" }, now), null);
});

test("does not confuse council membership with school membership", () => {
  assert.equal(resolveAccessContext(user(), { type: "SCHOOL", schoolId: "school-a" }, now), null);
});

test("denies malformed membership scope shapes", () => {
  assert.equal(resolveAccessContext(user({ memberships: [membership({ schoolId: "unexpected-school" })] }), { type: "COUNCIL", councilId: "council-a" }, now), null);
});

test("explicit global DENY overrides a role grant and DENY wins over ALLOW", () => {
  const denied = membership({
    overrides: [
      { permission: { code: "assessment.read" }, effect: "ALLOW", resourceScope: null },
      { permission: { code: "assessment.read" }, effect: "DENY", resourceScope: null }
    ]
  });
  const context = resolveAccessContext(user({ memberships: [denied] }), { type: "COUNCIL", councilId: "council-a" }, now);
  assert.ok(context);
  assert.equal(hasPermission(context, "assessment.read"), false);
});

test("resource-specific overrides fail closed until a resource matcher exists", () => {
  const scoped = membership({
    overrides: [{ permission: { code: "assessment.read" }, effect: "ALLOW", resourceScope: { assessmentId: "assessment-a" } }]
  });
  const context = resolveAccessContext(user({ memberships: [scoped] }), { type: "COUNCIL", councilId: "council-a" }, now);
  assert.ok(context);
  assert.equal(hasPermission(context, "assessment.read"), false);
  assert.equal(hasPermission(context, "assessment.write"), false);
});

test("fails closed when duplicate active memberships exist for one organisation", () => {
  const duplicate = membership({ id: "membership-2" });
  assert.equal(
    resolveAccessContext(user({ memberships: [membership(), duplicate] }), { type: "COUNCIL", councilId: "council-a" }, now),
    null
  );
});

test("resolves an active school membership independently", () => {
  const schoolMembership = membership({
    scope: "SCHOOL",
    councilId: null,
    schoolId: "school-a",
    council: null,
    school: { status: "ACTIVE" }
  });
  const context = resolveAccessContext(user({ memberships: [schoolMembership] }), { type: "SCHOOL", schoolId: "school-a" }, now);
  assert.ok(context);
  assert.equal(context.scope.type, "SCHOOL");
});


test("resolves platform membership separately from organisation memberships", () => {
  const platformMembership = membership({
    scope: "PLATFORM",
    councilId: null,
    schoolId: null,
    council: null,
    school: null,
    roles: [{ permissions: [{ code: "platform.workspace.read" }] }]
  });
  const context = resolveAccessContext(
    user({ memberships: [platformMembership] }),
    { type: "PLATFORM" },
    now
  );
  assert.ok(context);
  assert.equal(context.scope.type, "PLATFORM");
  assert.equal(hasPermission(context, "platform.workspace.read"), true);
  assert.equal(resolveAccessContext(user(), { type: "PLATFORM" }, now), null);
});


test("council workbook intake requires its dedicated council permission", () => {
  const grantedMembership = membership({
    roles: [{ permissions: [{ code: "council.assessments.workbooks.import" }] }]
  });
  const granted = resolveAccessContext(
    user({ memberships: [grantedMembership] }),
    { type: "COUNCIL", councilId: "council-a" },
    now
  );
  assert.ok(granted);
  assert.equal(hasPermission(granted, "council.assessments.workbooks.import"), true);

  const unrelatedMembership = membership({
    roles: [{ permissions: [{ code: "council.reports.consolidate" }] }]
  });
  const unrelated = resolveAccessContext(
    user({ memberships: [unrelatedMembership] }),
    { type: "COUNCIL", councilId: "council-a" },
    now
  );
  assert.ok(unrelated);
  assert.equal(hasPermission(unrelated, "council.assessments.workbooks.import"), false);
});

test("a school-scoped grant cannot authorize council workbook intake", () => {
  const schoolMembership = membership({
    scope: "SCHOOL",
    councilId: null,
    schoolId: "school-a",
    council: null,
    school: { status: "ACTIVE" },
    roles: [{ permissions: [{ code: "council.assessments.workbooks.import" }] }]
  });
  const userWithSchoolGrant = user({ memberships: [schoolMembership] });
  assert.equal(
    resolveAccessContext(userWithSchoolGrant, { type: "COUNCIL", councilId: "council-a" }, now),
    null
  );
});

test("published results permission remains school-scoped", () => {
  const schoolMembership = membership({
    scope: "SCHOOL",
    councilId: null,
    schoolId: "school-a",
    council: null,
    school: { status: "ACTIVE" },
    roles: [{ permissions: [{ code: "school.assessments.results.read" }] }]
  });
  const context = resolveAccessContext(
    user({ memberships: [schoolMembership] }),
    { type: "SCHOOL", schoolId: "school-a" },
    now
  );
  assert.ok(context);
  assert.equal(hasPermission(context, "school.assessments.results.read"), true);
  assert.equal(
    resolveAccessContext(user({ memberships: [schoolMembership] }), { type: "COUNCIL", councilId: "council-a" }, now),
    null
  );
});
