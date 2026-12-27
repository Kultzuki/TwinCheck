"use client";

import { ArrowRight, Cloud, Compass, Play, RotateCcw, Trees, X } from "lucide-react";
import { AccessibleModal } from "@/components/ui/AccessibleModal";

interface FirstVisitIntroProps {
  open: boolean;
  variant?: "inline" | "modal";
  onStartGuided: () => void;
  onExploreAlerts: () => void;
  onSkip: () => void;
}

function IntroBody({
  onStartGuided,
  onExploreAlerts,
  onSkip,
  compact,
}: {
  onStartGuided: () => void;
  onExploreAlerts: () => void;
  onSkip: () => void;
  compact?: boolean;
}) {
  return (
    <div className="space-y-3.5">
      <div className={`grid grid-cols-1 ${compact ? "md:grid-cols-4" : "sm:grid-cols-2"} gap-2.5 text-[13.5px]`}>
        <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-3 space-y-1">
          <div className="font-semibold text-[var(--brand-forest)] flex items-center gap-1.5">
            <Trees className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>What TwinCheck does</span>
          </div>
          <p className="text-[var(--ink-secondary)] leading-relaxed text-[13px]">
            Combines dated satellite photos, nearby forest comparisons, and auditable decisions for
            29 alerts in Madre de Dios.
          </p>
        </div>

        <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-3 space-y-1">
          <div className="font-semibold text-[var(--brand-forest)] flex items-center gap-1.5">
            <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Why alerts mislead</span>
          </div>
          <p className="text-[var(--ink-secondary)] leading-relaxed text-[13px]">
            Clouds, seasonal browning, and river sandbars trigger false alarms—while real clearings
            can be dismissed too early.
          </p>
        </div>

        <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-3 space-y-1">
          <div className="font-semibold text-[var(--brand-forest)] flex items-center gap-1.5">
            <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>How to investigate</span>
          </div>
          <p className="text-[var(--ink-secondary)] leading-relaxed text-[13px]">
            Compare before-and-after images, check nearby forests, review cloud/radar checks, and
            record your decision.
          </p>
        </div>

        <div className="bg-[var(--bg-sage)] border border-[#c6ded1] rounded-xl p-3 space-y-1">
          <div className="font-semibold text-[var(--brand-forest)] flex items-center gap-1.5">
            <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Dismissals can return</span>
          </div>
          <p className="text-[var(--ink-primary)] leading-relaxed text-[13px]">
            <strong>Every dismissal is a prediction.</strong> Watchdog checks later clear imagery
            and reopens cases if new evidence disagrees.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onStartGuided}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[13.5px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white shadow-2xs transition-colors"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Start guided investigation</span>
          </button>

          <button
            type="button"
            onClick={onExploreAlerts}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13.5px] font-medium bg-white border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <span>Explore alerts</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={onSkip}
          className="text-[13px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] px-2 py-1.5"
        >
          Skip introduction
        </button>
      </div>
    </div>
  );
}

export function FirstVisitIntro({
  open,
  variant = "modal",
  onStartGuided,
  onExploreAlerts,
  onSkip,
}: FirstVisitIntroProps) {
  if (!open) return null;

  if (variant === "inline") {
    return (
      <section
        aria-label="Welcome to TwinCheck introduction"
        className="bg-[var(--bg-surface)] border border-[#b8d8c8] rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[12px] font-semibold uppercase tracking-wide text-[var(--brand-forest)]">
              First time here?
            </div>
            <h2 className="text-[17px] font-semibold text-[var(--ink-primary)]">
              How TwinCheck helps you review satellite forest alerts
            </h2>
          </div>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Dismiss welcome introduction"
            className="p-2 rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] min-h-[36px] min-w-[36px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <IntroBody
          onStartGuided={onStartGuided}
          onExploreAlerts={onExploreAlerts}
          onSkip={onSkip}
          compact
        />
      </section>
    );
  }

  return (
    <AccessibleModal
      open={open}
      onClose={onSkip}
      title="Welcome to TwinCheck"
      subtitle="Investigate satellite forest alerts, spot misleading imagery, and let Watchdog revisit dismissed alerts when new evidence arrives."
      maxWidthClass="max-w-2xl"
    >
      <IntroBody
        onStartGuided={onStartGuided}
        onExploreAlerts={onExploreAlerts}
        onSkip={onSkip}
      />
    </AccessibleModal>
  );
}
