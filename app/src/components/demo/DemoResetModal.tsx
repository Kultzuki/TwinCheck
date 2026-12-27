"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, ShieldCheck } from "lucide-react";
import { AccessibleModal } from "@/components/ui/AccessibleModal";
import { DemoStatsSkeleton } from "@/components/ui/Skeletons";
import { WORKSPACE_HEADER } from "@/lib/workspace";

interface DemoStats {
  event_count: number;
  decision_count: number;
  annotation_count: number;
  cases_touched: number;
  last_reset_at: string | null;
}

interface DemoResetModalProps {
  open: boolean;
  onClose: () => void;
  onResetComplete: (message: string) => void;
}

export function DemoResetModal({
  open,
  onClose,
  onResetComplete,
}: DemoResetModalProps) {
  const [stats, setStats] = useState<DemoStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingStats(true);
    setError(null);
    fetch("/api/demo/status")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setStats(data as DemoStats);
      })
      .catch(() => {
        if (!cancelled) setError("Could not inspect demonstration workspace records.");
      })
      .finally(() => {
        if (!cancelled) setLoadingStats(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleConfirmReset = async () => {
    setResetting(true);
    setError(null);
    try {
      const res = await fetch("/api/demo/reset", {
        method: "POST",
        headers: {
          [WORKSPACE_HEADER]: "demo",
        },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not reset demonstration workspace.");
      }
      onResetComplete(
        `Demonstration workspace reset (${data.cleared_events} demo event${
          data.cleared_events === 1 ? "" : "s"
        } and ${data.cleared_annotations} demo map note${
          data.cleared_annotations === 1 ? "" : "s"
        } cleared). Normal review records were not touched.`
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Reset failed. Existing demonstration records were preserved."
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <AccessibleModal
      open={open}
      onClose={onClose}
      title="Reset demonstration workspace"
      subtitle="Clears only simulated records in the isolated demonstration database so you can start a fresh walkthrough."
    >
      <div className="space-y-4 text-[14px]">
        <div className="bg-[var(--status-positive-bg)] border border-[var(--status-positive-border)] rounded-xl p-3.5 text-[#14532d] flex items-start gap-2.5">
          <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <strong>Normal review workspace is protected:</strong> Your genuine saved review
            decisions, annotations, and SHA-256 audit chains live in a separate database and will{" "}
            <strong>never</strong> be modified or deleted by a demo reset.
          </div>
        </div>

        <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-2">
          <div className="text-[12.5px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            What will be cleared from the demonstration database
          </div>
          {loadingStats ? (
            <DemoStatsSkeleton />
          ) : stats ? (
            <ul className="space-y-1 text-[var(--ink-primary)]">
              <li>
                • <strong>{stats.event_count}</strong> demonstration review / Watchdog event
                {stats.event_count === 1 ? "" : "s"} ({stats.decision_count} decision
                {stats.decision_count === 1 ? "" : "s"})
              </li>
              <li>
                • <strong>{stats.annotation_count}</strong> demonstration map note
                {stats.annotation_count === 1 ? "" : "s"}
              </li>
              <li>
                • Across <strong>{stats.cases_touched}</strong> alert
                {stats.cases_touched === 1 ? "" : "s"}
              </li>
            </ul>
          ) : (
            <p className="text-[var(--ink-secondary)]">Ready to clear demonstration records.</p>
          )}
          <p className="text-[12.5px] text-[var(--ink-muted)] pt-1">
            All real archived satellite imagery, spatial twins, and Watchdog rules remain unchanged.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] rounded-xl p-3 text-[var(--status-danger)] flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[var(--border-soft)]">
          <button
            type="button"
            onClick={onClose}
            disabled={resetting}
            className="px-4 py-2 rounded-xl text-[14px] font-medium bg-white border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmReset}
            disabled={resetting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[14px] font-semibold bg-[#92400e] hover:bg-[#78350f] text-white disabled:opacity-50 transition-colors"
          >
            {resetting ? (
              <>
                <RotateCcw className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Resetting...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Confirm demo reset</span>
              </>
            )}
          </button>
        </div>
      </div>
    </AccessibleModal>
  );
}
