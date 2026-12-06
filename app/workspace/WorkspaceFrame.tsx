"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { signOut } from "@/app/actions/auth";

type IconName = "home" | "building" | "users" | "user" | "columns" | "clipboard" | "landmark" | "chart" | "upload" | "map";
type NavItem = { href: string; label: string; icon: IconName };

function NavigationIcon({ name }: { name: IconName }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" {...common}>
      {name === "home" ? <><path d="m3 10 9-7 9 7" /><path d="M5 9v12h14V9M9 21v-7h6v7" /></> : null}
      {name === "building" ? <><rect x="4" y="3" width="16" height="18" rx="1.5" /><path d="M8 7h2m4 0h2M8 11h2m4 0h2M8 15h2m4 0h2M10 21v-3h4v3" /></> : null}
      {name === "users" ? <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a4 4 0 0 1 3 4v2" /></> : null}
      {name === "user" ? <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></> : null}
      {name === "columns" ? <><rect x="3" y="4" width="8" height="16" rx="1" /><rect x="13" y="4" width="8" height="16" rx="1" /></> : null}
      {name === "clipboard" ? <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V2h6v2M8 10h8M8 14h8M8 18h5" /></> : null}
      {name === "landmark" ? <><path d="m3 9 9-6 9 6M4 10h16M5 10v9m4-9v9m6-9v9m4-9v9M3 21h18" /></> : null}
      {name === "chart" ? <><path d="M4 20V4M4 20h17" /><rect x="7" y="12" width="3" height="5" rx=".5" /><rect x="13" y="8" width="3" height="9" rx=".5" /><rect x="19" y="5" width="2" height="12" rx=".5" /></> : null}
      {name === "upload" ? <><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" /></> : null}
      {name === "map" ? <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></> : null}
    </svg>
  );
}

export function WorkspaceFrame({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [actionStatus, setActionStatus] = useState("");
  const searchKey = searchParams.toString();

  useEffect(() => {
    setActionStatus("");
    document.querySelectorAll<HTMLFormElement>(".workspace-content form[aria-busy=true]").forEach((form) => form.removeAttribute("aria-busy"));
  }, [pathname, searchKey]);

  function handleWorkspaceSubmit(event: React.FormEvent<HTMLDivElement>) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.hasAttribute("action") || form.hasAttribute("data-local-feedback")) return;
    if (form.hasAttribute("aria-busy")) {
      event.preventDefault();
      return;
    }

    const isUpload = form.enctype === "multipart/form-data" || Boolean(form.querySelector('input[type="file"]'));
    setActionStatus(isUpload ? "Uploading your file. Please wait…" : "Saving your changes. Please wait…");
    form.setAttribute("aria-busy", "true");
  }

  const parts = pathname.split("/").filter(Boolean);
  const items: NavItem[] = [{ href: "/workspace", label: "My workspaces", icon: "home" }];

  if (parts[1] === "schools" && parts[2]) {
    const base = "/workspace/schools/" + parts[2];
    items.push(
      { href: base, label: "School overview", icon: "building" },
      { href: base + "/learners", label: "Learner register", icon: "users" },
      { href: base + "/staff", label: "Staff and teachers", icon: "user" },
      { href: base + "/streams", label: "Class streams", icon: "columns" },
      { href: base + "/teaching-assignments", label: "Teaching assignments", icon: "clipboard" }
    );
    if (parts[3] === "assessments" && parts[4]) {
      items.push({ href: base + "/assessments/" + parts[4], label: "Assessment results", icon: "clipboard" });
    }
  } else if (parts[1] === "councils" && parts[2]) {
    const base = "/workspace/councils/" + parts[2];
    items.push({ href: base, label: "Council overview", icon: "landmark" });
    if (parts[3] === "assessments" && parts[4]) {
      const assessment = base + "/assessments/" + parts[4];
      items.push(
        { href: assessment, label: "Assessment setup", icon: "clipboard" },
        { href: assessment + "/reports", label: "Reports", icon: "chart" },
        { href: assessment + "/imports/new", label: "Workbook intake", icon: "upload" }
      );
    }
  } else if (parts[1] === "platform") {
    items.push(
      { href: "/workspace/platform", label: "Platform administration", icon: "building" },
      { href: "/workspace/platform/geography", label: "Administrative geography", icon: "map" }
    );
  }

  return (
    <div className="workspace-app-shell">
      <aside className="app-sidebar" aria-label="Main navigation">
        <Link className="sidebar-brand" href="/workspace" aria-label="Softflix workspace home">
          <span className="brand-mark">S</span>
          <span><strong>SOFTFLIX</strong><small>ASSESSMENT PLATFORM</small></span>
        </Link>
        <div className="sidebar-caption">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Workspace pages">
          {items.map((item) => {
            const active = pathname === item.href || (item.href !== "/workspace" && item.href.split("/").filter(Boolean).length > 3 && pathname.startsWith(item.href + "/"));
            return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} title={item.label}><span className="nav-symbol"><NavigationIcon name={item.icon} /></span><span>{item.label}</span></Link>;
          })}
        </nav>
        <div className="sidebar-note"><span className="sidebar-note-dot" /><div><strong>Assessment operations</strong><small>Collection · Consolidation · Reporting</small></div></div>
        <div className="sidebar-bottom"><Link href="/">View public home</Link><span>© Softflix</span></div>
      </aside>
      <div className="workspace-main">
        <header className="app-topbar">
          <div><span className="topbar-kicker">SOFTFLIX / WORKSPACE</span><strong>Assessment operations</strong></div>
          <div className="app-topbar-actions">
            <span className="workspace-action-feedback" role="status" aria-live="polite" aria-atomic="true">
              {actionStatus ? <><span className="workspace-action-spinner" aria-hidden="true" />{actionStatus}</> : null}
            </span>
            <form action={signOut}><button className="signout-button" type="submit">Sign out <span aria-hidden="true">↗</span></button></form>
          </div>
        </header>
        <div className="workspace-content" onSubmitCapture={handleWorkspaceSubmit}>{children}</div>
      </div>
    </div>
  );
}
