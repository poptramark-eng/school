import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { provisionCouncilAdministrator, provisionSchoolAdministrator } from "@/app/actions/platform";
import { getPlatformWorkspace } from "@/lib/authz/platform";

export const metadata: Metadata = { title: "Platform administration" };

const errorMessages: Record<string, string> = {
  invalid_input: "Check the identity UUID, name, email, council and reason. Some values are missing or invalid.",
  invalid_school_input: "Check the identity UUID, name, email, school and reason. Some values are missing or invalid.",
  school_unavailable: "The selected school is not active or could not be found.",
  school_role_missing: "The SCHOOL_ADMIN role has not been seeded. Run the approved access reference-data seed first.",
  ambiguous_school_membership: "Multiple memberships exist for this user and school. Resolve the duplicate records before proceeding.",
  school_membership_not_active: "This user already has a non-active membership in the selected school. Reactivation is not part of this workflow.",
  already_school_admin: "This user already has the School Administrator role in that school.",
  school_provisioning_failed: "School administrator provisioning failed. No success was recorded; check the application logs.",
  forbidden: "Your platform administration permission is no longer active.",
  council_unavailable: "The selected council is not active or could not be found.",
  configuration_missing: "The COUNCIL_ADMIN role has not been seeded. Run the approved access reference-data seed first.",
  profile_inactive: "The existing application profile is inactive. It must be reviewed before granting a membership.",
  membership_not_active: "This user already has a non-active membership in the selected council. Reactivation is not part of this workflow.",
  ambiguous_membership: "Multiple memberships exist for this user and council. Resolve the duplicate records before proceeding.",
  already_provisioned: "This user already has the Council Administrator role in that council.",
  provisioning_failed: "Provisioning failed. No success was recorded; check the application logs and try again."
};

export default async function PlatformWorkspacePage({
  searchParams
}: { searchParams: Promise<{ error?: string; provisioned?: string; schoolProvisioned?: string }> }) {
  const query = await searchParams;
  const result = await getPlatformWorkspace();
  if (result.kind === "unauthenticated") redirect("/login");
  if (result.kind === "forbidden") notFound();

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Platform administration</span>
        <form className="topbar-action" action={signOut}><button className="text-button" type="submit">Sign out</button></form>
      </header>

      {result.kind === "unavailable" ? (
        <>
          <section className="page-heading"><p className="eyebrow">PLATFORM ADMINISTRATION</p><h1>Workspace unavailable</h1><p className="intro">Platform records could not be loaded. No administration data has been displayed.</p></section>
          <section className="workspace-message workspace-message--error" role="alert"><h2>Application data unavailable</h2><p>Check the database connection and try again.</p></section>
        </>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span aria-hidden="true">/</span><span>Platform administration</span></nav>
          <section className="page-heading"><p className="eyebrow">PLATFORM ADMINISTRATION</p><h1>Platform administration</h1><p className="intro">Provision application profiles and council administrator memberships. Access to this workspace is restricted to active platform administrators.</p></section>
          {query.provisioned === "1" ? <p className="form-notice" role="status">Council administrator membership provisioned and recorded in the audit log.</p> : null}
          {query.schoolProvisioned === "1" ? <p className="form-notice" role="status">School administrator membership provisioned and recorded in the audit log.</p> : null}
          {query.error && errorMessages[query.error] ? <p className="form-alert" role="alert">{errorMessages[query.error]}</p> : null}

          <section className="workspace-section" aria-labelledby="geography-admin-title">
            <div className="section-heading"><h2 id="geography-admin-title">Administrative geography</h2><p>Shared school location hierarchy</p></div>
            <p className="form-help">Import and review the Region, County, Subcounty, Zone and Cluster hierarchy and effective-dated school assignments. Assessment-time snapshots remain immutable.</p>
            <p><Link className="primary-link" href="/workspace/platform/geography">Manage geography</Link></p>
          </section>

          <section className="workspace-section" aria-labelledby="provision-title">
            <div className="section-heading"><h2 id="provision-title">Provision a council administrator</h2><p>Requires an existing Supabase Auth identity</p></div>
            <div className="admin-form-wrap">
              <p className="form-help">This creates or reuses an application profile and grants the Council Administrator role in one active council. It does not create a Supabase login, send an invitation or change the user’s password. Obtain the identity UUID from the trusted Supabase Auth administration process.</p>
              {result.councils.length > 0 ? (
                <form className="admin-form" action={provisionCouncilAdministrator}>
                  <label htmlFor="authUserId">Supabase Auth user UUID</label>
                  <input id="authUserId" name="authUserId" required maxLength={36} minLength={36} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
                  <label htmlFor="displayName">Display name</label>
                  <input id="displayName" name="displayName" required minLength={2} maxLength={120} autoComplete="name" />
                  <label htmlFor="email">Email address</label>
                  <input id="email" name="email" type="email" required maxLength={254} autoComplete="email" />
                  <label htmlFor="councilId">Council</label>
                  <select id="councilId" name="councilId" required defaultValue="">
                    <option value="" disabled>Select an active council</option>
                    {result.councils.map((council) => <option key={council.id} value={council.id}>{council.name}</option>)}
                  </select>
                  <label htmlFor="reason">Provisioning reason</label>
                  <textarea id="reason" name="reason" required minLength={8} maxLength={500} rows={3} placeholder="Record the appointment or approval supporting this access." />
                  <button className="primary-button" type="submit">Provision council administrator</button>
                </form>
              ) : <p className="empty-state">There are no active councils available for assignment.</p>}
            </div>
          </section>


          <section className="workspace-section workspace-section--spaced" aria-labelledby="school-provision-title">
            <div className="section-heading"><h2 id="school-provision-title">Provision a school administrator</h2><p>Requires an existing Supabase Auth identity and an active school</p></div>
            <div className="admin-form-wrap">
              <p className="form-help">This links an existing Supabase Auth identity to an active school and grants the School Administrator role. It does not create a login, send an email or change credentials. School administrators can view their school&apos;s configured assessment invitations and accept or decline participation.</p>
              {result.schools.length > 0 ? (
                <form className="admin-form" action={provisionSchoolAdministrator}>
                  <label htmlFor="schoolAuthUserId">Supabase Auth user UUID</label>
                  <input id="schoolAuthUserId" name="authUserId" required maxLength={36} minLength={36} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
                  <label htmlFor="schoolDisplayName">Display name</label>
                  <input id="schoolDisplayName" name="displayName" required minLength={2} maxLength={120} autoComplete="name" />
                  <label htmlFor="schoolEmail">Email address</label>
                  <input id="schoolEmail" name="email" type="email" required maxLength={254} autoComplete="email" />
                  <label htmlFor="schoolId">School</label>
                  <select id="schoolId" name="schoolId" required defaultValue="">
                    <option value="" disabled>Select an active school</option>
                    {result.schools.map((school) => <option key={school.id} value={school.id}>{school.name}{school.officialCode ? " · " + school.officialCode : ""}</option>)}
                  </select>
                  <label htmlFor="schoolReason">Provisioning reason</label>
                  <textarea id="schoolReason" name="reason" required minLength={8} maxLength={500} rows={3} placeholder="Record the school administrator appointment or approval." />
                  <button className="primary-button" type="submit">Provision school administrator</button>
                </form>
              ) : <p className="empty-state">There are no active schools available for assignment.</p>}
            </div>
          </section>

          <section className="workspace-section workspace-section--spaced" aria-labelledby="users-title">
            <div className="section-heading"><h2 id="users-title">Application profiles</h2><p>Most recent 100 profiles</p></div>
            {result.users.length > 0 ? (
              <div className="table-scroll"><table>
                <thead><tr><th scope="col">User</th><th scope="col">Account status</th><th scope="col">Council memberships</th><th scope="col">School memberships</th><th scope="col">Created</th></tr></thead>
                <tbody>{result.users.map((user) => (
                  <tr key={user.id}>
                    <th scope="row">{user.displayName}<span className="table-secondary">{user.email ?? "No email snapshot"}</span></th>
                    <td>{user.status.toLowerCase()}</td>
                    <td>{user.councilMemberships.length ? user.councilMemberships.map((membership, index) => <span className="membership-line" key={membership.councilName + index}>{membership.councilName} — {membership.status.toLowerCase()}</span>) : "None"}</td>
                    <td>{user.schoolMemberships.length ? user.schoolMemberships.map((membership, index) => <span className="membership-line" key={membership.schoolName + index}>{membership.schoolName} — {membership.status.toLowerCase()}</span>) : "None"}</td>
                    <td>{new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }).format(user.createdAt)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <p className="empty-state">No application profiles have been provisioned yet.</p>}
          </section>
          <section className="workspace-message workspace-message--subtle"><h2>Provisioning controls</h2><p>Only existing Supabase Auth identities can be linked. Council and school administrator memberships are granted separately to active organisations. Non-active existing memberships are not reactivated automatically. Every profile and role grant is recorded in the append-only audit log.</p><p className="muted-line">Signed in as {result.actorName}</p></section>
        </>
      )}
      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href="/workspace">Back to your workspaces</Link></footer>
    </main>
  );
}