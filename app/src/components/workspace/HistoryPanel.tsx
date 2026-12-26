"use client";

import { Calendar, Clock, Download, FileText, MapPin, ShieldCheck } from "lucide-react";
import type { CaseDetail, ReviewAnnotation, ReviewEvent } from "@/lib/types";
import { ReviewStatusBadge } from "@/components/ui/Badges";
import { formatHumanDate, formatStoredEvidenceRef } from "@/lib/plain-language";

interface HistoryPanelProps {
  caseData: CaseDetail;
  events: ReviewEvent[];
  annotations: ReviewAnnotation[];
  onFocusAnnotation: (ann: ReviewAnnotation) => void;
  onPrint: () => void;
}

export function HistoryPanel({
  caseData,
  events,
  annotations,
  onFocusAnnotation,
  onPrint,
}: HistoryPanelProps) {
  const annById = new Map(annotations.map((a) => [a.id, a]));

  return (
    <section
      id="history-section"
      aria-labelledby="history-heading"
      className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 sm:p-6 space-y-5 scroll-mt-24"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2
            id="history-heading"
            className="text-[19px] font-semibold text-[var(--ink-primary)] flex items-center gap-2"
          >
            <ShieldCheck className="w-5 h-5 text-[var(--brand-forest)]" aria-hidden="true" />
            <span>Review history &amp; saved map notes</span>
          </h2>
          <p className="text-[13.5px] text-[var(--ink-secondary)] mt-0.5">
            Every decision and map note is preserved chronologically and never silently erased.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/cases/${caseData.id}/export`}
            download={`TwinCheck_${caseData.id}_report.json`}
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

      {/* Saved Map Notes */}
      {annotations.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
            Saved map notes ({annotations.length})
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

      {/* Chronological Decision & Note Log */}
      <div className="space-y-2.5">
        <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
          Recorded activity ({events.length})
        </h3>
        {events.length === 0 ? (
          <div className="bg-[var(--bg-page)] border border-dashed border-[var(--border-strong)] rounded-xl p-6 text-center text-[14px] text-[var(--ink-muted)]">
            No decisions or map notes have been recorded for this alert yet.
          </div>
        ) : (
          <ol className="space-y-3">
            {[...events].reverse().map((ev) => {
              const status =
                ev.decision_action === "escalate"
                  ? "escalated"
                  : ev.decision_action === "dismiss"
                  ? "dismissed"
                  : ev.decision_action === "hold"
                  ? "hold"
                  : null;

              return (
                <li
                  key={ev.event_uuid}
                  className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-2 text-[14px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {status ? (
                        <ReviewStatusBadge status={status} compact />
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
                      Reviewed by <strong>{ev.reviewer_id}</strong>
                    </span>
                  </div>

                  <p className="text-[var(--ink-primary)] leading-relaxed">{ev.note}</p>

                  {ev.expected_outcome && (
                    <div className="bg-[var(--status-info-bg)] border border-[var(--status-info-border)] rounded-lg px-3.5 py-2 text-[13px] text-[#123d5e] space-y-1">
                      <div>
                        <strong>What to check next:</strong> {ev.expected_outcome}
                      </div>
                      {ev.next_review_date && (
                        <div className="inline-flex items-center gap-1.5 text-[12.5px]">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Suggested follow-up: {formatHumanDate(ev.next_review_date)}</span>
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
                    <span>Based on evidence through {formatHumanDate(ev.evidence_as_of)}</span>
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
