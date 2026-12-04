import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createClient } from "@supabase/supabase-js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma-node/client.ts";
import { parseCouncilAdminProvisionInput } from "../../lib/admin/validation.ts";
import { provisionCouncilAdministratorForActor } from "../../lib/admin/provision-council-administrator.ts";
import { findAccessProfile, toAccessUser } from "../../lib/authz/repository.ts";
import { hasPermission, resolveAccessContext } from "../../lib/authz/access.ts";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required. This test must use the disposable CI PostgreSQL service.");

const actorAuthUserId = randomUUID();
const targetAuthUserId = randomUUID();
const actorAppUserId = randomUUID();
const councilId = randomUUID();
const actorAccessToken = "disposable-ci-platform-actor-access-token";
const targetAccessToken = "disposable-ci-target-user-access-token";
const publishableKey = "disposable-ci-auth-publishable-key";
const targetEmail = `council-admin-${targetAuthUserId}@example.test`;

const authServer = createServer((request, response) => {
  if (request.method !== "GET" || request.url !== "/auth/v1/user") {
    response.writeHead(404).end();
    return;
  }
  if (request.headers.apikey !== publishableKey) {
    response.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ message: "Invalid test credentials" }));
    return;
  }
  const token = request.headers.authorization;
  const actor = token === `Bearer ${actorAccessToken}`;
  const target = token === `Bearer ${targetAccessToken}`;
  if (!actor && !target) {
    response.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ message: "Invalid test credentials" }));
    return;
  }
  const identity = actor
    ? { id: actorAuthUserId, email: "platform-actor@example.test", display_name: "Disposable Platform Actor" }
    : { id: targetAuthUserId, email: targetEmail, display_name: "Disposable Council Administrator" };
  response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
    id: identity.id,
    aud: "authenticated",
    role: "authenticated",
    email: identity.email,
    email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { display_name: identity.display_name },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  }));
});

authServer.listen(0, "127.0.0.1");
await once(authServer, "listening");
const address = authServer.address();
if (!address || typeof address === "string") throw new Error("Could not bind disposable Auth API test server.");

const supabase = createClient(`http://127.0.0.1:${address.port}`, publishableKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
});
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 8_000, query_timeout: 12_000 })
});

try {
  const actorResult = await supabase.auth.getUser(actorAccessToken);
  assert.ifError(actorResult.error);
  assert.ok(actorResult.data.user, "Supabase client must resolve the disposable platform actor identity");
  assert.equal(actorResult.data.user.id, actorAuthUserId);

  const targetResult = await supabase.auth.getUser(targetAccessToken);
  assert.ifError(targetResult.error);
  assert.ok(targetResult.data.user, "Supabase client must resolve the disposable target identity");
  assert.equal(targetResult.data.user.id, targetAuthUserId);
  assert.equal(targetResult.data.user.email, targetEmail);

  const rejectedResult = await supabase.auth.getUser("invalid-disposable-token");
  assert.ok(rejectedResult.error, "the local Auth API must reject unknown tokens");
  console.log("PASS: Supabase client resolves separate disposable actor and target identities and rejects invalid credentials");

  const [platformRole, councilAdminRole, council] = await Promise.all([
    prisma.role.findUnique({ where: { code: "PLATFORM_ADMIN" }, select: { id: true } }),
    prisma.role.findUnique({ where: { code: "COUNCIL_ADMIN" }, select: { id: true } }),
    prisma.council.create({
      data: { id: councilId, name: "Disposable Provisioning Council", slug: `provision-${councilId}`, timezone: "Africa/Nairobi", status: "ACTIVE" }
    })
  ]);
  assert.ok(platformRole, "PLATFORM_ADMIN role must be seeded");
  assert.ok(councilAdminRole, "COUNCIL_ADMIN role must be seeded");
  assert.equal(council.status, "ACTIVE");

  await prisma.appUser.create({
    data: {
      id: actorAppUserId,
      authUserId: actorAuthUserId,
      displayName: "Disposable Platform Actor",
      emailSnapshot: "platform-actor@example.test",
      status: "ACTIVE"
    }
  });
  const actorMembership = await prisma.membership.create({
    data: { appUserId: actorAppUserId, scope: "PLATFORM", status: "ACTIVE" }
  });
  await prisma.membershipRole.create({
    data: { membershipId: actorMembership.id, roleId: platformRole.id }
  });

  const parsed = parseCouncilAdminProvisionInput({
    authUserId: targetResult.data.user.id,
    displayName: "Disposable Council Administrator",
    email: targetResult.data.user.email,
    councilId,
    reason: "Automated isolated CI verification of council administrator provisioning"
  });
  assert.ok(parsed, "the actual provisioning input validator must accept the Auth identity");

  const denied = await provisionCouncilAdministratorForActor(prisma, randomUUID(), parsed);
  assert.equal(denied, "forbidden", "an identity without a platform profile must not provision council users");
  assert.equal(await prisma.appUser.count({ where: { authUserId: targetAuthUserId } }), 0);

  const outcome = await provisionCouncilAdministratorForActor(prisma, actorResult.data.user.id, parsed);
  assert.equal(outcome, "success", "an authorised platform administrator must provision the council administrator");

  const profile = await findAccessProfile(prisma, targetAuthUserId);
  assert.ok(profile, "application profile must be created from the authenticated Supabase identity");
  assert.equal(profile.emailSnapshot, targetEmail);
  assert.equal(profile.displayName, "Disposable Council Administrator");
  assert.equal(profile.memberships.length, 1);
  assert.equal(profile.memberships[0].scope, "COUNCIL");
  assert.equal(profile.memberships[0].councilId, councilId);
  assert.equal(profile.memberships[0].status, "ACTIVE");
  assert.deepEqual(profile.memberships[0].roles.map(({ role }) => role.code), ["COUNCIL_ADMIN"]);

  const context = resolveAccessContext(toAccessUser(profile), { type: "COUNCIL", councilId });
  assert.ok(context, "the provisioned identity must resolve an active council context");
  assert.equal(hasPermission(context, "council.workspace.read"), true);
  assert.equal(hasPermission(context, "council.assessments.workbooks.import"), true);
  assert.equal(hasPermission(context, "council.assessments.create"), true);
  assert.equal(hasPermission(context, "platform.workspace.read"), false);
  assert.equal(hasPermission(context, "platform.users.provision"), false);
  assert.equal(resolveAccessContext(toAccessUser(profile), { type: "COUNCIL", councilId: randomUUID() }), null);

  const auditCount = await prisma.auditEvent.count({
    where: { actorUserId: actorAppUserId, scopeType: "COUNCIL", scopeId: councilId, action: "COUNCIL_ADMIN_PROVISIONED" }
  });
  assert.equal(auditCount, 1, "successful provisioning must create one council-scoped audit event");
  console.log("PASS: authenticated identity provisions profile + active council membership + COUNCIL_ADMIN role + audit trail");

  const repeated = await provisionCouncilAdministratorForActor(prisma, actorAuthUserId, parsed);
  assert.equal(repeated, "already_provisioned", "repeated provisioning must not create duplicate membership-role links");
  assert.equal(await prisma.membership.count({ where: { appUserId: profile.id, councilId } }), 1);
  assert.equal(await prisma.membershipRole.count({ where: { membershipId: profile.memberships[0].id, roleId: councilAdminRole.id } }), 1);
  console.log("PASS: repeat provisioning is idempotently rejected without duplicate memberships or role links");
} finally {
  await prisma.auditEvent.deleteMany({
    where: { OR: [{ actorUserId: actorAppUserId }, { scopeId: councilId }] }
  });
  const fixtureMemberships = await prisma.membership.findMany({
    where: { OR: [{ appUserId: actorAppUserId }, { councilId }] },
    select: { id: true }
  });
  const fixtureMembershipIds = fixtureMemberships.map(({ id }) => id);
  if (fixtureMembershipIds.length > 0) {
    await prisma.membershipRole.deleteMany({ where: { membershipId: { in: fixtureMembershipIds } } });
  }
  await prisma.membership.deleteMany({
    where: { OR: [{ appUserId: actorAppUserId }, { councilId }] }
  });
  await prisma.appUser.deleteMany({
    where: { OR: [{ id: actorAppUserId }, { authUserId: targetAuthUserId }] }
  });
  await prisma.council.deleteMany({ where: { id: councilId } });
  const remainingProfiles = await prisma.appUser.count({ where: { OR: [{ id: actorAppUserId }, { authUserId: targetAuthUserId }] } });
  const remainingCouncils = await prisma.council.count({ where: { id: councilId } });
  const remainingMemberships = await prisma.membership.count({ where: { OR: [{ appUserId: actorAppUserId }, { councilId }] } });
  const remainingAudits = await prisma.auditEvent.count({ where: { OR: [{ actorUserId: actorAppUserId }, { scopeId: councilId }] } });
  assert.equal(remainingProfiles, 0, "all disposable application profiles must be removed");
  assert.equal(remainingCouncils, 0, "the disposable council must be removed");
  assert.equal(remainingMemberships, 0, "all disposable memberships must be removed");
  assert.equal(remainingAudits, 0, "all disposable audit events must be removed");
  console.log("PASS: all disposable profile, membership, role-link, audit and council fixtures cleaned up");
  await prisma.$disconnect();
  authServer.close();
  await once(authServer, "close");
}
