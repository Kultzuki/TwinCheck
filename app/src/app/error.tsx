"use client";

import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";
import { WorkspaceLink } from "@/components/ui/WorkspaceLink";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="max-w-xl w-full mx-auto px-4 py-16">
      <div
        role="alert"
        className="bg-[var(--bg-surface)] border border-[var(--status-danger-border)] rounded-2xl p-8 text-center space-y-4"
      >
        <div className="w-12 h-12 rounded-2xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="text-[22px] font-semibold text-[var(--ink-primary)]">
          Something interrupted this view
        </h1>
        <p className="text-[14.5px] text-[var(--ink-secondary)] leading-relaxed">
          {error.message ||
            "An unexpected error occurred while loading this view. Your saved review history was not deleted."}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white text-[14px] font-semibold"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Try again</span>
          </button>
          <WorkspaceLink
            href="/"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-page)] border border-[var(--border-soft)] text-[var(--ink-primary)] text-[14px] font-medium hover:bg-[var(--bg-subtle)]"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Return to alerts queue</span>
          </WorkspaceLink>
        </div>
      </div>
    </div>
  );
}
