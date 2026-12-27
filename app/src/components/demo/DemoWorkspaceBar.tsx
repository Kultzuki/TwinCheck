"use client";

import { Compass, FlaskConical, LogOut, RotateCcw } from "lucide-react";

interface DemoWorkspaceBarProps {
  onOpenPaths: () => void;
  onOpenReset: () => void;
  onExitDemo: () => void;
}

export function DemoWorkspaceBar({
  onOpenPaths,
  onOpenReset,
  onExitDemo,
}: DemoWorkspaceBarProps) {
  return (
    <div
      role="region"
      aria-label="Demonstration workspace controls"
      className="no-print bg-[#fef3c7] border-b border-[#f59e0b]/70 text-[#451a03]"
    >
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#92400e] text-white text-[11.5px] font-semibold shrink-0">
            <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Demo workspace</span>
          </span>
          <span className="text-[#78350f] text-[12.5px] leading-snug">
            Real satellite evidence &amp; Watchdog rules · Simulated decisions stay isolated from
            normal reviews.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <button
            type="button"
            onClick={onOpenPaths}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold bg-white border border-[#d97706]/50 text-[#78350f] hover:bg-[#fffbeb] transition-colors"
          >
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Guided paths (A–F)</span>
          </button>

          <button
            type="button"
            onClick={onOpenReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold bg-white border border-[#d97706]/50 text-[#78350f] hover:bg-[#fffbeb] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset demo</span>
          </button>

          <button
            type="button"
            onClick={onExitDemo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold bg-[#451a03] hover:bg-[#291002] text-white transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exit demo</span>
          </button>
        </div>
      </div>
    </div>
  );
}
