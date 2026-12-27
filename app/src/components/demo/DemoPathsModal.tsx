"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Play,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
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
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  const toggleSteps = (id: string) => {
    setExpandedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  };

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
              <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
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
              className="tc-btn-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13.5px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white min-h-[40px]"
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
              className="tc-btn-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[13px] font-medium bg-white border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] min-h-[40px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset demo</span>
            </button>
          </div>
        </div>

        {/* Curated Paths A–F (expandable instructions keep first glance clean & scannable) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {DEMO_PATHS.map((p) => {
            const isHeadline = p.id === "A";
            const isExpanded = Boolean(expandedSteps[p.id]);
            const stepsId = `demo-path-steps-${p.id}`;

            return (
              <div
                key={p.id}
                className={`rounded-xl p-4 flex flex-col gap-3 border transition-colors ${
                  isHeadline
                    ? "bg-[var(--bg-surface)] border-[#9ec5b1] border-l-4 border-l-[var(--brand-forest)] shadow-2xs"
                    : "bg-[var(--bg-page)] border-[var(--border-soft)] hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                        isHeadline
                          ? "bg-[var(--bg-sage)] text-[var(--brand-forest)] border border-[#b8d8c8]"
                          : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border border-[var(--border-soft)]"
                      }`}
                    >
                      {p.code} · {p.tag}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[var(--ink-muted)]">
                      <span>{p.caseId}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        {p.duration}
                      </span>
                    </span>
                  </div>

                  <h3 className="text-[15.5px] font-semibold text-[var(--ink-primary)] leading-snug">
                    {p.title}
                  </h3>

                  <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed">
                    {p.summary}
                  </p>

                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => toggleSteps(p.id)}
                      aria-expanded={isExpanded}
                      aria-controls={stepsId}
                      className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--brand-forest)] hover:underline py-1"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {isExpanded
                          ? "Hide step-by-step instructions"
                          : `Show ${p.steps.length} step-by-step instructions`}
                      </span>
                    </button>

                    {isExpanded && (
                      <ol
                        id={stepsId}
                        className="tc-panel-enter mt-2 p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[12.5px] text-[var(--ink-secondary)] space-y-1.5 list-decimal list-inside leading-relaxed"
                      >
                        {p.steps.map((s, idx) => (
                          <li key={idx}>{s}</li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>

                <Link
                  href={p.startHref}
                  onClick={onClose}
                  className={`tc-btn-press mt-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-[13.5px] font-semibold min-h-[40px] ${
                    isHeadline
                      ? "bg-[var(--brand-forest)] text-white hover:bg-[var(--brand-forest-hover)]"
                      : "bg-white border border-[var(--brand-forest)] text-[var(--brand-forest)] hover:bg-[var(--brand-forest)] hover:text-white"
                  }`}
                >
                  <span>
                    Open {p.code} ({p.caseId})
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            );
          })}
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
