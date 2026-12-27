"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Flame,
  History,
  Radio,
  RotateCcw,
} from "lucide-react";
import type { CaseDetail, ObservationAsset, ReviewEvent, TimelineStep } from "@/lib/types";
import {
  describeVisibility,
  formatHumanDate,
  PLAIN_READING,
  PLAIN_WORKFLOW_STATUS,
} from "@/lib/plain-language";

interface EvidenceTimelineProps {
  caseData: CaseDetail;
  asOfDate: string;
  activeStep: TimelineStep;
  activeImageDate: string;
  events: ReviewEvent[];
  onChangeAsOf: (date: string) => void;
  onSelectImageDate: (date: string) => void;
}

export function EvidenceTimeline({
  caseData,
  asOfDate,
  activeStep,
  activeImageDate,
  events,
  onChangeAsOf,
  onSelectImageDate,
}: EvidenceTimelineProps) {
  // A native range can move before React attaches its change handler.
  const [interactive, setInteractive] = useState(false);
  useEffect(() => setInteractive(true), []);
  const isReplaying = asOfDate < caseData.defaults.as_of;

  const visibleObservations = useMemo(
    () =>
      caseData.observations.filter(
        (o) => o.date <= asOfDate && o.known_date <= asOfDate
      ),
    [caseData.observations, asOfDate]
  );

  const milestones = useMemo(() => {
    const list: Array<{
      date: string;
      label: string;
      kind: "alert" | "possible" | "supported" | "fire" | "radar" | "decision" | "reopened" | "cloudy";
    }> = [{ date: caseData.first_date, label: "Alert appeared", kind: "alert" }];
    let sawPossible = false;
    let sawSupported = false;
    for (const s of caseData.timeline) {
      if (s.as_of > asOfDate) break;
      if (!sawPossible && s.reading === "possible_loss") {
        sawPossible = true;
        list.push({ date: s.as_of, label: "First possible change", kind: "possible" });
      }
      if (!sawSupported && s.reading === "loss_supported") {
        sawSupported = true;
        list.push({ date: s.as_of, label: "Stronger evidence", kind: "supported" });
      }
    }
    const firstFire = caseData.fire_points.find(
      (f) => f.within_check_radius && f.date <= asOfDate
    );
    if (firstFire) {
      list.push({ date: firstFire.date, label: "Nearby fire detected", kind: "fire" });
    }
    if (activeStep.checks.radar.status === "supports_loss") {
      // Strictly attribute radar confirmation to a track that actually met the engine loss test
      const rDate =
        activeStep.checks.radar.latest_supporting_date ??
        activeStep.checks.radar.tracks
          .filter(
            (t) =>
              t.supports_loss === true ||
              (typeof t.gap_db === "number" && t.gap_db <= -1.2 && (t.z ?? 0) <= -3)
          )
          .map((t) => t.last_date)
          .filter((d): d is string => Boolean(d))
          .sort()
          .pop();
      if (rDate) list.push({ date: rDate, label: "Radar confirms change", kind: "radar" });
    }
    // Filter review events to the active historical date so later decisions/reopenings don't leak into earlier views
    for (const ev of events) {
      if (ev.evidence_as_of > asOfDate) continue;
      if (ev.decision_action) {
        const st =
          ev.decision_action === "escalate"
            ? "escalated"
            : ev.decision_action === "hold"
            ? "hold"
            : "dismissed";
        list.push({
          date: ev.evidence_as_of,
          label: `Decision: ${PLAIN_WORKFLOW_STATUS[st].shortLabel}`,
          kind: "decision",
        });
      } else if (ev.event_type === "case_reopened") {
        list.push({
          date: ev.evidence_as_of,
          label: "Alert reopened",
          kind: "reopened",
        });
      } else if (
        ev.event_type === "watchdog_no_usable_evidence" &&
        ev.watchdog_payload?.new_cloudy_optical_dates?.length
      ) {
        list.push({
          date: ev.evidence_as_of,
          label: "Cloudy pass skipped",
          kind: "cloudy",
        });
      }
    }
    return list;
  }, [caseData.first_date, caseData.timeline, caseData.fire_points, asOfDate, activeStep.checks.radar, events]);

  const stepIndex = Math.max(
    0,
    caseData.timeline.findIndex((s) => s.as_of === activeStep.as_of)
  );

  return (
    <section
      data-tour="evidence-timeline"
      aria-label="See how this area changed over time"
      className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 sm:p-5 space-y-4"
    >
      {/* Header + Historical Date Scrubber */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="text-[16px] font-semibold text-[var(--ink-primary)] flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--brand-forest)]" aria-hidden="true" />
            <span>See how this area changed over time</span>
          </h3>
          <p className="text-[13.5px] text-[var(--ink-secondary)] mt-0.5">
            Click any image date below to inspect it, or slide back in time to see only what was
            known on an earlier day.
          </p>
        </div>

        {/* Historical Date Scrubber */}
        <div className="flex flex-wrap items-center gap-3 bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3.5 py-2">
          <div className="text-[12.5px] font-medium text-[var(--ink-secondary)] whitespace-nowrap">
            Viewing as of:{" "}
            <strong className="text-[var(--ink-primary)]">
              {formatHumanDate(activeStep.as_of, "short")}, 2025
            </strong>
          </div>
          <input
            type="range"
            disabled={!interactive}
            min={0}
            max={Math.max(0, caseData.timeline.length - 1)}
            value={stepIndex}
            onChange={(e) => {
              const nextStep = caseData.timeline[Number(e.target.value)];
              if (nextStep) onChangeAsOf(nextStep.as_of);
            }}
            aria-label="Select historical review date"
            className="w-36 sm:w-44 accent-[var(--brand-forest)] cursor-pointer"
          />
          {isReplaying && (
            <button
              type="button"
              onClick={() => onChangeAsOf(caseData.defaults.as_of)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[12px] font-semibold bg-[var(--brand-forest)] text-white hover:bg-[var(--brand-forest-hover)]"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Return to latest</span>
            </button>
          )}
        </div>
      </div>

      {/* Explicit Historical Replay Notice (anti-leakage guarantee) */}
      {isReplaying && (
        <div
          role="status"
          className="bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-xl px-4 py-2.5 text-[13.5px] text-[#7c3b07] flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            <strong>Historical view ({formatHumanDate(activeStep.as_of)}):</strong> Only satellite
            images and alerts available on this date are shown. Later images, outline growth, and
            later provider updates are hidden.
          </span>
          <span className="font-semibold">
            Evidence on this date: {PLAIN_READING[activeStep.reading].shortLabel}
          </span>
        </div>
      )}

      {/* Key Event Milestone Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        {milestones.map((m, i) => {
          const cls =
            m.kind === "supported"
              ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]"
              : m.kind === "possible"
              ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]"
              : m.kind === "fire"
              ? "bg-orange-50 text-orange-900 border-orange-200"
              : m.kind === "radar"
              ? "bg-indigo-50 text-indigo-900 border-indigo-200"
              : m.kind === "decision"
              ? "bg-[var(--status-positive-bg)] text-[var(--status-positive)] border-[var(--status-positive-border)]"
              : m.kind === "reopened"
              ? "bg-[#fef3c7] text-[#92400e] border-[#f59e0b]"
              : m.kind === "cloudy"
              ? "bg-slate-100 text-slate-700 border-slate-300"
              : "bg-[var(--bg-subtle)] text-[var(--ink-primary)] border-[var(--border-soft)]";
          return (
            <button
              key={`${m.kind}-${m.date}-${i}`}
              type="button"
              onClick={() => onChangeAsOf(m.date)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[12.5px] font-medium hover:brightness-95 transition ${cls}`}
            >
              {m.kind === "fire" && <Flame className="w-3.5 h-3.5" aria-hidden="true" />}
              {m.kind === "radar" && <Radio className="w-3.5 h-3.5" aria-hidden="true" />}
              {m.kind === "supported" && <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />}
              {m.kind === "decision" && <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
              {m.kind === "reopened" && <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
              {m.kind === "cloudy" && <Cloud className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{m.label}</span>
              <span className="opacity-75">· {formatHumanDate(m.date, "short")}</span>
            </button>
          );
        })}
      </div>

      {/* Larger, Readable Dated Satellite Filmstrip (supports ← / → keyboard stepping) */}
      <div
        className="flex items-stretch gap-2.5 overflow-x-auto snap-x snap-proximity py-1 px-0.5 pb-2"
        role="listbox"
        aria-label="Satellite images available by selected date"
        onKeyDown={(e) => {
          const idx = visibleObservations.findIndex((o) => o.date === activeImageDate);
          if (idx < 0) return;
          if (e.key === "ArrowRight" && idx < visibleObservations.length - 1) {
            e.preventDefault();
            onSelectImageDate(visibleObservations[idx + 1]!.date);
          } else if (e.key === "ArrowLeft" && idx > 0) {
            e.preventDefault();
            onSelectImageDate(visibleObservations[idx - 1]!.date);
          }
        }}
      >
        {visibleObservations.map((obs: ObservationAsset) => {
          const isSelected = obs.date === activeImageDate;
          const vis = describeVisibility(obs.clear);
          const isCloudy = !obs.usable;
          const isAlertDay = obs.date === caseData.first_date;
          return (
            <button
              key={obs.date}
              type="button"
              role="option"
              aria-selected={isSelected}
              onClick={() => onSelectImageDate(obs.date)}
              className={`tc-btn-press snap-start shrink-0 w-[116px] rounded-xl border p-1.5 text-left ${
                isSelected
                  ? "border-[var(--brand-forest)] bg-[var(--bg-sage)] ring-1 ring-[var(--brand-forest)]"
                  : "border-[var(--border-soft)] bg-[var(--bg-page)] hover:border-[var(--border-strong)]"
              }`}
            >
              <div className="relative w-full h-16 rounded-lg overflow-hidden bg-[#101c18]">
                <img
                  src={obs.thumb}
                  alt={`Satellite view on ${formatHumanDate(obs.date)}`}
                  className={`w-full h-full object-cover ${isCloudy ? "opacity-60" : ""}`}
                  loading="lazy"
                />
                {isCloudy && (
                  <span className="absolute top-1 right-1 bg-slate-900/85 text-white rounded-md px-1.5 py-0.5 text-[10px] inline-flex items-center gap-0.5">
                    <Cloud className="w-3 h-3" />
                  </span>
                )}
                {obs.phase === "pre_alert" && (
                  <span className="absolute bottom-1 left-1 bg-[#122b21]/90 text-emerald-100 rounded px-1.5 py-0.5 text-[10px] font-medium">
                    Before
                  </span>
                )}
                {isAlertDay && (
                  <span className="absolute bottom-1 left-1 bg-[#b42318] text-white rounded px-1.5 py-0.5 text-[10px] font-semibold">
                    Alert day
                  </span>
                )}
              </div>
              <div className="mt-1.5 px-0.5">
                <div className="text-[12.5px] font-semibold text-[var(--ink-primary)]">
                  {formatHumanDate(obs.date, "short")}
                </div>
                <div
                  className={`text-[11.5px] ${
                    vis.tone === "cloudy"
                      ? "text-[var(--status-warning)] font-medium"
                      : "text-[var(--ink-muted)]"
                  }`}
                >
                  {vis.shortLabel}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <p className="text-[12px] text-[var(--ink-muted)]">
        Showing {visibleObservations.length} satellite passes available through{" "}
        {formatHumanDate(activeStep.as_of)}. Note: alert dates approximate when the provider
        originally published the alert.
      </p>
    </section>
  );
}
