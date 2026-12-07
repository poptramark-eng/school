import "dotenv/config";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Set DATABASE_URL to the intended development database before seeding access-control reference data.");
}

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
  { code: "school.streams.manage", description: "Create and maintain class streams for the assigned school." },
  { code: "school.staff.manage", description: "Invite and manage teacher memberships for the assigned school." },
  { code: "school.assessments.candidates.manage", description: "Select actively enrolled learners for accepted grades in an open assessment." },
  { code: "school.assessments.results.enter", description: "Enter and correct draft learning-area results for selected candidates in an open assessment." },
  { code: "school.assessments.results.read", description: "View published assessment results within the assigned school and teaching assignments." },
  { code: "school.assessments.results.import", description: "Upload, map, validate, correct and commit workbook results into an editable school draft revision." },
  { code: "school.assessments.submit", description: "Submit a complete draft assessment revision to the assigned council." },
  { code: "platform.workspace.read", description: "View the platform administration workspace." },
  { code: "platform.users.provision", description: "Provision application profiles and council administrator memberships." },
  { code: "platform.geography.manage", description: "Import and manage the platform-wide administrative geography hierarchy and effective-dated school assignments." }
] as const;

const roles = [
  { code: "COUNCIL_ADMIN", name: "Council Administrator", description: "Can administer council workspaces, create and configure draft assessments, and open assessments after readiness checks.", permissionCodes: ["council.workspace.read", "council.assessments.create", "council.assessments.configure", "council.assessments.open", "council.assessments.close", "council.reports.consolidate", "council.reports.approve", "council.reports.publish", "council.assessments.submissions.review", "council.assessments.workbooks.import"] },
  { code: "PLATFORM_ADMIN", name: "Platform Administrator", description: "Can access platform administration and provision organisation administrator memberships.", permissionCodes: ["platform.workspace.read", "platform.users.provision", "platform.geography.manage"] },
  { code: "SCHOOL_ADMIN", name: "School Administrator", description: "Can manage school setup, staff, the learner register, assessment participation and submission.", permissionCodes: ["school.workspace.read", "school.assessments.respond", "school.learners.manage", "school.streams.manage", "school.staff.manage", "school.assessments.candidates.manage", "school.assessments.results.enter", "school.assessments.results.read", "school.assessments.results.import", "school.assessments.submit"] },
  { code: "SCHOOL_TEACHER", name: "School Teacher", description: "Can enter draft results only for assigned learning areas and class streams at each assigned school.", permissionCodes: ["school.workspace.read", "school.assessments.results.enter", "school.assessments.results.read"] }
] as const;

const client = new pg.Client({
  connectionString,
  connectionTimeoutMillis: 8_000,
  query_timeout: 12_000
});

try {
  await client.connect();
  await client.query("BEGIN");

  try {
    const permissionIds = new Map<string, string>();
    for (const item of permissions) {
      const saved = await client.query(
        `INSERT INTO public.permission (code, description)
         VALUES ($1, $2)
         ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description
         RETURNING id`,
        [item.code, item.description]
      );
      permissionIds.set(item.code, saved.rows[0].id);
    }

    for (const item of roles) {
      const saved = await client.query(
        `INSERT INTO public.role (code, name, description)
         VALUES ($1, $2, $3)
         ON CONFLICT (code) DO UPDATE
           SET name = EXCLUDED.name, description = EXCLUDED.description
         RETURNING id`,
        [item.code, item.name, item.description]
      );
      const roleId = saved.rows[0].id;

      for (const code of item.permissionCodes) {
        const permissionId = permissionIds.get(code);
        if (!permissionId) throw new Error("Missing permission reference: " + code);

        await client.query(
          `INSERT INTO public.role_permission (role_id, permission_id)
           VALUES ($1, $2)
           ON CONFLICT (role_id, permission_id) DO NOTHING`,
          [roleId, permissionId]
        );
      }
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }

  process.stdout.write("Access reference data ready: 4 roles, 23 permissions and 26 role-permission links.\n");
} finally {
  await client.end().catch(() => undefined);
}
