import type { Metadata } from "next";
import { Suspense } from "react";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "./globals.css";
import { TopNav } from "@/components/TopNav";
import { WorkspaceProvider } from "@/components/WorkspaceProvider";

export const metadata: Metadata = {
  title: "TwinCheck · Forest Alert Review",
  description:
    "Review satellite forest alerts, compare dated imagery with similar nearby forests, and document clear, accountable decisions.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--ink-primary)]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[80] focus:px-4 focus:py-2 focus:rounded-md focus:bg-[var(--brand-forest)] focus:text-white focus:font-medium"
        >
          Skip to main content
        </a>
        <Suspense fallback={null}>
          <WorkspaceProvider>
            <TopNav />
            <main id="main-content" className="flex-1 flex flex-col min-h-0">
              {children}
            </main>
          </WorkspaceProvider>
        </Suspense>
      </body>
    </html>
  );
}
