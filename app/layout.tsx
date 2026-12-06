import type { Metadata } from "next";
import "./globals.css";
import "./design-system.css";

export const metadata: Metadata = {
  title: { default: "Softflix Assessment Platform", template: "%s | Softflix Assessment Platform" },
  description: "Assessment collection, validation, consolidation, analytics and reporting for education councils."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
