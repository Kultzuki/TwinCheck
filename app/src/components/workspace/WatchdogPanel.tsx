"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Eye,
  FastForward,
  Info,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  StepForward,
} from "lucide-react";
import type {
  CaseDetail,
  CaseWorkflowState,
  ReviewEvent,
  TimelineStep,
  WatchdogEvaluationPayload,
} from "@/lib/types";
import { formatHumanDate, PLAIN_READING } from "@/lib/plain-language";
import { getNextReplayTargets } from "@/lib/watchdog";
import { useWorkspace } from "@/components/WorkspaceProvider";

interface WatchdogPanelProps {
  caseData: CaseDetail;
  activeStep: TimelineStep;
  workflow: CaseWorkflowState;
  scientificMode: boolean;
  onChangeAsOf: (nextDate: string) => void;
  onRunWatchdogCheck: (asOfDate: string, expectedDecisionUuid?: string) => Promise<{
    eligible: boolean;
    conflict?: boolean;
    read_only_preview?: boolean;
    idempotent: boolean;
    reopened: boolean;
    evaluation: WatchdogEvaluationPayload | null;
    reason?: string;
  }>;
}

const MONITORING_LABELS: Record<
  CaseWorkflowState["monitoring_state"],
  { label: string; cls: string }
> = {
  not_monitored: {
    label: "Not monitored",
    cls: "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-soft)]",
  },
  awaiting_imagery: {
    label: "Awaiting clear imagery",
    cls: "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  },
  monitoring: {
    label: "Monitoring saved expectation",
    cls: "bg-[var(--bg-sage)] text-[var(--brand-forest)] border-[#b8d8c8]",
  },
  check_due: {
    label: "Scheduled check reached",
    cls: "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  },
  expectation_supported: {
    label: "Original expectation supported",
    cls: "bg-[var(--status-positive-bg)] text-[var(--status-positive)] border-[var(--status-positive-border)]",
  },
  more_evidence_required: {
    label: "More evidence needed",
    cls: "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  },
  ready_for_review: {
    label: "Manual review advised",
    cls: "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  },
  reopened: {
    label: "Reopened for review",
    cls: "bg-[#fef3c7] text-[#92400e] border-[#f59e0b]",
  },
};

export function WatchdogPanel({
  caseData,
  activeStep,
  workflow,
  scientificMode,
  onChangeAsOf,
  onRunWatchdogCheck,
}: WatchdogPanelProps) {
  const { resetGeneration } = useWorkspace();
  const [checking, setChecking] = useState(false);
  const [lastCheckResult, setLastCheckResult] = useState<{
    decisionUuid: string;
    evaluation: WatchdogEvaluationPayload | null;
    idempotent: boolean;
    readOnlyPreview?: boolean;
    reopened: boolean;
    error?: string;
  } | null>(null);
  const [showTechDetails, setShowTechDetails] = useState(false);

  const latestDecision: ReviewEvent | null = workflow.latest_decision;
  const activeDecisionUuid = latestDecision?.event_uuid ?? null;
  const isMonitored =
    latestDecision &&
    (latestDecision.decision_action === "dismiss" || latestDecision.decision_action === "hold");

  // Clear local Watchdog result whenever a newer human decision supersedes the old one or demo resets
  useEffect(() => {
    setLastCheckResult((prev) =>
      prev && prev.decisionUuid === activeDecisionUuid ? prev : null
    );
  }, [activeDecisionUuid, resetGeneration]);

  const replayTargets = useMemo(
    () => getNextReplayTargets(caseData, activeStep.as_of),
    [caseData, activeStep.as_of]
  );

  // Also check what observations exist strictly between baseline and currently viewed date (preview only — no mutation)
  const pendingSummary = useMemo(() => {
    if (!isMonitored || !latestDecision) return null;
    const baselineAsOf =
      latestDecision.watchdog_rule?.baseline_as_of ?? latestDecision.evidence_as_of;
    const postObs = caseData.observations.filter(
      (o) =>
        o.date > baselineAsOf &&
        o.date <= activeStep.as_of &&
        o.known_date <= activeStep.as_of
    );
    const clearCount = postObs.filter((o) => o.usable).length;
    const cloudyCount = postObs.filter((o) => !o.usable).length;
    return { baselineAsOf, total: postObs.length, clearCount, cloudyCount };
  }, [isMonitored, latestDecision, caseData.observations, activeStep.as_of]);

  const handleCheck = async () => {
    if (!activeDecisionUuid) return;
    const expectedUuid = activeDecisionUuid;
    setChecking(true);
    try {
      const res = await onRunWatchdogCheck(activeStep.as_of, expectedUuid);
      setLastCheckResult({
        decisionUuid: res.conflict ? (workflow.latest_decision?.event_uuid ?? expectedUuid) : expectedUuid,
        evaluation: res.evaluation,
        idempotent: res.idempotent,
        readOnlyPreview: res.read_only_preview,
        reopened: res.reopened,
        error: res.eligible ? undefined : res.reason,
      });
    } catch (err) {
      setLastCheckResult({
        decisionUuid: expectedUuid,
        evaluation: null,
        idempotent: false,
        reopened: false,
        error: err instanceof Error ? err.message : "Could not run Watchdog check.",
      });
    } finally {
      setChecking(false);
    }
  };

  if (!isMonitored || !latestDecision) {
    return null;
  }

  const rule = latestDecision.watchdog_rule;
  const baselineAsOf = rule?.baseline_as_of ?? latestDecision.evidence_as_of;
  const stateMeta = MONITORING_LABELS[workflow.monitoring_state];
  // Strictly accept local result only when it matches the currently active decision UUID
  const scopedLocalResult =
    lastCheckResult && lastCheckResult.decisionUuid === activeDecisionUuid
      ? lastCheckResult
      : null;
  const latestEval =
    scopedLocalResult?.evaluation ?? workflow.latest_watchdog_event?.watchdog_payload ?? null;
  const detailsOpen = scientificMode || showTechDetails;

  return (
    <section
      id="watchdog-section"
      data-tour="watchdog-section"
      aria-labelledby="watchdog-heading"
      className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 sm:p-6 space-y-4 scroll-mt-24"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-wide text-[var(--brand-forest)]">
              Watchdog monitoring · Historical replay
            </span>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[12px] font-semibold ${stateMeta.cls}`}
            >
              {stateMeta.label}
            </span>
          </div>
          <h2
            id="watchdog-heading"
            className="text-[19px] font-semibold text-[var(--ink-primary)]"
          >
            Check whether later satellite images still match your decision
          </h2>
          <p className="text-[13.5px] text-[var(--ink-secondary)]">
            Using archived Aug–Oct 2025 satellite observations (not a live feed). Moving the
            timeline previews earlier or later dates without changing your saved decision until you
            click <strong>Check for new evidence</strong>.
          </p>
        </div>
      </div>

      {/* Stored Expectation & Baseline Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 text-[13.5px]">
        <div className="space-y-0.5">
          <div className="text-[12px] font-semibold text-[var(--ink-muted)] uppercase">
            Recorded decision
          </div>
          <div className="font-semibold text-[var(--ink-primary)]">
            {latestDecision.decision_action === "hold" ? "Waiting for more evidence" : "Dismissed"} ·{" "}
            {latestDecision.reason_label}
          </div>
          <div className="text-[12.5px] text-[var(--ink-muted)]">
            Based on imagery through {formatHumanDate(baselineAsOf)} (
            {rule ? PLAIN_READING[rule.baseline_reading].shortLabel : "Recorded"})
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="text-[12px] font-semibold text-[var(--ink-muted)] uppercase">
            Expected future outcome
          </div>
          <div className="text-[var(--ink-primary)]">
            {latestDecision.expected_outcome ?? rule?.expected_outcome ?? "Not specified"}
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="text-[12px] font-semibold text-[var(--ink-muted)] uppercase">
            Scheduled routine check
          </div>
          <div className="font-semibold text-[var(--ink-primary)] inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[var(--brand-forest)]" />
            <span>
              {latestDecision.next_review_date
                ? formatHumanDate(latestDecision.next_review_date)
                : "When new clear imagery arrives"}
            </span>
          </div>
          <div className="text-[12px] text-[var(--ink-muted)]">
            Strong contradictory evidence can reopen earlier; elapsed time alone never reopens.
          </div>
        </div>
      </div>

      {/* Interactive Historical Replay Controls */}
      <div className="bg-[var(--bg-sage)]/60 border border-[#c7dfd2] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
          <div>
            <span className="text-[var(--ink-secondary)]">Currently inspecting archive as of </span>
            <strong className="text-[var(--ink-primary)]">
              {formatHumanDate(activeStep.as_of)}
            </strong>
            {pendingSummary && activeStep.as_of > pendingSummary.baselineAsOf && (
              <span className="text-[var(--ink-secondary)]">
                {" "}
                ({pendingSummary.clearCount} clear, {pendingSummary.cloudyCount} cloudy pass
                {pendingSummary.cloudyCount === 1 ? "" : "es"} since{" "}
                {formatHumanDate(pendingSummary.baselineAsOf, "short")})
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!replayTargets.nextObservationDate}
            onClick={() =>
              replayTargets.nextObservationDate &&
              onChangeAsOf(replayTargets.nextObservationDate)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13.5px] font-medium bg-white border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45 transition-colors"
          >
            <StepForward className="w-4 h-4 text-[var(--brand-forest)]" aria-hidden="true" />
            <span>
              View next satellite observation
              {replayTargets.nextObservationDate
                ? ` (${formatHumanDate(replayTargets.nextObservationDate, "short")})`
                : ""}
            </span>
          </button>

          <button
            type="button"
            disabled={!replayTargets.nextUsableImageDate}
            onClick={() =>
              replayTargets.nextUsableImageDate &&
              onChangeAsOf(replayTargets.nextUsableImageDate)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13.5px] font-medium bg-white border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45 transition-colors"
          >
            <FastForward className="w-4 h-4 text-[var(--brand-forest)]" aria-hidden="true" />
            <span>
              Advance to next usable image
              {replayTargets.nextUsableImageDate
                ? ` (${formatHumanDate(replayTargets.nextUsableImageDate, "short")})`
                : ""}
            </span>
          </button>

          {replayTargets.nextTimelineEventDate &&
            replayTargets.nextTimelineEventDate !== replayTargets.nextObservationDate && (
              <button
                type="button"
                onClick={() =>
                  replayTargets.nextTimelineEventDate &&
                  onChangeAsOf(replayTargets.nextTimelineEventDate)
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[13px] font-medium bg-white border border-[var(--border-soft)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <span>
                  Next timeline event ({formatHumanDate(replayTargets.nextTimelineEventDate, "short")})
                </span>
              </button>
            )}

          <button
            type="button"
            onClick={handleCheck}
            disabled={checking}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[14px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white disabled:opacity-50 shadow-2xs transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>
              {checking
                ? "Checking satellite evidence..."
                : `Check for new evidence (${formatHumanDate(activeStep.as_of, "short")})`}
            </span>
          </button>
        </div>
      </div>

      {/* Latest Watchdog Evaluation Result */}
      {scopedLocalResult?.error && (
        <div
          role="alert"
          className="bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] rounded-xl p-3.5 text-[13.5px] text-[var(--status-danger)]"
        >
          {scopedLocalResult.error}
        </div>
      )}

      {latestEval && (
        <div
          role="status"
          className={`rounded-xl border p-4 space-y-2 text-[14px] ${
            latestEval.should_reopen
              ? "bg-[#fffbeb] border-[#f59e0b] text-[#78350f]"
              : latestEval.outcome === "expectation_consistent"
              ? "bg-[var(--status-positive-bg)] border-[var(--status-positive-border)] text-[#14532d]"
              : "bg-[var(--status-info-bg)] border-[var(--status-info-border)] text-[#123d5e]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold inline-flex items-center gap-2">
              {latestEval.should_reopen ? (
                <RotateCcw className="w-4 h-4 shrink-0" />
              ) : latestEval.outcome === "expectation_consistent" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : latestEval.outcome === "no_new_usable_evidence" ? (
                <Cloud className="w-4 h-4 shrink-0" />
              ) : latestEval.outcome === "limited_evidence_manual_review" ? (
                <ShieldAlert className="w-4 h-4 shrink-0" />
              ) : (
                <Info className="w-4 h-4 shrink-0" />
              )}
              <span>{latestEval.plain_headline}</span>
            </div>
            <span className="text-[12px] opacity-80">
              Checked as of {formatHumanDate(latestEval.evaluation_as_of)}
              {scopedLocalResult?.readOnlyPreview
                ? " (preview only — not saved)"
                : scopedLocalResult?.idempotent
                ? " (already recorded)"
                : ""}
            </span>
          </div>

          <p className="leading-relaxed">{latestEval.plain_summary}</p>
          <p className="text-[13px] opacity-90">
            <strong>Why:</strong> {latestEval.why_outcome}
          </p>

          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
            <button
              type="button"
              onClick={() => setShowTechDetails((v) => !v)}
              aria-expanded={detailsOpen}
              className="inline-flex items-center gap-1 font-medium underline"
            >
              {detailsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>{detailsOpen ? "Hide evaluation details" : "Show evaluation details"}</span>
            </button>
            {latestEval.triggering_date && (
              <span className="inline-flex items-center gap-1 opacity-85">
                <Eye className="w-3.5 h-3.5" />
                <span>Latest usable observation: {formatHumanDate(latestEval.triggering_date, "short")}</span>
              </span>
            )}
          </div>

          {detailsOpen && (
            <div className="mt-2 pt-2 border-t border-current/15 text-[12.5px] space-y-1">
              <div>
                <strong>Scientific summary:</strong> {latestEval.scientific_explanation}
              </div>
              {latestEval.excluded_observations.length > 0 && (
                <div>
                  <strong>Excluded observations:</strong>{" "}
                  {latestEval.excluded_observations
                    .map((ex) => `${formatHumanDate(ex.date, "short")} (${ex.reason})`)
                    .join("; ")}
                </div>
              )}
              {latestEval.limitations_note && (
                <div>
                  <strong>Limitation:</strong> {latestEval.limitations_note}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
