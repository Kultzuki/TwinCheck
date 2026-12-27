import { Suspense } from "react";
import { AlertTriangle, ArrowLeft, Compass } from "lucide-react";
import { WorkspaceLink } from "@/components/ui/WorkspaceLink";

export default function NotFoundPage() {
  return (
    <div className="max-w-xl w-full mx-auto px-4 py-16">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="text-[22px] font-semibold text-[var(--ink-primary)]">
          Forest alert or page not found
        </h1>
        <p className="text-[14.5px] text-[var(--ink-secondary)] leading-relaxed">
          That alert ID or page does not exist in this Madre de Dios dataset (29 archived alerts).
          Return to the main alert queue to pick a valid alert.
        </p>
        <Suspense fallback={null}>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <WorkspaceLink
              href="/"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white text-[14px] font-semibold"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Return to alerts queue</span>
            </WorkspaceLink>
            <WorkspaceLink
              href="/how-it-works"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-page)] border border-[var(--border-soft)] text-[var(--ink-primary)] text-[14px] font-medium hover:bg-[var(--bg-subtle)]"
            >
              <Compass className="w-4 h-4 text-[var(--brand-forest)]" aria-hidden="true" />
              <span>How it works</span>
            </WorkspaceLink>
          </div>
        </Suspense>
      </div>
    </div>
  );
}
