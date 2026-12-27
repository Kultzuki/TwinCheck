"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ChevronDown,
  ChevronUp,
  Eye,
  History,
  RotateCcw,
} from "lucide-react";
import type { CaseDetail, ReviewEvent } from "@/lib/types";
import { formatHumanDate, PLAIN_READING } from "@/lib/plain-language";

interface ReopenedAlertBannerProps {
  caseData: CaseDetail;
  reopenEvent: ReviewEvent;
  scientificMode: boolean;
  onReviewNewEvidence: (baselineDate: string, triggerDate: string) => void;
}

export function ReopenedAlertBanner({
  caseData,
  reopenEvent,
  scientificMode,
  onReviewNewEvidence,
}: ReopenedAlertBannerProps) {
  const [showDetails, setShowDetails] = useState(false);
  const payload = reopenEvent.watchdog_payload;

  const baselineObs = useMemo(() => {
    if (!payload) return null;
    const avail = caseData.observations.filter(
      (o) => o.date <= payload.baseline_as_of && o.known_date <= payload.baseline_as_of
    );
    const clearPost = [...avail].reverse().find((o) => o.usable && o.date >= caseData.first_date);
    return clearPost ?? avail[avail.length - 1] ?? null;
  }, [caseData.observations, caseData.first_date, payload]);

  const triggeringOptical = useMemo(
    () =>
      (payload?.triggering_evidence ?? []).filter(
        (item) => item.kind === "optical" && item.usable
      ),
    [payload]
  );

  const triggeringRadar = useMemo(
    () =>
      (payload?.triggering_evidence ?? []).filter(
        (item) => item.kind === "radar" && item.usable
      ),
    [payload]
  );

  // Strictly match an eligible optical photo ONLY when an eligible optical item actually triggered reopening
  const triggerOpticalObs = useMemo(() => {
    if (!payload || triggeringOptical.length === 0) return null;
    const latestOpt = [...triggeringOptical].sort((a, b) => a.date.localeCompare(b.date)).pop();
    if (!latestOpt) return null;
    return (
      caseData.observations.find(
        (o) =>
          o.date === latestOpt.date &&
          o.known_date <= payload.evaluation_as_of &&
          o.usable
      ) ?? null
    );
  }, [caseData.observations, payload, triggeringOptical]);

  // Supplemental context optical photo (clearly labeled as non-triggering context when radar triggered reopening)
  const contextOpticalObs = useMemo(() => {
    if (!payload || triggerOpticalObs) return null;
    const avail = caseData.observations.filter(
      (o) => o.date <= payload.evaluation_as_of && o.known_date <= payload.evaluation_as_of && o.usable
    );
    return avail[avail.length - 1] ?? null;
  }, [caseData.observations, payload, triggerOpticalObs]);

  if (!payload) return null;

  const detailsOpen = scientificMode || showDetails;
  const baselineImgDate = baselineObs?.date ?? payload.baseline_as_of;
  const triggerImgDate =
    triggerOpticalObs?.date ??
    contextOpticalObs?.date ??
    payload.triggering_date ??
    payload.evaluation_as_of;
  const primaryTriggerDate =
    triggerOpticalObs?.date ??
    triggeringRadar[triggeringRadar.length - 1]?.date ??
    payload.triggering_date ??
    payload.evaluation_as_of;
  const isRadarOnlyTrigger = !triggerOpticalObs && triggeringRadar.length > 0;

  return (
    <section
      aria-label="Alert reopened for review"
      className="bg-[#fffbeb] border-2 border-[#f59e0b] rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#fef3c7] border border-[#f59e0b]/50 text-[#92400e] text-[12.5px] font-semibold">
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              Reopened by Watchdog ·{" "}
              {payload.evaluated_decision_action === "hold"
                ? "New evidence ready for held alert"
                : "New evidence contradicts earlier dismissal"}
            </span>
          </div>
          <h2 className="text-[22px] sm:text-[24px] font-semibold tracking-tight text-[#451a03] leading-snug">
            {payload.plain_headline}
          </h2>
          <p className="text-[15px] text-[#78350f] leading-relaxed">
            {payload.plain_summary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onReviewNewEvidence(baselineImgDate, triggerImgDate)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#92400e] hover:bg-[#78350f] text-white text-[14px] font-semibold shadow-2xs transition-colors"
          >
            <Eye className="w-4 h-4" aria-hidden="true" />
            <span>Review the new evidence</span>
          </button>
          <a
            href="#decision-section"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-[#fef3c7]/60 text-[#78350f] border border-[#f59e0b]/60 text-[14px] font-semibold transition-colors"
          >
            <span>Record a new decision</span>
            <ArrowDown className="w-4 h-4" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Three Clear Plain-English Columns: What you expected / What changed / Why it returned */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="bg-white/90 border border-[#fde68a] rounded-xl p-4 space-y-1.5">
          <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#92400e]">
            What you expected
          </div>
          <p className="text-[14px] text-[var(--ink-primary)] leading-relaxed">
            &ldquo;{payload.what_expected}&rdquo;
          </p>
          <div className="text-[12.5px] text-[var(--ink-muted)] pt-1">
            Original{" "}
            {payload.evaluated_decision_action === "hold" ? "hold" : "dismissal"} on{" "}
            <strong>{formatHumanDate(payload.baseline_as_of, "short")}</strong> by{" "}
            {payload.original_reviewer_id} ({payload.evaluated_reason_label})
          </div>
        </div>

        <div className="bg-white/90 border border-[#fde68a] rounded-xl p-4 space-y-1.5">
          <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#b42318]">
            What changed
          </div>
          <p className="text-[14px] text-[var(--ink-primary)] leading-relaxed">
            {payload.what_changed}
          </p>
          <div className="text-[12.5px] text-[var(--ink-muted)] pt-1">
            New evidence available by{" "}
            <strong>{formatHumanDate(payload.evaluation_as_of, "short")}, 2025</strong>
            {payload.early_reconsideration && payload.check_after_date
              ? ` (ahead of scheduled ${formatHumanDate(payload.check_after_date, "short")} check)`
              : ""}
          </div>
        </div>

        <div className="bg-white/90 border border-[#fde68a] rounded-xl p-4 space-y-1.5">
          <div className="text-[11.5px] font-bold uppercase tracking-wider text-[var(--brand-forest)]">
            Why it returned
          </div>
          <p className="text-[14px] text-[var(--ink-primary)] leading-relaxed">
            {payload.why_outcome}
          </p>
          <div className="text-[12.5px] text-[var(--ink-muted)] pt-1">
            Your original decision is preserved in the review history. Watchdog asks for human
            reconsideration—it never escalates automatically.
          </div>
        </div>
      </div>

      {/* Synchronized Before (at original decision) vs. After (exact triggering evidence) comparison */}
      {(baselineObs || triggerOpticalObs || triggeringRadar.length > 0 || contextOpticalObs) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border border-[#fde68a] rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                At original decision ({formatHumanDate(payload.baseline_as_of, "short")})
              </span>
              <span className="text-[12px] px-2.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)] font-medium">
                {PLAIN_READING[payload.baseline_reading].shortLabel}
              </span>
            </div>
            {baselineObs && (
              <div className="relative rounded-lg overflow-hidden border border-[var(--border-soft)] bg-[#101c18] aspect-[16/10]">
                <img
                  src={baselineObs.image}
                  alt={`Satellite view available at original decision (${formatHumanDate(baselineObs.date)})`}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-2 left-2 bg-black/75 text-white text-[11.5px] px-2 py-0.5 rounded">
                  Image date: {formatHumanDate(baselineObs.date, "short")} ({Math.round(baselineObs.clear * 100)}% clear)
                </span>
              </div>
            )}
            <p className="text-[13px] text-[var(--ink-secondary)]">
              <strong>Original note:</strong> &ldquo;{payload.original_note}&rdquo;
            </p>
          </div>

          <div className="bg-white border border-[#f59e0b] rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#92400e]">
                {isRadarOnlyTrigger
                  ? `New triggering radar evidence (${formatHumanDate(primaryTriggerDate, "short")})`
                  : `New triggering evidence (${formatHumanDate(primaryTriggerDate, "short")})`}
              </span>
              <span className="text-[12px] px-2.5 py-0.5 rounded-full bg-[var(--status-danger-bg)] text-[var(--status-danger)] font-semibold">
                {PLAIN_READING[payload.current_reading].shortLabel}
              </span>
            </div>

            {triggerOpticalObs && (
              <div className="relative rounded-lg overflow-hidden border border-[var(--border-soft)] bg-[#101c18] aspect-[16/10]">
                <img
                  src={triggerOpticalObs.image}
                  alt={`Triggering satellite view (${formatHumanDate(triggerOpticalObs.date)})`}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-2 left-2 bg-[#92400e]/90 text-white text-[11.5px] px-2 py-0.5 rounded">
                  Triggering optical pass: {formatHumanDate(triggerOpticalObs.date, "short")} ({Math.round(triggerOpticalObs.clear * 100)}% clear)
                </span>
              </div>
            )}

            {triggeringRadar.length > 0 && (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 space-y-1.5 text-[12.5px] text-indigo-950">
                <div className="font-semibold">
                  Triggering OPERA Sentinel-1 radar pass{triggeringRadar.length === 1 ? "" : "es"}
                </div>
                {triggeringRadar.map((r, idx) => (
                  <div key={`${r.track}-${r.date}-${idx}`} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Track <strong>T{r.track}</strong> · {formatHumanDate(r.date, "short")} (produced {formatHumanDate(r.known_date, "short")})
                    </span>
                    <span className="font-mono-tabular">
                      {r.gap_db !== null && r.gap_db !== undefined ? `${r.gap_db >= 0 ? "+" : ""}${r.gap_db.toFixed(2)} dB` : "—"}
                      {r.z !== null && r.z !== undefined ? ` (z = ${r.z.toFixed(1)})` : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {isRadarOnlyTrigger && contextOpticalObs && (
              <div className="space-y-1">
                <div className="text-[11.5px] font-medium text-[var(--ink-muted)]">
                  Supplemental optical context photo (latest clear image on {formatHumanDate(contextOpticalObs.date, "short")} — not the Watchdog trigger):
                </div>
                <div className="relative rounded-lg overflow-hidden border border-[var(--border-soft)] bg-[#101c18] aspect-[16/9]">
                  <img
                    src={contextOpticalObs.image}
                    alt={`Supplemental optical context (${formatHumanDate(contextOpticalObs.date)})`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-2 left-2 bg-black/75 text-white text-[11px] px-2 py-0.5 rounded">
                    Context photo only · {formatHumanDate(contextOpticalObs.date, "short")}
                  </span>
                </div>
              </div>
            )}

            <p className="text-[13px] text-[var(--ink-secondary)]">
              <strong>Updated measurement:</strong>{" "}
              {payload.current_lost_ha !== null
                ? `${payload.current_lost_ha.toFixed(2)} ha of vegetation loss inside the outline`
                : "Updated satellite reading"}
              {payload.current_nearby_lost_ha !== null && payload.current_nearby_lost_ha >= 0.2
                ? `, plus ${payload.current_nearby_lost_ha.toFixed(2)} ha within 100 m outside`
                : ""}
              .
            </p>
          </div>
        </div>
      )}

      {/* Footer links + progressive disclosure for technical rule details */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-[13px]">
        <div className="flex flex-wrap items-center gap-4">
          <a
            href="#history-section"
            className="inline-flex items-center gap-1.5 font-medium text-[#92400e] hover:underline"
          >
            <History className="w-3.5 h-3.5" />
            <span>See full review history</span>
          </a>
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            aria-expanded={detailsOpen}
            className="inline-flex items-center gap-1 font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            {detailsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{detailsOpen ? "Hide technical rule details" : "Show technical rule details"}</span>
          </button>
        </div>

        <span className="text-[12px] text-[#92400e]/90 inline-flex items-center gap-1">
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>Suspected vegetation change — authorisation unknown</span>
        </span>
      </div>

      {detailsOpen && (
        <div className="bg-white/80 border border-[#fde68a] rounded-xl p-3.5 text-[12.5px] text-[var(--ink-secondary)] space-y-1.5">
          <div>
            <strong>Evaluation summary:</strong> {payload.scientific_explanation}
          </div>
          {payload.new_cloudy_optical_dates.length > 0 && (
            <div>
              <strong>Excluded cloudy passes:</strong>{" "}
              {payload.new_cloudy_optical_dates.map((d) => formatHumanDate(d, "short")).join(", ")}
            </div>
          )}
          {payload.limitations_note && (
            <div>
              <strong>Known limitation:</strong> {payload.limitations_note}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
