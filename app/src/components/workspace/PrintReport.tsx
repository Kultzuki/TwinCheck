"use client";

import type {
  CaseDetail,
  CaseWorkflowState,
  ReviewAnnotation,
  ReviewEvent,
  TimelineStep,
} from "@/lib/types";
import {
  buildAlertHeadline,
  formatHumanDate,
  formatPlaceName,
  formatStoredEvidenceRef,
  PLAIN_READING,
  PLAIN_WORKFLOW_STATUS,
} from "@/lib/plain-language";

import type { WorkspaceMode } from "@/lib/workspace";

interface PrintReportProps {
  workspace?: WorkspaceMode;
  caseData: CaseDetail;
  activeStep: TimelineStep;
  workflow: CaseWorkflowState;
  events: ReviewEvent[];
  annotations: ReviewAnnotation[];
  beforeDate: string;
  afterDate: string;
}

function formatPrintEventAction(ev: ReviewEvent): {
  eventTypeLabel: string;
  actionLabel: string;
  reasonText: string;
} {
  if (ev.decision_action === "escalate") {
    return {
      eventTypeLabel: "Human decision",
      actionLabel: "Flagged for investigation",
      reasonText: ev.reason_label ?? ev.reason_code ?? "—",
    };
  }
  if (ev.decision_action === "hold") {
    return {
      eventTypeLabel: "Human decision",
      actionLabel: "Waiting for more evidence",
      reasonText: ev.reason_label ?? ev.reason_code ?? "—",
    };
  }
  if (ev.decision_action === "dismiss") {
    return {
      eventTypeLabel: "Human decision",
      actionLabel: "Dismissed",
      reasonText: ev.reason_label ?? ev.reason_code ?? "—",
    };
  }
  if (ev.event_type === "annotation_created") {
    return {
      eventTypeLabel: "Map note",
      actionLabel: "Annotation added",
      reasonText: ev.reason_label ?? "Map note",
    };
  }
  if (ev.event_type === "case_reopened") {
    return {
      eventTypeLabel: "Watchdog",
      actionLabel: "Reopened for review",
      reasonText: ev.reason_label ?? ev.reason_code ?? "New contradictory evidence",
    };
  }
  return {
    eventTypeLabel: "Watchdog",
    actionLabel: "Monitoring check",
    reasonText: ev.reason_label ?? ev.reason_code ?? "Watchdog check",
  };
}

export function PrintReport({
  workspace = "normal",
  caseData,
  activeStep,
  workflow,
  events,
  annotations,
  beforeDate,
  afterDate,
}: PrintReportProps) {
  const isReplaying = activeStep.as_of < caseData.defaults.as_of;
  const visibleEvents = isReplaying
    ? events.filter((e) => e.evidence_as_of <= activeStep.as_of)
    : events;
  const visibleAnnotations = isReplaying
    ? annotations.filter(
        (a) => a.image_date <= activeStep.as_of && a.evidence_as_of <= activeStep.as_of
      )
    : annotations;
  const showReopenBanner =
    workflow.reopen_event?.watchdog_payload &&
    (!isReplaying || workflow.reopen_event.evidence_as_of <= activeStep.as_of);

  const beforeObs = caseData.observations.find(
    (o) => o.date === beforeDate && o.date <= activeStep.as_of && o.known_date <= activeStep.as_of
  );
  const afterObs = caseData.observations.find(
    (o) => o.date === afterDate && o.date <= activeStep.as_of && o.known_date <= activeStep.as_of
  );
  const headline = buildAlertHeadline(
    activeStep.reading,
    caseData.protected,
    caseData.water_m,
    activeStep.checks.river.status
  );

  return (
    <section className="hidden print-only text-black bg-white p-2 space-y-5 text-[12px]">
      <header className="border-b-2 border-black pb-3 flex items-start justify-between">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-gray-600">
            TwinCheck · Forest Alert Review Report
            {workspace === "demo" ? " (DEMONSTRATION WORKSPACE — SIMULATED REVIEW)" : ""}
            {isReplaying ? ` · HISTORICAL REPLAY SNAPSHOT (${formatHumanDate(activeStep.as_of)})` : ""}
          </div>
          <div className="text-[20px] font-bold mt-0.5">
            {headline} ({caseData.id})
          </div>
          <p className="text-[11px] text-gray-700 mt-1">
            Location: {formatPlaceName(caseData.protected, caseData.water_m, activeStep.checks.river.status)} ·{" "}
            Coordinates: {caseData.lat.toFixed(5)}, {caseData.lon.toFixed(5)}
          </p>
        </div>
        <div className="text-right text-[11px]">
          <div>
            <strong>Current review status:</strong> {PLAIN_WORKFLOW_STATUS[workflow.status].label}
          </div>
          <div>Evidence cutoff: {formatHumanDate(activeStep.as_of)}</div>
          <div>Printed: {formatHumanDate(new Date().toISOString().slice(0, 10))}</div>
        </div>
      </header>

      <div className="grid grid-cols-4 gap-3 border border-gray-300 rounded p-3 print-break-avoid">
        <div>
          <div className="text-[10px] uppercase text-gray-500">What evidence suggests</div>
          <div className="font-bold text-[12px]">{PLAIN_READING[activeStep.reading].shortLabel}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-gray-500">Forested before alert</div>
          <div className="font-bold text-[12px]">{activeStep.forest_ha.toFixed(2)} ha</div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-gray-500">Loss inside outline</div>
          <div className="font-bold text-[12px]">
            {activeStep.lost_ha !== null ? `${activeStep.lost_ha.toFixed(2)} ha` : "Not measured"}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-gray-500">Nearby change (within 100 m)</div>
          <div className="font-bold text-[12px]">
            {activeStep.checks.nearby.lost_ha !== null
              ? `${activeStep.checks.nearby.lost_ha.toFixed(2)} ha`
              : "Not measured"}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 print-break-avoid">
        {beforeObs && (
          <figure className="border border-gray-300 p-2 rounded">
            <img src={beforeObs.image} alt={`Before ${beforeObs.date}`} className="w-full aspect-square object-cover" />
            <figcaption className="mt-1.5 text-[11px]">
              <strong>Before:</strong> {formatHumanDate(beforeObs.date)} ({Math.round(beforeObs.clear * 100)}% clear)
            </figcaption>
          </figure>
        )}
        {afterObs && (
          <figure className="border border-gray-300 p-2 rounded">
            <img src={afterObs.image} alt={`After ${afterObs.date}`} className="w-full aspect-square object-cover" />
            <figcaption className="mt-1.5 text-[11px]">
              <strong>{afterObs.phase === "pre_alert" ? "Latest pre-alert:" : "After:"}</strong>{" "}
              {formatHumanDate(afterObs.date)} ({Math.round(afterObs.clear * 100)}% clear)
            </figcaption>
          </figure>
        )}
      </div>

      {showReopenBanner && workflow.reopen_event?.watchdog_payload && (
        <div className="border-2 border-amber-600 bg-amber-50 rounded p-3 space-y-1.5 print-break-avoid">
          <div className="font-bold text-[13px]">
            Watchdog Reopening Notice — {workflow.reopen_event.watchdog_payload.plain_headline}
          </div>
          <div>
            <strong>What was expected:</strong> {workflow.reopen_event.watchdog_payload.what_expected}
          </div>
          <div>
            <strong>What changed:</strong> {workflow.reopen_event.watchdog_payload.what_changed}
          </div>
          <div>
            <strong>Why it returned:</strong> {workflow.reopen_event.watchdog_payload.why_outcome}
          </div>
        </div>
      )}

      <div className="space-y-2 print-break-avoid">
        <h2 className="text-[14px] font-bold border-b border-gray-300 pb-1">
          {isReplaying
            ? `Review History Through ${formatHumanDate(activeStep.as_of)} (${visibleEvents.length} of ${events.length} total entries)`
            : `Tamper-Evident Review History (${visibleEvents.length} recorded entries)`}
        </h2>
        {visibleEvents.length === 0 ? (
          <p className="text-gray-600">No review entries recorded through this evidence cutoff.</p>
        ) : (
          <table className="w-full border-collapse text-[10.5px]">
            <thead>
              <tr className="border-b border-gray-400 text-left">
                <th className="py-1 pr-2">Recorded</th>
                <th className="py-1 pr-2">Evidence As Of</th>
                <th className="py-1 pr-2">Event &amp; Action</th>
                <th className="py-1 pr-2">Reason</th>
                <th className="py-1 pr-2">Reviewer</th>
                <th className="py-1">Explanation &amp; Next Check</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {visibleEvents.map((ev) => {
                const meta = formatPrintEventAction(ev);
                return (
                  <tr key={ev.event_uuid}>
                    <td className="py-1.5 pr-2 whitespace-nowrap">
                      {formatHumanDate(ev.created_at.slice(0, 10), "long")}
                    </td>
                    <td className="py-1.5 pr-2 whitespace-nowrap">
                      {formatHumanDate(ev.evidence_as_of, "long")}
                    </td>
                    <td className="py-1.5 pr-2">
                      <div className="text-[9.5px] uppercase text-gray-500">{meta.eventTypeLabel}</div>
                      <div className="font-semibold">{meta.actionLabel}</div>
                    </td>
                    <td className="py-1.5 pr-2">{meta.reasonText}</td>
                    <td className="py-1.5 pr-2">{ev.reviewer_id}</td>
                    <td className="py-1.5">
                      <div>{ev.note}</div>
                      {ev.expected_outcome && (
                        <div className="text-gray-700 mt-0.5">
                          <strong>What to check next:</strong> {ev.expected_outcome}
                          {ev.next_review_date ? ` (${formatHumanDate(ev.next_review_date, "long")})` : ""}
                        </div>
                      )}
                      {ev.evidence_refs.length > 0 && (
                        <div className="text-gray-600 mt-0.5">
                          Evidence cited: {ev.evidence_refs.map(formatStoredEvidenceRef).join("; ")}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {visibleAnnotations.length > 0 && (
        <div className="space-y-1.5 print-break-avoid">
          <h2 className="text-[14px] font-bold border-b border-gray-300 pb-1">
            Map Notes ({visibleAnnotations.length})
          </h2>
          {visibleAnnotations.map((a) => (
            <div key={a.id} className="text-[11px] border border-gray-200 rounded p-2">
              <strong>{a.label}</strong> ({a.geometry_type}) — Image {formatHumanDate(a.image_date, "long")} ·
              Evidence as of {formatHumanDate(a.evidence_as_of, "long")} · {a.note || "No additional note"}
            </div>
          ))}
        </div>
      )}

      <footer className="border-t border-gray-300 pt-2 text-[10px] text-gray-600 space-y-1">
        <div>
          <strong>Tamper-evident audit chain:</strong>{" "}
          {events.length > 0 && events[events.length - 1]?.event_hash
            ? `SHA-256 linked across ${events.length} total stored event(s). Final chain reference: ${events[events.length - 1]!.event_hash}. Verify by exporting JSON and uploading to TwinCheck's Review History verifier.`
            : "No review events recorded yet."}
        </div>
        <div>
          <strong>Data sources:</strong> {caseData.provenance.alert_source};{" "}
          {caseData.provenance.optical_source}; {caseData.provenance.radar_source};{" "}
          {caseData.provenance.context_sources}.
        </div>
        <div>
          <strong>Interpretation &amp; limitations:</strong> Suspected clearing, authorisation
          unknown. Satellite imagery cannot determine whether clearing was legally permitted or map
          farm parcel boundaries. Historical replay uses archived Aug–Oct 2025 imagery.
        </div>
      </footer>
    </section>
  );
}
