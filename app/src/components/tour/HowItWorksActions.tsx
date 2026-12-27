"use client";

import { Compass, FlaskConical, HelpCircle, Keyboard, Play } from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";

export function HowItWorksActions() {
  const { startTour, openWelcomeIntro, openDemoPaths, openShortcutsHelp } = useWorkspace();

  return (
    <div className="flex flex-wrap items-center gap-2.5 pt-2">
      <button
        type="button"
        onClick={startTour}
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[14px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white transition-colors"
      >
        <Play className="w-4 h-4" aria-hidden="true" />
        <span>Start 9-step guided tour</span>
      </button>

      <button
        type="button"
        onClick={openDemoPaths}
        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-[14px] font-medium bg-[var(--bg-sage)] hover:bg-[#d8ebe1] text-[var(--brand-forest)] border border-[#c6ded1] transition-colors"
      >
        <FlaskConical className="w-4 h-4" aria-hidden="true" />
        <span>Open demonstration paths (A–F)</span>
      </button>

      <button
        type="button"
        onClick={openWelcomeIntro}
        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-[13.5px] font-medium bg-[var(--bg-page)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] border border-[var(--border-soft)] transition-colors"
      >
        <HelpCircle className="w-4 h-4 text-[var(--brand-forest)]" aria-hidden="true" />
        <span>Replay welcome intro</span>
      </button>

      <button
        type="button"
        onClick={openShortcutsHelp}
        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-[13.5px] font-medium bg-[var(--bg-page)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] border border-[var(--border-soft)] transition-colors"
      >
        <Keyboard className="w-4 h-4 text-[var(--brand-forest)]" aria-hidden="true" />
        <span>Keyboard shortcuts</span>
      </button>

      <span className="sr-only">
        <Compass aria-hidden="true" />
      </span>
    </div>
  );
}
