import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Set DATABASE_URL to the intended development database before seeding access-control reference data.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 8_000, query_timeout: 12_000 })
});

const permissions = [
  { code: "council.workspace.read", description: "View the council administration overview and its assessment summary." },
  { code: "council.assessments.create", description: "Create draft assessments within the assigned council." },
  { code: "council.assessments.configure", description: "Configure dates, learning areas and participating school grades before opening an assessment." },
  { code: "council.assessments.open", description: "Open a configured assessment after its scheduled start and school participation acceptance." },
  { code: "council.assessments.close", description: "Close an open assessment to further school submissions after its scheduled closing time." },
  { code: "council.assessments.workbooks.import", description: "Upload, map, reconcile and commit consolidated council workbooks into school draft submission revisions." },
  { code: "council.reports.consolidate", description: "Generate and view council assessment consolidation previews from accepted school revisions." },
  { code: "council.reports.approve", description: "Submit consolidation reports for review and independently approve, return or reject report runs within the assigned council." },
  { code: "council.reports.publish", description: "Publish approved council reports and supersede an existing publication with a corrected version." },
  { code: "council.assessments.submissions.review", description: "Verify, return or accept school submissions within the assigned council." },
  { code: "school.workspace.read", description: "View the school workspace and its assessment participation." },
  { code: "school.assessments.respond", description: "Accept or decline configured assessment invitations for the assigned school." },
  { code: "school.learners.manage", description: "Maintain the active learner register for the assigned school." },
  { code: "school.assessments.candidates.manage", description: "Select actively enrolled learners for accepted grades in an open assessment." },
  { code: "school.assessments.results.enter", description: "Enter and correct draft learning-area results for selected candidates in an open assessment." },
  { code: "school.assessments.results.import", description: "Upload, map, validate, correct and commit workbook results into an editable school draft revision." },
  { code: "school.assessments.submit", description: "Submit a complete draft assessment revision to the assigned council." },
  { code: "platform.workspace.read", description: "View the platform administration workspace." },
  { code: "platform.users.provision", description: "Provision application profiles and council administrator memberships." },
  { code: "platform.geography.manage", description: "Import and manage the platform-wide administrative geography hierarchy and effective-dated school assignments." }
] as const;

const roles = [
  { code: "COUNCIL_ADMIN", name: "Council Administrator", description: "Can administer council workspaces, create and configure draft assessments, and open assessments after readiness checks.", permissionCodes: ["council.workspace.read", "council.assessments.create", "council.assessments.configure", "council.assessments.open", "council.assessments.close", "council.reports.consolidate", "council.reports.approve", "council.reports.publish", "council.assessments.submissions.review", "council.assessments.workbooks.import"] },
  { code: "PLATFORM_ADMIN", name: "Platform Administrator", description: "Can access platform administration and provision organisation administrator memberships.", permissionCodes: ["platform.workspace.read", "platform.users.provision", "platform.geography.manage"] },
  { code: "SCHOOL_ADMIN", name: "School Administrator", description: "Can manage the school learner register, respond to assessment invitations, select candidates and enter draft results.", permissionCodes: ["school.workspace.read", "school.assessments.respond", "school.learners.manage", "school.assessments.candidates.manage", "school.assessments.results.enter", "school.assessments.results.import", "school.assessments.submit"] }
] as const;

try {
  const permissionIds = new Map<string, string>();
  for (const item of permissions) {
    const saved = await prisma.permission.upsert({
      where: { code: item.code },
      create: item,
      update: { description: item.description }
    });
    permissionIds.set(item.code, saved.id);
  }

  for (const item of roles) {
    const role = await prisma.role.upsert({
      where: { code: item.code },
      create: { code: item.code, name: item.name, description: item.description },
      update: { name: item.name, description: item.description }
    });
    for (const code of item.permissionCodes) {
      const permissionId = permissionIds.get(code);
      if (!permissionId) throw new Error("Missing permission reference: " + code);
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        create: { roleId: role.id, permissionId },
        update: {}
      });
    }
  }

  process.stdout.write("Access reference data ready: PLATFORM_ADMIN, COUNCIL_ADMIN and SCHOOL_ADMIN roles, including learner management, draft result entry and school submission permissions, plus council submission review.\n");
} finally {
  await prisma.$disconnect();
}