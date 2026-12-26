"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  FileText,
  FlaskConical,
  Map as MapIcon,
  Shield,
} from "lucide-react";
import type {
  AnnotationCategory,
  CaseDetail,
  CaseSummary,
  CaseWorkflowState,
  DecisionAction,
  GeoJSONGeometry,
  ReviewAnnotation,
  ReviewEvent,
} from "@/lib/types";
import {
  EvidenceSummaryBadge,
  PriorityPill,
  ReviewStatusBadge,
} from "@/components/ui/Badges";
import {
  buildCaseNarrative,
  formatHumanDate,
  formatPlaceName,
} from "@/lib/plain-language";
import { CaseMap, type DrawTool } from "./CaseMap";
import { ImageComparator } from "./ImageComparator";
import { EvidenceTimeline } from "./EvidenceTimeline";
import { EvidencePanel } from "./EvidencePanel";
import { TwinExplorer } from "./TwinExplorer";
import { DecisionSection } from "./DecisionSection";
import { HistoryPanel } from "./HistoryPanel";
import { PrintReport } from "./PrintReport";
import { ReopenedAlertBanner } from "./ReopenedAlertBanner";
import { WatchdogPanel } from "./WatchdogPanel";

interface WorkspaceClientProps {
  caseData: CaseDetail;
  initialWorkflow: CaseWorkflowState;
  initialEvents: ReviewEvent[];
  initialAnnotations: ReviewAnnotation[];
  allCases: CaseSummary[];
}

type StageMode = "compare" | "map";

function geometryCenter(geom: GeoJSONGeometry): { lon: number; lat: number } | null {
  const xs: number[] = [];
  const ys: number[] = [];
  const walk = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === "number" && typeof c[1] === "number") {
      xs.push(c[0]);
      ys.push(c[1]);
    } else {
      for (const item of c) walk(item);
    }
  };
  walk(geom.coordinates);
  if (!xs.length) return null;
  return {
    lon: (Math.min(...xs) + Math.max(...xs)) / 2,
    lat: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
}

export function WorkspaceClient({
  caseData,
  initialWorkflow,
  initialEvents,
  initialAnnotations,
  allCases,
}: WorkspaceClientProps) {
  const router = useRouter();
  const [workflow, setWorkflow] = useState<CaseWorkflowState>(initialWorkflow);
  const [events, setEvents] = useState<ReviewEvent[]>(initialEvents);
  const [annotations, setAnnotations] = useState<ReviewAnnotation[]>(initialAnnotations);

  // Default to Before & After satellite comparison for immediate visual clarity!
  const [stageMode, setStageMode] = useState<StageMode>("compare");
  const [scientificMode, setScientificMode] = useState(false);
  const [showChangeOverlay, setShowChangeOverlay] = useState(false);
  const [showTwins, setShowTwins] = useState(false);
  const [selectedTwinId, setSelectedTwinId] = useState<string | null>(
    caseData.twins[0]?.id ?? null
  );
  const [focusedAnnotationId, setFocusedAnnotationId] = useState<string | null>(null);
  const [drawTool, setDrawTool] = useState<DrawTool>("none");
  const [flyTarget, setFlyTarget] = useState<{
    lon: number;
    lat: number;
    zoom?: number;
    nonce: number;
  } | null>(null);

  const initialBeforeDate = useMemo(() => {
    const earliestClearPreRgb = caseData.observations.find(
      (o) => o.phase === "pre_alert" && o.usable && o.mode === "true_color_rgb"
    );
    return earliestClearPreRgb?.date ?? caseData.defaults.before_date;
  }, [caseData.observations, caseData.defaults.before_date]);

  const [asOfDate, setAsOfDate] = useState<string>(caseData.defaults.as_of);
  const [activeImageDate, setActiveImageDate] = useState<string>(caseData.defaults.after_date);
  const [beforeDate, setBeforeDate] = useState<string>(initialBeforeDate);
  const [afterDate, setAfterDate] = useState<string>(caseData.defaults.after_date);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4500);
  }, []);

  const activeStep = useMemo(() => {
    const match = [...caseData.timeline].reverse().find((s) => s.as_of <= asOfDate);
    return match ?? caseData.timeline[0]!;
  }, [caseData.timeline, asOfDate]);

  const isReplaying = activeStep.as_of < caseData.defaults.as_of;

  const availableObservations = useMemo(
    () =>
      caseData.observations.filter(
        (o) => o.date <= activeStep.as_of && o.known_date <= activeStep.as_of
      ),
    [caseData.observations, activeStep.as_of]
  );

  const activeObs = useMemo(() => {
    const found = availableObservations.find((o) => o.date === activeImageDate);
    if (found) return found;
    return availableObservations[availableObservations.length - 1] ?? caseData.observations[0]!;
  }, [availableObservations, activeImageDate, caseData.observations]);

  const effectiveAfterDate = useMemo(() => {
    if (availableObservations.some((o) => o.date === afterDate)) return afterDate;
    const latestClear = [...availableObservations].reverse().find((o) => o.usable);
    return (
      latestClear?.date ??
      availableObservations[availableObservations.length - 1]?.date ??
      caseData.defaults.before_date
    );
  }, [availableObservations, afterDate, caseData.defaults.before_date]);

  const effectiveBeforeDate = useMemo(() => {
    if (availableObservations.some((o) => o.date === beforeDate)) return beforeDate;
    return availableObservations[0]?.date ?? caseData.defaults.before_date;
  }, [availableObservations, beforeDate, caseData.defaults.before_date]);

  const handleChangeAsOf = (nextAsOf: string) => {
    setAsOfDate(nextAsOf);
    const avail = caseData.observations.filter(
      (o) => o.date <= nextAsOf && o.known_date <= nextAsOf
    );
    const latestUsablePost = [...avail]
      .reverse()
      .find((o) => o.date >= caseData.first_date && o.usable);
    const chosen = latestUsablePost ?? avail[avail.length - 1];
    if (chosen) {
      setActiveImageDate(chosen.date);
      setAfterDate(chosen.date);
    }
  };

  const handleSelectImageDate = (d: string) => {
    setActiveImageDate(d);
    if (d >= caseData.first_date) {
      setAfterDate(d);
    } else {
      setBeforeDate(d);
    }
  };

  const currentIdx = allCases.findIndex((c) => c.id === caseData.id);
  const prevCase = currentIdx > 0 ? allCases[currentIdx - 1] : null;
  const nextCase =
    currentIdx >= 0 && currentIdx < allCases.length - 1 ? allCases[currentIdx + 1] : null;

  const narrative = useMemo(
    () => buildCaseNarrative(caseData, activeStep),
    [caseData, activeStep]
  );

  const handleSaveAnnotation = async (payload: {
    geometry: GeoJSONGeometry;
    category: AnnotationCategory;
    label: string;
    note: string;
    image_date: string;
  }) => {
    let reviewerId = "Reviewer-1";
    try {
      reviewerId = window.localStorage.getItem("twincheck_reviewer_id") || "Reviewer-1";
    } catch {
      // ignore
    }
    const res = await fetch(`/api/cases/${caseData.id}/annotations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        evidence_as_of: activeStep.as_of,
        reviewer_id: reviewerId,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to save map note.");
    setAnnotations(data.annotations);
    setEvents(data.events);
    if (data.workflow) setWorkflow(data.workflow);
    setFocusedAnnotationId(data.annotation.id);
    showToast(`Saved map note "${payload.label}".`);
  };

  const handleSubmitDecision = async (payload: {
    action: DecisionAction;
    reason_code: string;
    note: string;
    reviewer_id: string;
    evidence_as_of: string;
    evidence_refs: string[];
    annotation_ids: string[];
    expected_outcome: string | null;
    next_review_date: string | null;
  }): Promise<ReviewEvent> => {
    const res = await fetch(`/api/cases/${caseData.id}/decisions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to save decision.");
    setEvents(data.events);
    setWorkflow(data.workflow);
    showToast(`Saved your decision for ${caseData.id}.`);
    return data.event as ReviewEvent;
  };

  const handleRunWatchdogCheck = async (targetAsOf: string) => {
    let reviewerId = "Reviewer-1";
    try {
      reviewerId = window.localStorage.getItem("twincheck_reviewer_id") || "Reviewer-1";
    } catch {
      // ignore
    }
    const res = await fetch(`/api/cases/${caseData.id}/watchdog/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        evaluation_as_of: targetAsOf,
        triggered_by: reviewerId,
      }),
    });
    const data = await res.json();
    if (!res.ok && res.status !== 409) {
      throw new Error(data.error || "Could not run Watchdog evaluation.");
    }
    if (Array.isArray(data.events)) setEvents(data.events);
    if (data.workflow) setWorkflow(data.workflow);
    if (data.reopened) {
      showToast(`Watchdog reopened ${caseData.id} for another review.`);
    } else if (data.eligible && data.evaluation) {
      showToast(data.evaluation.plain_headline);
    }
    return data;
  };

  const handleReviewNewEvidence = (baselineImgDate: string, triggerImgDate: string) => {
    setStageMode("compare");
    const targetAsOf =
      workflow.reopen_event?.watchdog_payload?.evaluation_as_of ?? caseData.defaults.as_of;
    setAsOfDate(targetAsOf);
    setBeforeDate(baselineImgDate);
    setAfterDate(triggerImgDate);
    setActiveImageDate(triggerImgDate);
    document.getElementById("visual-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleLocateTwin = (lon: number, lat: number, id: string) => {
    setStageMode("map");
    setShowTwins(true);
    setSelectedTwinId(id);
    setFlyTarget({ lon, lat, zoom: 14.3, nonce: Date.now() });
    document.getElementById("visual-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleFocusAnnotation = (ann: ReviewAnnotation) => {
    setStageMode("map");
    setFocusedAnnotationId(ann.id);
    const center = geometryCenter(ann.geometry);
    if (center) {
      setFlyTarget({ lon: center.lon, lat: center.lat, zoom: 15.3, nonce: Date.now() });
    }
    document.getElementById("visual-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const currentOutlineHa =
    caseData.outlines[activeStep.outline_date]?.area_ha ?? caseData.area_ha;

  return (
    <>
      <div className="no-print flex-1 flex flex-col">
        {/* Clean Contextual Sub-Bar (sticky on desktop only so mobile keeps maximum reading space) */}
        <div className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)] lg:sticky lg:top-16 z-30">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13.5px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] border border-[var(--border-soft)]"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>All alerts</span>
              </Link>

              <div className="inline-flex items-center border border-[var(--border-soft)] rounded-lg overflow-hidden bg-[var(--bg-page)]">
                <button
                  type="button"
                  disabled={!prevCase}
                  onClick={() => prevCase && router.push(`/cases/${prevCase.id}`)}
                  className="p-2 hover:bg-white disabled:opacity-35 border-r border-[var(--border-soft)]"
                  aria-label="Previous alert"
                  title={prevCase ? `Previous alert (${prevCase.id})` : "First alert"}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                  value={caseData.id}
                  onChange={(e) => router.push(`/cases/${e.target.value}`)}
                  aria-label="Switch to another alert"
                  className="px-2.5 py-1.5 text-[13.5px] font-medium bg-transparent focus:outline-none max-w-[210px] sm:max-w-[260px]"
                >
                  {allCases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} · {formatPlaceName(c.protected, null, c.river_status)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!nextCase}
                  onClick={() => nextCase && router.push(`/cases/${nextCase.id}`)}
                  className="p-2 hover:bg-white disabled:opacity-35 border-l border-[var(--border-soft)]"
                  aria-label="Next alert"
                  title={nextCase ? `Next alert (${nextCase.id})` : "Last alert"}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <ReviewStatusBadge status={workflow.status} compact />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setScientificMode((v) => !v)}
                aria-pressed={scientificMode}
                title="Expand scientific measurements, NDVI values, and data sources across this page"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium border transition-colors ${
                  scientificMode
                    ? "bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]"
                    : "bg-[var(--bg-page)] text-[var(--ink-secondary)] border-[var(--border-soft)] hover:border-[var(--border-strong)]"
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Scientific details</span>
              </button>

              <a
                href={`/api/cases/${caseData.id}/export`}
                download={`TwinCheck_${caseData.id}_report.json`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium bg-[var(--bg-page)] text-[var(--ink-secondary)] border border-[var(--border-soft)] hover:border-[var(--border-strong)]"
                title="Download full case report as JSON"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Export</span>
              </a>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium bg-[var(--bg-page)] text-[var(--ink-secondary)] border border-[var(--border-soft)] hover:border-[var(--border-strong)]"
                title="Print or save PDF case report"
              >
                <FileText className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Print</span>
              </button>

              <a
                href="#decision-section"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[13.5px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white transition-colors"
              >
                <span>Make a decision</span>
                <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        {/* Non-blocking Confirmation Toast */}
        {toast && (
          <div
            role="status"
            className="bg-[#122b21] text-emerald-100 px-4 py-2 text-[13.5px] font-medium"
          >
            <div className="max-w-[1320px] mx-auto flex items-center justify-between">
              <span>{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-emerald-300 hover:text-white underline text-[12.5px]"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* Calm, Guided Single-Column Editorial Investigation Flow */}
        <div className="max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-5">
          {/* 1. CASE BRIEF: What happened here? Where? How much forest? */}
          <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--ink-muted)]">
                <span className="font-mono-tabular font-semibold text-[var(--ink-secondary)]">
                  Alert {caseData.id}
                </span>
                <span aria-hidden="true">·</span>
                <span>First alert {formatHumanDate(caseData.first_date)}</span>
                {caseData.protected.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-[var(--brand-forest)] font-semibold">
                      <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                      {formatPlaceName(caseData.protected, null)}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-tight text-[var(--ink-primary)] leading-tight">
                  {narrative.headline}
                </h1>
                <div className="flex flex-wrap items-center gap-2">
                  <EvidenceSummaryBadge reading={activeStep.reading} />
                  <PriorityPill tier={caseData.priority.tier} />
                  <ReviewStatusBadge status={workflow.status} />
                </div>
              </div>

              <p className="text-[15px] text-[var(--ink-secondary)] leading-relaxed max-w-4xl">
                {narrative.summary}
              </p>
            </div>

            {/* Clearly Separated Area Measurements (never double-counted) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3.5 py-2.5">
                <div className="text-[12px] text-[var(--ink-muted)]">
                  Marked outline area
                </div>
                <div className="text-[18px] font-semibold text-[var(--ink-primary)]">
                  {currentOutlineHa.toFixed(2)} ha
                </div>
                <div className="text-[11.5px] text-[var(--ink-muted)]">
                  Original alert cluster: {caseData.area_ha.toFixed(2)} ha
                </div>
              </div>

              <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3.5 py-2.5">
                <div className="text-[12px] text-[var(--ink-muted)]">
                  Forested before alert
                </div>
                <div className="text-[18px] font-semibold text-[var(--ink-primary)]">
                  {activeStep.forest_ha.toFixed(2)} ha
                </div>
                <div className="text-[11.5px] text-[var(--ink-muted)]">
                  Established canopy beforehand
                </div>
              </div>

              <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3.5 py-2.5">
                <div className="text-[12px] text-[var(--ink-muted)]">
                  Forest loss inside outline
                </div>
                <div
                  className={`text-[18px] font-semibold ${
                    activeStep.lost_ha && activeStep.lost_ha > 0
                      ? "text-[var(--status-danger)]"
                      : "text-[var(--ink-primary)]"
                  }`}
                >
                  {activeStep.lost_ha !== null
                    ? `${activeStep.lost_ha.toFixed(2)} ha`
                    : "Not measured"}
                </div>
                <div className="text-[11.5px] text-[var(--ink-muted)]">
                  Inside the red marked boundary
                </div>
              </div>

              <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3.5 py-2.5">
                <div className="text-[12px] text-[var(--ink-muted)]">
                  Nearby change (within 100 m)
                </div>
                <div
                  className={`text-[18px] font-semibold ${
                    (activeStep.checks.nearby.lost_ha ?? 0) >= 0.2
                      ? "text-[var(--status-warning)]"
                      : "text-[var(--ink-primary)]"
                  }`}
                >
                  {activeStep.checks.nearby.lost_ha !== null
                    ? `${activeStep.checks.nearby.lost_ha.toFixed(2)} ha`
                    : "Not measured"}
                </div>
                <div className="text-[11.5px] text-[var(--ink-muted)]">
                  Outside outline · kept separate
                </div>
              </div>
            </div>

            {/* Honest caveats & retrospective provider update (strictly hidden during historical replay) */}
            <div className="flex flex-col gap-2 text-[13px] text-[var(--ink-muted)]">
              <p>
                Satellite imagery shows suspected vegetation change only and cannot determine
                whether clearing was legally authorised.
              </p>

              {!isReplaying && caseData.retrospective.withdrawn_frac >= 0.25 && (
                <div className="bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-xl px-4 py-2.5 text-[#7c3b07] flex items-start gap-2.5">
                  <Archive className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>Later provider update (archived comparison):</strong> The upstream alert
                    provider later withdrew{" "}
                    <strong>{Math.round(caseData.retrospective.withdrawn_frac * 100)}%</strong> of
                    this alert&apos;s pixels in a subsequent archive release. A withdrawn alert is
                    not proof of a false alarm—always check the satellite imagery directly.
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* SIGNATURE REOPENED-ALERT EXPERIENCE (shown whenever Watchdog reopened this alert) */}
          {workflow.status === "reopened" && workflow.reopen_event && (
            <ReopenedAlertBanner
              caseData={caseData}
              reopenEvent={workflow.reopen_event}
              scientificMode={scientificMode}
              onReviewNewEvidence={handleReviewNewEvidence}
            />
          )}

          {/* 2. SATELLITE IMAGERY CENTERPIECE + CHANGE OVER TIME */}
          <section id="visual-stage" className="space-y-4 scroll-mt-24">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[20px] font-semibold text-[var(--ink-primary)]">
                  What did this area look like before and after?
                </h2>
                <p className="text-[13.5px] text-[var(--ink-secondary)]">
                  Compare dated Sentinel-2 satellite images directly, or switch to the interactive
                  map to inspect surroundings and draw notes.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Satellite viewer mode"
                className="inline-flex rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-1 shadow-2xs"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={stageMode === "compare"}
                  onClick={() => {
                    setDrawTool("none");
                    setStageMode("compare");
                  }}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13.5px] font-semibold transition-colors ${
                    stageMode === "compare"
                      ? "bg-[var(--brand-forest)] text-white"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Columns2 className="w-4 h-4" aria-hidden="true" />
                  <span>Before &amp; After</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={stageMode === "map"}
                  onClick={() => setStageMode("map")}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13.5px] font-semibold transition-colors ${
                    stageMode === "map"
                      ? "bg-[var(--brand-forest)] text-white"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <MapIcon className="w-4 h-4" aria-hidden="true" />
                  <span>Explore on Map &amp; Draw Notes</span>
                </button>
              </div>
            </div>

            {stageMode === "compare" ? (
              <ImageComparator
                caseData={caseData}
                activeStep={activeStep}
                availableObservations={availableObservations}
                beforeDate={effectiveBeforeDate}
                afterDate={effectiveAfterDate}
                onChangeBefore={setBeforeDate}
                onChangeAfter={setAfterDate}
                showChangeOverlay={showChangeOverlay}
                onToggleChangeOverlay={setShowChangeOverlay}
                scientificMode={scientificMode}
              />
            ) : (
              <CaseMap
                caseData={caseData}
                activeStep={activeStep}
                activeObs={activeObs}
                selectedTwinId={selectedTwinId}
                onSelectTwin={setSelectedTwinId}
                annotations={annotations}
                focusedAnnotationId={focusedAnnotationId}
                showChangeOverlay={showChangeOverlay}
                onToggleChangeOverlay={setShowChangeOverlay}
                showTwins={showTwins}
                onToggleTwins={setShowTwins}
                drawTool={drawTool}
                onDrawToolChange={setDrawTool}
                onSaveAnnotation={handleSaveAnnotation}
                flyTarget={flyTarget}
              />
            )}

            <EvidenceTimeline
              caseData={caseData}
              asOfDate={asOfDate}
              activeStep={activeStep}
              activeImageDate={activeObs.date}
              events={events}
              onChangeAsOf={handleChangeAsOf}
              onSelectImageDate={handleSelectImageDate}
            />

            <WatchdogPanel
              caseData={caseData}
              activeStep={activeStep}
              workflow={workflow}
              scientificMode={scientificMode}
              onChangeAsOf={handleChangeAsOf}
              onRunWatchdogCheck={handleRunWatchdogCheck}
            />
          </section>

          {/* 3. SIGNATURE FEATURE: Compare with Nearby Forests (Spatial Twins) */}
          <TwinExplorer
            caseData={caseData}
            activeStep={activeStep}
            selectedTwinId={selectedTwinId}
            onSelectTwin={setSelectedTwinId}
            onLocateTwin={handleLocateTwin}
            onShowTwinsOnMap={() => {
              setStageMode("map");
              setShowTwins(true);
              document
                .getElementById("visual-stage")
                ?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            scientificMode={scientificMode}
          />

          {/* 4. QUESTION-DRIVEN EVIDENCE REVIEW */}
          <EvidencePanel
            caseData={caseData}
            activeStep={activeStep}
            scientificMode={scientificMode}
          />

          {/* 5. SELF-EXPLANATORY DECISION AREA */}
          <DecisionSection
            caseData={caseData}
            activeStep={activeStep}
            annotations={annotations}
            nextPendingCase={nextCase ?? null}
            onSubmit={handleSubmitDecision}
          />

          {/* 6. SAVED MAP NOTES & REVIEW HISTORY */}
          <HistoryPanel
            caseData={caseData}
            events={events}
            annotations={annotations}
            onFocusAnnotation={handleFocusAnnotation}
            onPrint={() => window.print()}
          />
        </div>
      </div>

      <PrintReport
        caseData={caseData}
        activeStep={activeStep}
        workflow={workflow}
        events={events}
        annotations={annotations}
        beforeDate={effectiveBeforeDate}
        afterDate={effectiveAfterDate}
      />
    </>
  );
}
