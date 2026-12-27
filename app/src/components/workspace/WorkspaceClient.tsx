"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
import {
  withWorkspaceQuery,
  WORKSPACE_HEADER,
  type WorkspaceMode,
} from "@/lib/workspace";
import { CaseMap, EMPTY_MAP_DRAFT, type DrawTool, type MapNoteDraft } from "./CaseMap";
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
  workspace?: WorkspaceMode;
  initialAsOf?: string;
  caseData: CaseDetail;
  initialWorkflow: CaseWorkflowState;
  initialEvents: ReviewEvent[];
  initialAnnotations: ReviewAnnotation[];
  allCases: CaseSummary[];
}

type StageMode = "compare" | "map";

const REVIEW_SECTIONS = [
  { id: "visual-stage", step: "1", label: "Compare imagery", shortLabel: "1. Imagery" },
  {
    id: "nearby-forests-section",
    step: "2",
    label: "Check nearby forests",
    shortLabel: "2. Nearby forests",
  },
  {
    id: "evidence-review-section",
    step: "3",
    label: "Review supporting evidence",
    shortLabel: "3. Evidence",
  },
  {
    id: "decision-section",
    step: "4",
    label: "Record a decision",
    shortLabel: "4. Decision",
  },
  { id: "history-section", step: null, label: "History", shortLabel: "History" },
] as const;

function scrollElementIntoView(el: HTMLElement | null) {
  if (!el) return;
  const prefersReduced =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  el.scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth", block: "start" });
}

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
  workspace = "normal",
  initialAsOf,
  caseData,
  initialWorkflow,
  initialEvents,
  initialAnnotations,
  allCases,
}: WorkspaceClientProps) {
  const router = useRouter();
  const wsHref = useCallback(
    (href: string) => withWorkspaceQuery(href, workspace),
    [workspace]
  );

  const [workflow, setWorkflow] = useState<CaseWorkflowState>(initialWorkflow);
  const [events, setEvents] = useState<ReviewEvent[]>(initialEvents);
  const [annotations, setAnnotations] = useState<ReviewAnnotation[]>(initialAnnotations);

  // Sync props when route refreshes (e.g., after demo reset)
  useEffect(() => {
    setWorkflow(initialWorkflow);
    setEvents(initialEvents);
    setAnnotations(initialAnnotations);
  }, [initialWorkflow, initialEvents, initialAnnotations]);

  // Lifted map note draft state survives tab switches between Before & After and Map without losing text
  const [mapDraft, setMapDraft] = useState<MapNoteDraft>(EMPTY_MAP_DRAFT);
  const [decisionDraftDirty, setDecisionDraftDirty] = useState(false);
  const mapDraftDirty = Boolean(
    mapDraft.completedGeometry ||
      mapDraft.draftPoints.length > 0 ||
      mapDraft.label.trim() ||
      mapDraft.note.trim()
  );
  const hasUnsavedDraft = mapDraftDirty || decisionDraftDirty;

  useEffect(() => {
    if (!hasUnsavedDraft) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedDraft]);

  const confirmLeaveIfDirty = useCallback((): boolean => {
    if (!hasUnsavedDraft) return true;
    return window.confirm(
      "You have an unsaved map note or decision draft. Leave this alert and discard your draft?"
    );
  }, [hasUnsavedDraft]);

  const navigateWithGuard = useCallback(
    (href: string) => {
      if (!confirmLeaveIfDirty()) return;
      router.push(wsHref(href));
    },
    [confirmLeaveIfDirty, router, wsHref]
  );

  // Default to Before & After satellite comparison for immediate visual clarity!
  const [stageMode, setStageMode] = useState<StageMode>("compare");
  const [compareSubMode, setCompareSubMode] = useState<"swipe" | "side_by_side" | "single">("swipe");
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

  const resolvedInitialAsOf = useMemo(() => {
    if (!initialAsOf) return caseData.defaults.as_of;
    const minDate = caseData.timeline[0]?.as_of ?? caseData.first_date;
    const maxDate = caseData.defaults.as_of;
    if (initialAsOf < minDate) return minDate;
    if (initialAsOf > maxDate) return maxDate;
    return initialAsOf;
  }, [initialAsOf, caseData.timeline, caseData.first_date, caseData.defaults.as_of]);

  const resolvedInitialAfterDate = useMemo(() => {
    if (resolvedInitialAsOf >= caseData.defaults.as_of) return caseData.defaults.after_date;
    const avail = caseData.observations.filter(
      (o) => o.date <= resolvedInitialAsOf && o.known_date <= resolvedInitialAsOf
    );
    const latestUsablePost = [...avail]
      .reverse()
      .find((o) => o.date >= caseData.first_date && o.usable);
    return (
      latestUsablePost?.date ??
      avail[avail.length - 1]?.date ??
      caseData.defaults.before_date
    );
  }, [
    resolvedInitialAsOf,
    caseData.defaults.as_of,
    caseData.defaults.after_date,
    caseData.defaults.before_date,
    caseData.observations,
    caseData.first_date,
  ]);

  const [asOfDate, setAsOfDate] = useState<string>(resolvedInitialAsOf);
  const [activeImageDate, setActiveImageDate] = useState<string>(resolvedInitialAfterDate);
  const [beforeDate, setBeforeDate] = useState<string>(initialBeforeDate);
  const [afterDate, setAfterDate] = useState<string>(resolvedInitialAfterDate);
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

  const handleChangeAsOf = useCallback(
    (nextAsOf: string, syncUrl = true) => {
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
      if (syncUrl && typeof window !== "undefined") {
        const url = new URL(window.location.href);
        if (nextAsOf >= caseData.defaults.as_of) {
          url.searchParams.delete("as_of");
        } else {
          url.searchParams.set("as_of", nextAsOf);
        }
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
    },
    [caseData.observations, caseData.first_date, caseData.defaults.as_of]
  );

  // Sync browser Back/Forward navigation with as_of query parameter
  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const paramAsOf = params.get("as_of");
      const minDate = caseData.timeline[0]?.as_of ?? caseData.first_date;
      const maxDate = caseData.defaults.as_of;
      if (paramAsOf && /^\d{4}-\d{2}-\d{2}$/.test(paramAsOf)) {
        const clamped = paramAsOf < minDate ? minDate : paramAsOf > maxDate ? maxDate : paramAsOf;
        handleChangeAsOf(clamped, false);
      } else {
        handleChangeAsOf(maxDate, false);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [caseData.timeline, caseData.first_date, caseData.defaults.as_of, handleChangeAsOf]);

  const handleChangeAfter = useCallback((d: string) => {
    setAfterDate(d);
    setActiveImageDate(d);
  }, []);

  const handleSelectImageDate = useCallback(
    (d: string) => {
      setActiveImageDate(d);
      if (stageMode === "compare" && compareSubMode === "single") {
        // In Single mode only afterDate is rendered, so always update it
        setAfterDate(d);
      } else if (d >= caseData.first_date) {
        setAfterDate(d);
      } else {
        setBeforeDate(d);
      }
    },
    [stageMode, compareSubMode, caseData.first_date]
  );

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
    let reviewerId = workspace === "demo" ? "Demo Reviewer (Simulated)" : "Reviewer-1";
    if (workspace !== "demo") {
      try {
        reviewerId = window.localStorage.getItem("twincheck_reviewer_id") || "Reviewer-1";
      } catch {
        // ignore
      }
    }
    const res = await fetch(`/api/cases/${caseData.id}/annotations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [WORKSPACE_HEADER]: workspace,
      },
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
      headers: {
        "Content-Type": "application/json",
        [WORKSPACE_HEADER]: workspace,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to save decision.");
    setEvents(data.events);
    setWorkflow(data.workflow);
    showToast(`Saved your decision for ${caseData.id}.`);
    return data.event as ReviewEvent;
  };

  const handleRunWatchdogCheck = async (targetAsOf: string, expectedDecisionUuid?: string) => {
    let reviewerId = workspace === "demo" ? "Demo Reviewer (Simulated)" : "Reviewer-1";
    if (workspace !== "demo") {
      try {
        reviewerId = window.localStorage.getItem("twincheck_reviewer_id") || "Reviewer-1";
      } catch {
        // ignore
      }
    }
    const res = await fetch(`/api/cases/${caseData.id}/watchdog/check`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [WORKSPACE_HEADER]: workspace,
      },
      body: JSON.stringify({
        evaluation_as_of: targetAsOf,
        expected_decision_uuid: expectedDecisionUuid ?? workflow.latest_decision?.event_uuid ?? null,
        triggered_by: reviewerId,
      }),
    });
    const data = await res.json();
    if (!res.ok && res.status !== 409) {
      throw new Error(data.error || "Could not run Watchdog evaluation.");
    }
    if (Array.isArray(data.events)) setEvents(data.events);
    if (data.workflow) setWorkflow(data.workflow);
    if (data.conflict) {
      showToast("Another decision was saved after this page loaded — refreshed view.");
    } else if (data.reopened) {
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
    handleChangeAsOf(targetAsOf);
    setBeforeDate(baselineImgDate);
    setAfterDate(triggerImgDate);
    setActiveImageDate(triggerImgDate);
    scrollElementIntoView(document.getElementById("visual-stage"));
  };

  const handleLocateTwin = (lon: number, lat: number, id: string) => {
    setStageMode("map");
    setShowTwins(true);
    setSelectedTwinId(id);
    setFlyTarget({ lon, lat, zoom: 14.3, nonce: Date.now() });
    scrollElementIntoView(document.getElementById("visual-stage"));
  };

  const handleFocusAnnotation = (ann: ReviewAnnotation) => {
    setStageMode("map");
    setFocusedAnnotationId(ann.id);
    const center = geometryCenter(ann.geometry);
    if (center) {
      setFlyTarget({ lon: center.lon, lat: center.lat, zoom: 15.3, nonce: Date.now() });
    }
    scrollElementIntoView(document.getElementById("visual-stage"));
  };

  const currentOutlineHa =
    activeStep.outline_ha ??
    caseData.outlines[activeStep.outline_date]?.area_ha ??
    caseData.area_ha;

  // Replay-safe views: filter annotations, reopening banner, and priority by activeStep.as_of
  const datedAnnotations = useMemo(
    () =>
      annotations.filter(
        (a) =>
          !a.archived &&
          a.image_date <= activeStep.as_of &&
          a.evidence_as_of <= activeStep.as_of
      ),
    [annotations, activeStep.as_of]
  );

  const activePriority = isReplaying && activeStep.priority ? activeStep.priority : caseData.priority;
  const showReopenBanner =
    workflow.status === "reopened" &&
    Boolean(workflow.reopen_event) &&
    (!isReplaying || (workflow.reopen_event!.evidence_as_of <= activeStep.as_of));

  // Track which review stage is currently in view for the section navigator
  const [activeSectionId, setActiveSectionId] = useState<string>("visual-stage");

  useEffect(() => {
    const sectionIds = REVIEW_SECTIONS.map((s) => s.id);
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0) return;

    const visibleRatios = new Map<string, number>();
    let rafId: number | null = null;

    const updateFromScroll = () => {
      rafId = null;
      const markerY = window.scrollY + 200;
      let current: string = REVIEW_SECTIONS[0].id;
      for (const el of elements) {
        if (el.offsetTop <= markerY) {
          current = el.id;
        }
      }
      setActiveSectionId(current);
    };

    const scheduleScrollUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateFromScroll);
    };

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                visibleRatios.set(
                  entry.target.id,
                  entry.isIntersecting ? entry.intersectionRatio : 0
                );
              }
              let bestId: string | null = null;
              let bestRatio = 0;
              for (const id of sectionIds) {
                const ratio = visibleRatios.get(id) ?? 0;
                if (ratio > bestRatio) {
                  bestRatio = ratio;
                  bestId = id;
                }
              }
              if (bestId) {
                setActiveSectionId(bestId);
              } else {
                scheduleScrollUpdate();
              }
            },
            {
              rootMargin: "-160px 0px -45% 0px",
              threshold: [0, 0.1, 0.25, 0.5, 0.75, 1],
            }
          )
        : null;

    if (observer) {
      for (const el of elements) observer.observe(el);
    }
    window.addEventListener("scroll", scheduleScrollUpdate, { passive: true });
    updateFromScroll();

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("scroll", scheduleScrollUpdate);
    };
  }, [caseData.id]);

  const jumpToSection = useCallback((id: string) => {
    setActiveSectionId(id);
    scrollElementIntoView(document.getElementById(id));
  }, []);

  return (
    <>
      <div className="no-print flex-1 flex flex-col">
        {/* Clean Contextual Sub-Bar (sticky on desktop only so mobile keeps maximum reading space) */}
        <div className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)] lg:sticky lg:top-15 z-30">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Link
                href={wsHref("/")}
                onClick={(e) => {
                  if (!confirmLeaveIfDirty()) e.preventDefault();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13.5px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] border border-[var(--border-soft)] min-h-[36px]"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>All alerts</span>
              </Link>

              <div className="inline-flex items-center border border-[var(--border-soft)] rounded-lg overflow-hidden bg-[var(--bg-page)]">
                <button
                  type="button"
                  disabled={!prevCase}
                  onClick={() => prevCase && navigateWithGuard(`/cases/${prevCase.id}`)}
                  className="p-2 hover:bg-white disabled:opacity-35 border-r border-[var(--border-soft)] min-h-[36px] min-w-[36px] flex items-center justify-center"
                  aria-label="Previous alert"
                  title={prevCase ? `Previous alert (${prevCase.id})` : "First alert"}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                  value={caseData.id}
                  onChange={(e) => navigateWithGuard(`/cases/${e.target.value}`)}
                  aria-label="Switch to another alert"
                  className="px-2.5 py-1.5 text-[13.5px] font-medium bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-forest-mid)] focus-visible:ring-inset max-w-[165px] sm:max-w-[250px] min-h-[36px]"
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
                  onClick={() => nextCase && navigateWithGuard(`/cases/${nextCase.id}`)}
                  className="p-2 hover:bg-white disabled:opacity-35 border-l border-[var(--border-soft)] min-h-[36px] min-w-[36px] flex items-center justify-center"
                  aria-label="Next alert"
                  title={nextCase ? `Next alert (${nextCase.id})` : "Last alert"}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setScientificMode((v) => !v)}
                aria-pressed={scientificMode}
                aria-label="Toggle scientific details"
                title="Expand scientific measurements, NDVI values, and data sources across this page"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium border transition-colors min-h-[36px] ${
                  scientificMode
                    ? "bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]"
                    : "bg-[var(--bg-page)] text-[var(--ink-secondary)] border-[var(--border-soft)] hover:border-[var(--border-strong)]"
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Scientific details</span>
              </button>

              <a
                href={wsHref(`/api/cases/${caseData.id}/export`)}
                download={
                  workspace === "demo"
                    ? `TwinCheck_DEMO_${caseData.id}_report.json`
                    : `TwinCheck_${caseData.id}_report.json`
                }
                aria-label="Export JSON case report"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium bg-[var(--bg-page)] text-[var(--ink-secondary)] border border-[var(--border-soft)] hover:border-[var(--border-strong)] min-h-[36px]"
                title="Download full case report as JSON"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Export</span>
              </a>

              <button
                type="button"
                onClick={() => window.print()}
                aria-label="Print or save PDF case report"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium bg-[var(--bg-page)] text-[var(--ink-secondary)] border border-[var(--border-soft)] hover:border-[var(--border-strong)] min-h-[36px]"
                title="Print or save PDF case report"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Print</span>
              </button>

              <a
                href="#decision-section"
                onClick={(e) => {
                  e.preventDefault();
                  jumpToSection("decision-section");
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[13.5px] font-semibold bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white transition-colors min-h-[36px]"
              >
                <span>Make a decision</span>
                <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Compact Review Stage Navigator (always accessible inside sticky sub-bar on desktop; non-blocking scrollable strip on mobile) */}
          <div className="border-t border-[var(--border-soft)] bg-[var(--bg-page)]/95">
            <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-1.5 flex items-center justify-between gap-3">
              {/* Alert ID & live review status kept visible while scrolling */}
              <div className="hidden xl:flex items-center gap-2 shrink-0">
                <span className="font-mono-tabular text-[12.5px] font-semibold text-[var(--ink-primary)]">
                  {caseData.id}
                </span>
                <ReviewStatusBadge status={workflow.status} compact />
              </div>

              <nav
                aria-label="Review sections"
                className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5"
              >
                {REVIEW_SECTIONS.map((sec) => {
                  const isActive = activeSectionId === sec.id;
                  return (
                    <a
                      key={sec.id}
                      href={`#${sec.id}`}
                      aria-current={isActive ? "location" : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        jumpToSection(sec.id);
                      }}
                      className={`tc-btn-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12.5px] whitespace-nowrap shrink-0 border ${
                        isActive
                          ? "bg-[var(--brand-forest)] text-white border-[var(--brand-forest)] font-semibold"
                          : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-soft)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] font-medium"
                      }`}
                    >
                      {sec.step && (
                        <span
                          className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10.5px] font-mono-tabular font-semibold ${
                            isActive
                              ? "bg-white/20 text-white"
                              : "bg-[var(--bg-subtle)] text-[var(--brand-forest)]"
                          }`}
                          aria-hidden="true"
                        >
                          {sec.step}
                        </span>
                      )}
                      <span className="hidden sm:inline">{sec.label}</span>
                      <span className="sm:hidden">{sec.shortLabel}</span>
                    </a>
                  );
                })}
              </nav>

              {/* Compact mobile/tablet status badge when XL left badge is hidden */}
              <div className="hidden sm:flex xl:hidden items-center gap-1.5 shrink-0">
                <span className="font-mono-tabular text-[12px] font-semibold text-[var(--ink-secondary)]">
                  {caseData.id}
                </span>
                <ReviewStatusBadge status={workflow.status} compact />
              </div>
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
        <div className="max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-3.5 sm:py-4 space-y-4">
          {/* 1. CASE BRIEF: What happened here? Where? How much forest? */}
          <section
            data-tour="case-brief"
            className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 sm:p-4.5 space-y-3"
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[var(--ink-muted)]">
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
                <h1 className="text-[20px] sm:text-[24px] font-semibold tracking-tight text-[var(--ink-primary)] leading-tight">
                  {narrative.headline}
                </h1>
                <div className="flex flex-wrap items-center gap-1.5">
                  <EvidenceSummaryBadge reading={activeStep.reading} />
                  <PriorityPill tier={activePriority.tier} />
                  <ReviewStatusBadge status={workflow.status} />
                </div>
              </div>

              <p className="text-[14.5px] text-[var(--ink-secondary)] leading-relaxed max-w-4xl">
                {narrative.summary}{" "}
                <span className="text-[12.5px] text-[var(--ink-muted)]">
                  (Suspected vegetation change only — authorisation unknown.)
                </span>
              </p>
            </div>

            {/* Clearly Separated Area Measurements (never double-counted) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3 py-2">
                <div className="text-[11.5px] text-[var(--ink-muted)]">
                  Marked outline area
                </div>
                <div className="text-[17px] font-semibold text-[var(--ink-primary)] leading-snug">
                  {currentOutlineHa.toFixed(2)} ha
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Original cluster: {caseData.area_ha.toFixed(2)} ha
                </div>
              </div>

              <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3 py-2">
                <div className="text-[11.5px] text-[var(--ink-muted)]">
                  Forested before alert
                </div>
                <div className="text-[17px] font-semibold text-[var(--ink-primary)] leading-snug">
                  {activeStep.forest_ha.toFixed(2)} ha
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Established canopy beforehand
                </div>
              </div>

              <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3 py-2">
                <div className="text-[11.5px] text-[var(--ink-muted)]">
                  Forest loss inside outline
                </div>
                <div
                  className={`text-[17px] font-semibold leading-snug ${
                    activeStep.lost_ha && activeStep.lost_ha > 0
                      ? "text-[var(--status-danger)]"
                      : "text-[var(--ink-primary)]"
                  }`}
                >
                  {activeStep.lost_ha !== null
                    ? `${activeStep.lost_ha.toFixed(2)} ha`
                    : "Not measured"}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Inside the red marked boundary
                </div>
              </div>

              <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3 py-2">
                <div className="text-[11.5px] text-[var(--ink-muted)]">
                  Nearby change (within 100 m)
                </div>
                <div
                  className={`text-[17px] font-semibold leading-snug ${
                    (activeStep.checks.nearby.lost_ha ?? 0) >= 0.2
                      ? "text-[var(--status-warning)]"
                      : "text-[var(--ink-primary)]"
                  }`}
                >
                  {activeStep.checks.nearby.lost_ha !== null
                    ? `${activeStep.checks.nearby.lost_ha.toFixed(2)} ha`
                    : "Not measured"}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Outside outline · kept separate
                </div>
              </div>
            </div>

            {/* Retrospective provider update (strictly hidden during historical replay) */}
            {!isReplaying && caseData.retrospective.withdrawn_frac >= 0.25 && (
              <div className="bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-xl px-3.5 py-2 text-[12.5px] text-[#7c3b07] flex items-start gap-2">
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
          </section>

          {/* SIGNATURE REOPENED-ALERT EXPERIENCE (strictly hidden when rewound before the reopening date) */}
          {showReopenBanner && workflow.reopen_event && (
            <ReopenedAlertBanner
              caseData={caseData}
              reopenEvent={workflow.reopen_event}
              scientificMode={scientificMode}
              onReviewNewEvidence={handleReviewNewEvidence}
            />
          )}

          {/* 2. SATELLITE IMAGERY CENTERPIECE + CHANGE OVER TIME */}
          <section id="visual-stage" data-tour="visual-stage" className="space-y-4 scroll-mt-40">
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
                  onClick={() => setStageMode("compare")}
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
                  {mapDraftDirty && (
                    <span className="ml-1 px-1.5 py-0.5 text-[10.5px] rounded-full bg-amber-400 text-[#12221b] font-bold">
                      Draft
                    </span>
                  )}
                </button>
              </div>
            </div>

            {stageMode === "compare" ? (
              <div key="compare-stage" className="tc-media-fade">
                <ImageComparator
                  caseData={caseData}
                  activeStep={activeStep}
                  availableObservations={availableObservations}
                  beforeDate={effectiveBeforeDate}
                  afterDate={effectiveAfterDate}
                  onChangeBefore={setBeforeDate}
                  onChangeAfter={handleChangeAfter}
                  onModeChange={setCompareSubMode}
                  showChangeOverlay={showChangeOverlay}
                  onToggleChangeOverlay={setShowChangeOverlay}
                  scientificMode={scientificMode}
                />
              </div>
            ) : (
              <div key="map-stage" className="tc-media-fade">
                <CaseMap
                  caseData={caseData}
                  activeStep={activeStep}
                  activeObs={activeObs}
                  availableObservations={availableObservations}
                  onSelectMapImageDate={handleChangeAfter}
                  selectedTwinId={selectedTwinId}
                  onSelectTwin={setSelectedTwinId}
                  annotations={datedAnnotations}
                  focusedAnnotationId={focusedAnnotationId}
                  showChangeOverlay={showChangeOverlay}
                  onToggleChangeOverlay={setShowChangeOverlay}
                  showTwins={showTwins}
                  onToggleTwins={setShowTwins}
                  drawTool={drawTool}
                  onDrawToolChange={setDrawTool}
                  draft={mapDraft}
                  onDraftChange={setMapDraft}
                  onSaveAnnotation={handleSaveAnnotation}
                  onSwitchToCompare={() => setStageMode("compare")}
                  flyTarget={flyTarget}
                />
              </div>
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
          <div id="nearby-forests-section" className="scroll-mt-40">
            <TwinExplorer
              caseData={caseData}
              activeStep={activeStep}
              selectedTwinId={selectedTwinId}
              onSelectTwin={setSelectedTwinId}
              onLocateTwin={handleLocateTwin}
              onShowTwinsOnMap={() => {
                setStageMode("map");
                setShowTwins(true);
                scrollElementIntoView(document.getElementById("visual-stage"));
              }}
              scientificMode={scientificMode}
            />
          </div>

          {/* 4. QUESTION-DRIVEN EVIDENCE REVIEW */}
          <div id="evidence-review-section" className="scroll-mt-40">
            <EvidencePanel
              caseData={caseData}
              activeStep={activeStep}
              scientificMode={scientificMode}
            />
          </div>

          {/* 5. SELF-EXPLANATORY DECISION AREA */}
          <DecisionSection
            workspace={workspace}
            caseData={caseData}
            activeStep={activeStep}
            annotations={datedAnnotations}
            nextPendingCase={nextCase ?? null}
            onDraftDirtyChange={setDecisionDraftDirty}
            onSubmit={handleSubmitDecision}
          />

          {/* 6. SAVED MAP NOTES & COMPLETE REVIEW HISTORY (explicitly separated from dated replay) */}
          {isReplaying && (events.length > 0 || annotations.length > datedAnnotations.length) && (
            <div className="bg-[var(--bg-sage)]/50 border border-[var(--border-soft)] rounded-xl px-4 py-2 text-[12.5px] text-[var(--ink-secondary)]">
              <strong>Complete Audit History:</strong> The section below shows the full saved review
              history and all saved map notes across every date, kept separate from the historical
              replay view above ({formatHumanDate(activeStep.as_of)}).
            </div>
          )}
          <HistoryPanel
            workspace={workspace}
            caseData={caseData}
            events={events}
            annotations={annotations}
            onFocusAnnotation={handleFocusAnnotation}
            onPrint={() => window.print()}
          />
        </div>
      </div>

      <PrintReport
        workspace={workspace}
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
