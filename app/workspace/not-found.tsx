import Link from "next/link";

export default function WorkspaceNotFound() {
  return (
    <main className="workspace-error" aria-labelledby="workspace-not-found-title">
      <p className="eyebrow">WORKSPACE</p>
      <h1 id="workspace-not-found-title">This workspace page isn’t available</h1>
      <p>The page may have moved, the record may no longer be available, or you may not have access to it.</p>
      <div className="workspace-error-actions">
        <Link className="primary-link" href="/workspace">Return to your workspaces</Link>
      </div>
    </main>
  );
}
