import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { createSchoolStream, setSchoolStreamStatus } from "@/app/actions/school-streams";
import { getSchoolStreamsWorkspace } from "@/lib/schools/stream-workspace";

export const metadata: Metadata = { title: "School class streams" };

const errors: Record<string, string> = {
  invalid_input: "Enter a valid stream code and name.",
  forbidden: "Your school membership does not permit stream management.",
  school_unavailable: "This school is no longer active.",
  stream_code_exists: "That stream code is already in use at this school.",
  stream_create_failed: "The stream could not be created. No success was recorded; try again.",
  stream_update_failed: "The stream status could not be updated. No change was recorded; try again.",
  stream_unavailable: "That class stream is no longer available.",
  forbidden: "Your school membership does not permit stream management."
};

export default async function SchoolStreamsPage({
  params,
  searchParams
}: {
  params: Promise<{ schoolId: string }>;
  searchParams: Promise<{ error?: string; result?: string }>;
}) {
  const [{ schoolId }, query] = await Promise.all([params, searchParams]);
  const result = await getSchoolStreamsWorkspace(schoolId);
  if (result.kind !== "ready" && result.kind !== "unavailable") {
    if (result.kind === "unauthenticated") redirect("/login");
    if (result.kind === "profile_missing") redirect("/workspace");
    notFound();
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">School administration</span>
        <form className="topbar-action" action={signOut}><button className="text-button" type="submit">Sign out</button></form>
      </header>
      {result.kind === "unavailable" ? (
        <>
          <section className="page-heading"><p className="eyebrow">SCHOOL SETUP</p><h1>Class streams unavailable</h1><p className="intro">Stream records could not be loaded. No school data has been displayed.</p></section>
          <section className="workspace-message workspace-message--error" role="alert"><h2>Application data unavailable</h2><p>Check the application database connection and try again.</p></section>
        </>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span>/</span><Link href={"/workspace/schools/" + schoolId}>{result.school.name}</Link><span>/</span><span>Class streams</span></nav>
          <section className="page-heading">
            <p className="eyebrow">SCHOOL SETUP</p>
            <h1>Class streams</h1>
            <p className="intro">Create and maintain the streams used to organise learners and assign assessment candidates. Stream codes are unique within this school. Deactivate streams that are no longer in use; existing assessment records are preserved.</p>
          </section>
          {query.result === "created" ? <p className="form-notice" role="status">Class stream created successfully.</p> : null}
          {query.result === "deactivated" ? <p className="form-notice" role="status">Stream deactivated. Existing assessment candidates and historical reports retain their stream association.</p> : null}
          {query.result === "reactivated" ? <p className="form-notice" role="status">Stream reactivated and available for new assignments and candidate selection.</p> : null}
          {query.result === "unchanged" ? <p className="form-notice" role="status">The stream already had that status.</p> : null}
          {query.error && errors[query.error] ? <p className="form-alert" role="alert">{errors[query.error]}</p> : null}
          {result.canManage ? (
            <section className="workspace-section" aria-labelledby="create-stream-title">
              <div className="section-heading"><h2 id="create-stream-title">Add a class stream</h2><p>For example: Grade 7 East</p></div>
              <form className="workspace-form" action={createSchoolStream}>
                <input type="hidden" name="schoolId" value={schoolId} />
                <label htmlFor="streamCode">Stream code</label>
                <input id="streamCode" name="code" required minLength={1} maxLength={20} pattern="[A-Za-z0-9][A-Za-z0-9_-]*" placeholder="e.g. G7E" autoComplete="off" />
                <p className="field-hint">Use a short identifier such as G7E, G7W or 8N.</p>
                <label htmlFor="streamName">Stream name</label>
                <input id="streamName" name="name" required minLength={2} maxLength={80} placeholder="e.g. Grade 7 East" />
                <button className="primary-button" type="submit">Add stream</button>
              </form>
            </section>
          ) : null}
          <section className="workspace-section workspace-section--spaced" aria-labelledby="streams-title">
            <div className="section-heading"><h2 id="streams-title">School streams</h2><p>{result.streams.filter((stream) => stream.status === "ACTIVE").length} active</p></div>
            {result.streams.length ? (
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Code</th><th scope="col">Stream name</th><th scope="col">Status</th>{result.canManage ? <th scope="col">Action</th> : null}</tr></thead>
                  <tbody>{result.streams.map((stream) => (
                    <tr key={stream.id}><td>{stream.code}</td><th scope="row">{stream.name}</th><td>{stream.status.toLowerCase()}</td>{result.canManage ? <td><form action={setSchoolStreamStatus}><input type="hidden" name="schoolId" value={schoolId} /><input type="hidden" name="streamId" value={stream.id} /><input type="hidden" name="status" value={stream.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"} /><button className="secondary-button" type="submit">{stream.status === "ACTIVE" ? "Deactivate" : "Reactivate"}</button></form></td> : null}</tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="empty-state">No streams have been created yet. Add the school&apos;s classes and streams before selecting assessment candidates.</p>}
          </section>
        </>
      )}
      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href={"/workspace/schools/" + schoolId}>Back to school workspace</Link></footer>
    </main>
  );
}
