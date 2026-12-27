"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  RotateCcw,
  X,
} from "lucide-react";

export interface TourStep {
  id: string;
  title: string;
  route: string;
  routeMatch: (pathname: string) => boolean;
  targetSelector: string;
  body: string;
  actionHint: string;
}

/**
 * 9-step interactive walkthrough running inside the isolated Demonstration Workspace.
 * Carefully written so early steps on historical dates (e.g., Sept 1 on MDD-1245)
 * never leak later satellite outcomes before the user advances the timeline.
 */
export const TOUR_STEPS: TourStep[] = [
  {
    id: "queue",
    title: "Understand the alert queue",
    route: "/?workspace=demo",
    routeMatch: (p) => p === "/",
    targetSelector: '[data-tour="alert-queue"]',
    body: "Alerts are ranked by transparent urgency factors—such as protected reserves and measured area—while keeping review status and scientific evidence clearly separate.",
    actionHint: "Try expanding 'Why is this urgent priority?' on any card, or click Next to open an investigation.",
  },
  {
    id: "open-case",
    title: "Open an investigation",
    route: "/cases/MDD-1245?workspace=demo&as_of=2025-09-01",
    routeMatch: (p) => p === "/cases/MDD-1245",
    targetSelector: '[data-tour="case-brief"]',
    body: "We opened alert MDD-1245 in the isolated demonstration workspace as of September 1, 2025. Notice how the outline area, forest before alert, inside loss, and nearby change are kept separate—and no future information is shown.",
    actionHint: "Review the initial status for September 1, then click Next to inspect satellite imagery.",
  },
  {
    id: "compare-imagery",
    title: "Compare dated satellite imagery",
    route: "/cases/MDD-1245?workspace=demo&as_of=2025-09-01",
    routeMatch: (p) => p === "/cases/MDD-1245",
    targetSelector: '[data-tour="visual-stage"]',
    body: "Drag the Before & After slider (or press ← / → keys) to compare clear pre-alert forest with the latest image available on the selected date. You can also switch to Side-by-side or Explore on Map & Draw Notes.",
    actionHint: "Try sliding left and right or switching views, then continue.",
  },
  {
    id: "nearby-forests",
    title: "Examine nearby similar forest",
    route: "/cases/MDD-1245?workspace=demo&as_of=2025-09-01",
    routeMatch: (p) => p === "/cases/MDD-1245",
    targetSelector: '[data-tour="nearby-forests"]',
    body: "TwinCheck matches the alert against up to 12 undisturbed nearby forests ('Spatial Twins') with similar elevation, slope, and seasonal behaviour—helping separate local clearing from regional dry-season browning.",
    actionHint: "Explore the greenness chart or expand 'How is forest greenness measured?', then continue.",
  },
  {
    id: "evidence-checks",
    title: "Understand the evidence checks",
    route: "/cases/MDD-1245?workspace=demo&as_of=2025-09-01",
    routeMatch: (p) => p === "/cases/MDD-1245",
    targetSelector: '[data-tour="evidence-review"]',
    body: "Each card answers a practical question about clouds, seasonal weather, radar, river history, fire, and nearby change in plain English—with 'Scientific details' available on demand.",
    actionHint: "Expand any card's 'Scientific details' if you want underlying measurements, then continue.",
  },
  {
    id: "record-decision",
    title: "Record a decision and expectation",
    route: "/cases/MDD-1245?workspace=demo&as_of=2025-09-01",
    routeMatch: (p) => p === "/cases/MDD-1245",
    targetSelector: '[data-tour="decision-section"]',
    body: "Every dismissal or hold records what you expect future clear satellite images to show. In this safe demonstration workspace, try clicking 'Dismiss this alert', entering a brief note, and saving.",
    actionHint: "Save a demonstration dismissal (e.g., Cloud or cloud shadow), then click Next.",
  },
  {
    id: "advance-timeline",
    title: "Advance through archived evidence",
    route: "/cases/MDD-1245?workspace=demo&as_of=2025-09-01",
    routeMatch: (p) => p === "/cases/MDD-1245",
    targetSelector: '[data-tour="evidence-timeline"]',
    body: "Use the historical timeline slider or observation thumbnails to move forward through archived Aug–Oct 2025 satellite passes. Cloudy passes are clearly marked and never treated as proof of change.",
    actionHint: "Move forward through archived dates—or use the Watchdog step buttons in the next step.",
  },
  {
    id: "watchdog",
    title: "Observe Watchdog reconsidering a decision",
    route: "/cases/MDD-1245?workspace=demo&as_of=2025-09-01",
    routeMatch: (p) => p === "/cases/MDD-1245",
    targetSelector: '[data-tour="watchdog-section"]',
    body: "Once a dismissal or hold is saved, Watchdog lets you step to later archived images and click 'Check for new evidence'. Cloudy passes are skipped; if usable new evidence contradicts your expectation, Watchdog returns the alert for human reconsideration.",
    actionHint: "Try 'Advance to next usable image' and 'Check for new evidence' to see Watchdog in action.",
  },
  {
    id: "verify-history",
    title: "Verify review history",
    route: "/cases/MDD-1245?workspace=demo&as_of=2025-09-01",
    routeMatch: (p) => p === "/cases/MDD-1245",
    targetSelector: '[data-tour="history-section"]',
    body: "Every decision, map note, Watchdog check, and reopening is linked with SHA-256 integrity hashes. Click 'Verify review history' or 'Test tamper detection' to check integrity without altering saved data.",
    actionHint: "Click Finish when ready—you can reset the demo workspace or exit to normal mode anytime.",
  },
];

interface GuidedTourProps {
  active: boolean;
  stepIndex: number;
  onChangeStep: (idx: number) => void;
  onClose: (completed?: boolean) => void;
}

export function GuidedTour({
  active,
  stepIndex,
  onChangeStep,
  onClose,
}: GuidedTourProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [targetFound, setTargetFound] = useState(true);

  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0]!;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  // Navigate automatically when step requires a different page (or isn't yet in demo mode)
  useEffect(() => {
    if (!active) return;
    const isDemo = searchParams.get("workspace") === "demo";
    if (!step.routeMatch(pathname) || !isDemo) {
      router.push(step.route);
    }
  }, [active, step, pathname, searchParams, router]);

  // Smoothly scroll to the target element and softly highlight it without obscuring imagery
  useEffect(() => {
    if (!active) return;
    let highlightedEl: HTMLElement | null = null;

    const timer = window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(step.targetSelector);
      if (el) {
        setTargetFound(true);
        highlightedEl = el;
        el.setAttribute("data-tour-active", "true");
        const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({
          behavior: prefersReduced ? "auto" : "smooth",
          block: "center",
        });
      } else {
        setTargetFound(false);
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      if (highlightedEl) {
        highlightedEl.removeAttribute("data-tour-active");
      }
    };
  }, [active, step, pathname]);

  // Escape key exits tour cleanly
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, onClose]);

  if (!active) return null;

  return (
    <aside
      role="dialog"
      aria-label={`Guided walkthrough step ${stepIndex + 1} of ${TOUR_STEPS.length}: ${step.title}`}
      aria-live="polite"
      className="no-print fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[420px] z-[60] bg-[var(--bg-surface)] border-2 border-[var(--brand-forest)] rounded-2xl shadow-2xl overflow-hidden"
    >
      {/* Top Progress Header */}
      <div className="px-4 py-3 bg-[#122b21] text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[12.5px] font-semibold">
          <Compass className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
          <span>
            Guided tour · Step {stepIndex + 1} of {TOUR_STEPS.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onClose(false)}
          aria-label="Exit guided tour"
          className="p-1.5 rounded-lg text-[#cbe2d6] hover:bg-white/10 hover:text-white min-h-[32px] min-w-[32px] flex items-center justify-center"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Progress bar */}
      <div className="h-1 bg-[var(--bg-subtle)] w-full">
        <div
          className="h-full bg-[var(--brand-forest-mid)] transition-all"
          style={{ width: `${((stepIndex + 1) / TOUR_STEPS.length) * 100}%` }}
        />
      </div>

      <div className="p-4 space-y-3">
        <h3 className="text-[16px] font-semibold text-[var(--ink-primary)]">{step.title}</h3>
        <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">{step.body}</p>
        <div className="bg-[var(--bg-sage)] border border-[#c6ded1] rounded-xl px-3 py-2 text-[12.5px] text-[var(--brand-forest)]">
          <strong>Try it:</strong> {step.actionHint}
        </div>

        {!targetFound && (
          <div className="text-[12px] text-[var(--status-warning)] bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-lg px-3 py-1.5 flex items-center justify-between gap-2">
            <span>
              {step.id === "watchdog"
                ? "Record a dismissal or hold in Step 6 first to reveal the Watchdog panel."
                : "This section isn't currently on screen."}
            </span>
            {step.id === "watchdog" ? (
              <button
                type="button"
                onClick={() => onChangeStep(5)}
                className="font-semibold underline shrink-0"
              >
                Go to Step 6
              </button>
            ) : (
              <button
                type="button"
                onClick={() => router.push(step.route)}
                className="inline-flex items-center gap-1 font-semibold underline shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reopen step</span>
              </button>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-[var(--border-soft)] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onClose(false)}
            className="text-[13px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] px-2 py-1.5"
          >
            Skip tour
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isFirst}
              onClick={() => onChangeStep(Math.max(0, stepIndex - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[13px] font-medium bg-[var(--bg-page)] border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Previous</span>
            </button>
            {isLast ? (
              <button
                type="button"
                onClick={() => onClose(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[13px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Finish tour</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onChangeStep(Math.min(TOUR_STEPS.length - 1, stepIndex + 1))}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-[13px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white"
              >
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
