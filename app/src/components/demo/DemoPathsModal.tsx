"use client";

import Link from "next/link";
import { ArrowRight, Compass, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { AccessibleModal } from "@/components/ui/AccessibleModal";
import { DEMO_PATHS } from "@/lib/demo-paths";

interface DemoPathsModalProps {
  open: boolean;
  onClose: () => void;
  onStartTour: () => void;
  onOpenReset: () => void;
}

export function DemoPathsModal({
  open,
  onClose,
  onStartTour,
  onOpenReset,
}: DemoPathsModalProps) {
  return (
    <AccessibleModal
      open={open}
      onClose={onClose}
      title="Demonstration workspace & curated paths"
      subtitle="Explore TwinCheck's six headline conservation workflows using real archived satellite imagery, real Watchdog rules, and an isolated demonstration database."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Top Banner: Guided Tour + Safe Reset */}
        <div className="bg-[var(--bg-sage)] border border-[#c6ded1] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-[14px] font-semibold text-[var(--brand-forest)] flex items-center gap-1.5">
              <Compass className="w-4 h-4" aria-hidden="true" />
              <span>New to TwinCheck? Take the 9-step interactive tour</span>
            </div>
            <p className="text-[13px] text-[var(--ink-secondary)]">
              Walks through the real interface inside the isolated demonstration workspace—safe to
              try without affecting genuine review records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartTour();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13.5px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Start guided tour</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenReset();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[13px] font-medium bg-white border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset demo</span>
            </button>
          </div>
        </div>

        {/* Curated Paths A–F */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {DEMO_PATHS.map((p) => (
            <div
              key={p.id}
              className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-semibold text-[var(--brand-forest)]">
                    {p.code} · {p.tag}
                  </span>
                  <span className="font-mono-tabular text-[var(--ink-muted)]">
                    {p.caseId} · {p.duration}
                  </span>
                </div>
                <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">{p.title}</h3>
                <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed">
                  {p.summary}
                </p>
                <ol className="text-[12px] text-[var(--ink-muted)] space-y-0.5 pt-1 list-decimal list-inside">
                  {p.steps.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ol>
              </div>
              <Link
                href={p.startHref}
                onClick={onClose}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-[13px] font-semibold bg-white border border-[var(--brand-forest)] text-[var(--brand-forest)] hover:bg-[var(--brand-forest)] hover:text-white transition-colors"
              >
                <span>Open {p.code} ({p.caseId})</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          ))}
        </div>

        <p className="text-[12.5px] text-[var(--ink-muted)] flex items-start gap-2 pt-1">
          <ShieldCheck className="w-4 h-4 text-[var(--brand-forest)] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Honest disclosure: Satellite imagery, spatial twins, Watchdog evaluations, and SHA-256
            audit verification are real. Only reviewer decisions made during a demonstration are
            simulated and kept strictly isolated from your normal workspace.
          </span>
        </p>
      </div>
    </AccessibleModal>
  );
}
