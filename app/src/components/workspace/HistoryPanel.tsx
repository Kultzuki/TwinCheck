"use client";

import { useMemo, useState } from "react";
import {
  Calendar,
  Clock,
  Download,
  FileText,
  MapPin,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import type { CaseDetail, ReviewAnnotation, ReviewEvent } from "@/lib/types";
import { ReviewStatusBadge } from "@/components/ui/Badges";
import { formatHumanDate, formatStoredEvidenceRef } from "@/lib/plain-language";
import { withWorkspaceQuery, type WorkspaceMode } from "@/lib/workspace";
import { AuditVerifyTool } from "@/components/audit/AuditVerifyTool";

interface HistoryPanelProps {
  workspace?: WorkspaceMode;
  caseData: CaseDetail;
  events: ReviewEvent[];
  annotations: ReviewAnnotation[];
  onFocusAnnotation: (ann: ReviewAnnotation) => void;
  onPrint: () => void;
}

type EventFilter = "all" | "decisions" | "watchdog" | "notes";

export function HistoryPanel({
  workspace = "normal",
  caseData,
  events,
  annotations,
  onFocusAnnotation,
  onPrint,
}: HistoryPanelProps) {
  const [filter, setFilter] = useState<EventFilter>("all");
  const annById = new Map(annotations.map((a) => [a.id, a]));

  const filteredEvents = useMemo(() => {
    const rev = [...events].reverse();
    if (filter === "all") return rev;
    if (filter === "decisions") return rev.filter((e) => Boolean(e.decision_action));
    if (filter === "notes") return rev.filter((e) => e.event_type === "annotation_created");
    return rev.filter(
      (e) =>
        e.event_type === "case_reopened" ||
        e.event_type === "watchdog_checked" ||
        e.event_type === "watchdog_no_usable_evidence" ||
        e.event_type === "watchdog_evidence_updated"
    );
  }, [events, filter]);

  return (
    <section
      id="history-section"
      data-tour="history-section"
      aria-labelledby="history-heading"
      className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 sm:p-6 space-y-5 scroll-mt-20 lg:scroll-mt-44"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2
            id="history-heading"
            className="text-[19px] font-semibold text-[var(--ink-primary)] flex items-center gap-2"
          >
            <ShieldCheck className="w-5 h-5 text-[var(--brand-forest)]" aria-hidden="true" />
            <span>Tamper-evident review history &amp; map notes</span>
          </h2>
          <p className="text-[13.5px] text-[var(--ink-secondary)] mt-0.5">
            Every decision, Watchdog check, reopening, and map note is preserved chronologically
            and linked by SHA-256 integrity hashes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={withWorkspaceQuery(`/api/cases/${caseData.id}/export`, workspace)}
            download={
              workspace === "demo"
                ? `TwinCheck_DEMO_${caseData.id}_report.json`
                : `TwinCheck_${caseData.id}_report.json`
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13.5px] font-medium bg-[var(--bg-page)] border border-[var(--border-soft)] hover:border-[var(--border-strong)]"
          >
            <Download className="w-4 h-4 text-[var(--brand-forest)]" />
            <span>Download JSON report</span>
          </a>
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13.5px] font-medium bg-[var(--bg-page)] border border-[var(--border-soft)] hover:border-[var(--border-strong)]"
          >
            <FileText className="w-4 h-4 text-[var(--brand-forest)]" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      {/* Inline Audit Verification & Isolated Tamper Demo */}
      <AuditVerifyTool caseId={caseData.id} workspace={workspace} compact />

      {/* Saved Map Notes */}
      {annotations.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
            Map notes ({annotations.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {[...annotations].reverse().map((ann) => (
              <button
                key={ann.id}
                type="button"
                onClick={() => onFocusAnnotation(ann)}
                className="text-left bg-[var(--bg-page)] border border-[var(--border-soft)] hover:border-[var(--brand-forest)] rounded-xl p-3.5 space-y-1 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[14px] text-[var(--ink-primary)] inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[var(--brand-forest)]" />
                    <span>{ann.label}</span>
                  </span>
                  <span className="text-[12px] text-[var(--ink-muted)]">
                    {formatHumanDate(ann.image_date, "short")}
                  </span>
                </div>
                {ann.note && (
                  <p className="text-[13px] text-[var(--ink-secondary)]">{ann.note}</p>
                )}
                <div className="text-[12px] text-[var(--brand-forest)] font-medium pt-0.5">
                  Click to view on map →
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Chronological Decision, Watchdog & Note Log */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
            Recorded activity ({filteredEvents.length}
            {filter !== "all" ? ` of ${events.length}` : ""})
          </h3>

          {events.length > 0 && (
            <div className="inline-flex rounded-lg border border-[var(--border-soft)] bg-[var(--bg-page)] p-0.5 text-[12.5px]">
              {(
                [
                  ["all", "All"],
                  ["decisions", "Decisions"],
                  ["watchdog", "Watchdog"],
                  ["notes", "Map notes"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    filter === key
                      ? "bg-white text-[var(--ink-primary)] shadow-2xs"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {filteredEvents.length === 0 ? (
          <div className="bg-[var(--bg-page)] border border-dashed border-[var(--border-strong)] rounded-xl p-6 text-center text-[14px] text-[var(--ink-muted)]">
            {events.length === 0
              ? "No decisions, Watchdog checks, or map notes have been recorded for this alert yet."
              : "No recorded entries match the selected filter."}
          </div>
        ) : (
          <ol className="space-y-3">
            {filteredEvents.map((ev) => {
              const status =
                ev.decision_action === "escalate"
                  ? "escalated"
                  : ev.decision_action === "dismiss"
                  ? "dismissed"
                  : ev.decision_action === "hold"
                  ? "hold"
                  : ev.event_type === "case_reopened"
                  ? "reopened"
                  : null;

              const isWatchdogCheck =
                ev.event_type === "watchdog_checked" ||
                ev.event_type === "watchdog_no_usable_evidence" ||
                ev.event_type === "watchdog_evidence_updated";

              return (
                <li
                  key={ev.event_uuid}
                  className={`border rounded-xl p-4 space-y-2 text-[14px] ${
                    ev.event_type === "case_reopened"
                      ? "bg-[#fffbeb] border-[#f59e0b]"
                      : "bg-[var(--bg-page)] border-[var(--border-soft)]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {status ? (
                        <ReviewStatusBadge status={status} compact />
                      ) : isWatchdogCheck ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--bg-sage)] text-[var(--brand-forest)] border border-[#b8d8c8] text-[12px] font-semibold">
                          <RefreshCw className="w-3 h-3" />
                          <span>Watchdog check</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--status-info-bg)] text-[var(--status-info)] border border-[var(--status-info-border)] text-[12px] font-semibold">
                          <MapPin className="w-3.5 h-3.5" />
                          <span>Map note</span>
                        </span>
                      )}
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {ev.reason_label ?? "Activity recorded"}
                      </span>
                    </div>
                    <span className="text-[12.5px] text-[var(--ink-muted)]">
                      {ev.event_type === "case_reopened" || isWatchdogCheck ? (
                        <span className="inline-flex items-center gap-1">
                          <RotateCcw className="w-3 h-3" />
                          <strong>{ev.reviewer_id}</strong>
                        </span>
                      ) : (
                        <>
                          Reviewed by <strong>{ev.reviewer_id}</strong>
                        </>
                      )}
                    </span>
                  </div>

                  <p className="text-[var(--ink-primary)] leading-relaxed">{ev.note}</p>

                  {ev.expected_outcome && ev.decision_action && (
                    <div className="bg-[var(--status-info-bg)] border border-[var(--status-info-border)] rounded-lg px-3.5 py-2 text-[13px] text-[#123d5e] space-y-1">
                      <div>
                        <strong>What to check next:</strong> {ev.expected_outcome}
                      </div>
                      {ev.next_review_date && (
                        <div className="inline-flex items-center gap-1.5 text-[12.5px]">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Scheduled check: {formatHumanDate(ev.next_review_date)}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {ev.evidence_refs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {ev.evidence_refs.map((r) => (
                        <span
                          key={r}
                          className="text-[12px] px-2.5 py-0.5 rounded-full bg-white border border-[var(--border-soft)] text-[var(--ink-secondary)]"
                        >
                          {formatStoredEvidenceRef(r)}
                        </span>
                      ))}
                    </div>
                  )}

                  {ev.annotation_ids.length > 0 && (
                    <div className="text-[12.5px] text-[var(--ink-muted)]">
                      Linked map notes:{" "}
                      {ev.annotation_ids
                        .map((aid) => annById.get(aid)?.label ?? "Saved note")
                        .join(", ")}
                    </div>
                  )}

                  <div className="pt-2 border-t border-[var(--border-soft)] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--ink-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Saved {new Date(ev.created_at).toLocaleString()}</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-3">
                      <span>Based on evidence through {formatHumanDate(ev.evidence_as_of)}</span>
                      {ev.event_hash && (
                        <span
                          className="font-mono-tabular text-[11px] opacity-80"
                          title={`SHA-256 event integrity hash: ${ev.event_hash}`}
                        >
                          Hash {ev.event_hash.slice(0, 10)}…
                        </span>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
