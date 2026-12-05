import "./workspace-shell.css";
import { WorkspaceFrame } from "@/app/workspace/WorkspaceFrame";

export default function WorkspaceLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <WorkspaceFrame>{children}</WorkspaceFrame>;
}
