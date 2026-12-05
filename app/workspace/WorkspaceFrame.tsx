"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/actions/auth";

type NavItem = { href: string; label: string; symbol: string };

export function WorkspaceFrame({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const parts = pathname.split("/").filter(Boolean);
  const items: NavItem[] = [{ href: "/workspace", label: "My workspaces", symbol: "⌂" }];

  if (parts[1] === "schools" && parts[2]) {
    const base = "/workspace/schools/" + parts[2];
    items.push(
      { href: base, label: "School overview", symbol: "▤" },
      { href: base + "/learners", label: "Learner register", symbol: "♙" },
      { href: base + "/staff", label: "Staff and teachers", symbol: "♧" },
      { href: base + "/streams", label: "Class streams", symbol: "▦" }
    );
    if (parts[3] === "assessments" && parts[4]) {
      items.push({ href: base + "/assessments/" + parts[4], label: "Assessment results", symbol: "▥" });
    }
  } else if (parts[1] === "councils" && parts[2]) {
    const base = "/workspace/councils/" + parts[2];
    items.push({ href: base, label: "Council overview", symbol: "▤" });
    if (parts[3] === "assessments" && parts[4]) {
      const assessment = base + "/assessments/" + parts[4];
      items.push(
        { href: assessment, label: "Assessment setup", symbol: "▥" },
        { href: assessment + "/reports", label: "Reports", symbol: "▧" },
        { href: assessment + "/imports/new", label: "Workbook intake", symbol: "⇧" }
      );
    }
  } else if (parts[1] === "platform") {
    items.push(
      { href: "/workspace/platform", label: "Platform administration", symbol: "▦" },
      { href: "/workspace/platform/geography", label: "Administrative geography", symbol: "⌖" }
    );
  } else {
    items.push({ href: "/workspace/platform", label: "Platform administration", symbol: "▦" });
  }

  return (
    <div className="workspace-app-shell">
      <aside className="app-sidebar" aria-label="Main navigation">
        <Link className="sidebar-brand" href="/workspace" aria-label="Softflix workspace home">
          <span className="brand-mark">S</span>
          <span><strong>SOFTFLIX</strong><small>ASSESSMENT PLATFORM</small></span>
        </Link>
        <div className="sidebar-caption">WORKSPACE</div>
        <nav className="sidebar-nav">
          {items.map((item) => {
            const active = pathname === item.href || (item.href !== "/workspace" && item.href.split("/").filter(Boolean).length > 3 && pathname.startsWith(item.href + "/"));
            return <Link key={item.href} href={item.href} aria-label={item.label} aria-current={active ? "page" : undefined}><span className="nav-symbol" aria-hidden="true">{item.symbol}</span><span>{item.label}</span></Link>;
          })}
        </nav>
        <div className="sidebar-note"><span className="sidebar-note-dot" /><div><strong>Assessment operations</strong><small>Collection · Consolidation · Reporting</small></div></div>
        <div className="sidebar-bottom"><Link href="/">View public home</Link><span>© Softflix</span></div>
      </aside>
      <div className="workspace-main">
        <header className="app-topbar">
          <div><span className="topbar-kicker">SOFTFLIX / WORKSPACE</span><strong>Assessment operations</strong></div>
          <form action={signOut}><button className="signout-button" type="submit">Sign out <span aria-hidden="true">↗</span></button></form>
        </header>
        <div className="workspace-content">{children}</div>
      </div>
    </div>
  );
}
