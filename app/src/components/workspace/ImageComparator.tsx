"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Cloud,
  Columns2,
  Eye,
  Focus,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { CaseDetail, GeoJSONGeometry, ObservationAsset, TimelineStep } from "@/lib/types";
import { describeVisibility, formatHumanDate } from "@/lib/plain-language";

type CompareMode = "swipe" | "side_by_side" | "single";

interface ImageComparatorProps {
  caseData: CaseDetail;
  activeStep: TimelineStep;
  availableObservations: ObservationAsset[];
  beforeDate: string;
  afterDate: string;
  onChangeBefore: (d: string) => void;
  onChangeAfter: (d: string) => void;
  onModeChange?: (mode: CompareMode) => void;
  showChangeOverlay: boolean;
  onToggleChangeOverlay: (v: boolean) => void;
  scientificMode?: boolean;
}

function outlineToSvgPaths(
  geom: GeoJSONGeometry | null,
  bbox: [number, number, number, number]
): string[] {
  if (!geom) return [];
  const [w, s, e, n] = bbox;
  const mercY = (lat: number) =>
    Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const myS = mercY(s);
  const myN = mercY(n);

  const toXY = ([lon, lat]: [number, number]): [number, number] => {
    const x = ((lon - w) / Math.max(1e-9, e - w)) * 100;
    const y = ((myN - mercY(lat)) / Math.max(1e-9, myN - myS)) * 100;
    return [x, y];
  };

  const ringToPath = (ring: [number, number][]) =>
    ring
      .map((pt, i) => {
        const [x, y] = toXY(pt);
        return `${i === 0 ? "M" : "L"}${x.toFixed(3)},${y.toFixed(3)}`;
      })
      .join(" ") + " Z";

  const paths: string[] = [];
  if (geom.type === "Polygon") {
    for (const r of geom.coordinates as [number, number][][]) paths.push(ringToPath(r));
  } else if (geom.type === "MultiPolygon") {
    for (const p of geom.coordinates as [number, number][][][]) {
      for (const r of p) paths.push(ringToPath(r));
    }
  }
  return paths;
}

export function ImageComparator({
  caseData,
  activeStep,
  availableObservations,
  beforeDate,
  afterDate,
  onChangeBefore,
  onChangeAfter,
  onModeChange,
  showChangeOverlay,
  onToggleChangeOverlay,
  scientificMode = false,
}: ImageComparatorProps) {
  const [mode, setMode] = useState<CompareMode>("swipe");
  const [splitPct, setSplitPct] = useState(50);
  const [zoom, setZoom] = useState(1.85);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showOutline, setShowOutline] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [retrySeed, setRetrySeed] = useState(0);

  const draggingPanRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const draggingSplitRef = useRef(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const beforeObs =
    availableObservations.find((o) => o.date === beforeDate) ?? availableObservations[0];
  const afterObs =
    availableObservations.find((o) => o.date === afterDate) ??
    availableObservations[availableObservations.length - 1];
  const hasPostAlertObs = useMemo(
    () => availableObservations.some((o) => o.date >= caseData.first_date),
    [availableObservations, caseData.first_date]
  );
  const afterIsPreAlert = Boolean(afterObs && afterObs.date < caseData.first_date);
  const afterRoleLabel = afterIsPreAlert ? "Latest pre-alert" : "After";
  const overlayKey = afterObs?.overlay ? `${afterObs.overlay}#${retrySeed}` : null;
  const overlayFailed = Boolean(overlayKey && failedImages[overlayKey]);
  const overlayActiveAndLoaded = Boolean(showChangeOverlay && afterObs?.overlay && !overlayFailed);

  const handleSetMode = (next: CompareMode) => {
    setMode(next);
    onModeChange?.(next);
  };

  // Escape exits expanded fullscreen comparison view
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  // Preload the next likely usable observation image in the background for snappy date stepping
  useEffect(() => {
    if (!afterObs) return;
    const idx = availableObservations.findIndex((o) => o.date === afterObs.date);
    const nextObs = idx >= 0 ? availableObservations[idx + 1] : undefined;
    const prevObs = idx > 0 ? availableObservations[idx - 1] : undefined;
    [nextObs, prevObs].forEach((candidate) => {
      if (candidate?.image) {
        const img = new window.Image();
        img.src = candidate.image;
      }
    });
  }, [afterObs, availableObservations]);

  const activeOutline = useMemo(() => {
    return (
      caseData.outlines[activeStep.outline_date]?.geometry ??
      Object.values(caseData.outlines)[0]?.geometry ??
      null
    );
  }, [caseData.outlines, activeStep.outline_date]);

  const outlinePaths = useMemo(
    () => outlineToSvgPaths(activeOutline, caseData.bounds.chip_bbox),
    [activeOutline, caseData.bounds.chip_bbox]
  );

  const zoomToOutline = useCallback(() => {
    setZoom(2.5);
    setPan({ x: 0, y: 0 });
  }, []);

  const resetView = useCallback(() => {
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
  }, []);

  const handlePointerDownStage = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-role="swipe-handle"]')) return;
    draggingPanRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMoveStage = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingSplitRef.current && stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      setSplitPct(Math.max(5, Math.min(95, pct)));
      return;
    }
    if (!draggingPanRef.current) return;
    const dx = e.clientX - draggingPanRef.current.startX;
    const dy = e.clientY - draggingPanRef.current.startY;
    setPan({ x: draggingPanRef.current.origX + dx, y: draggingPanRef.current.origY + dy });
  };

  const handlePointerUpStage = () => {
    draggingPanRef.current = null;
    draggingSplitRef.current = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((z) => Math.max(1, Math.min(5, Number((z * factor).toFixed(2)))));
  };

  const transformStyle: React.CSSProperties = {
    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
    transformOrigin: "center center",
  };

  const renderCanvasLayer = (obs: ObservationAsset | undefined, withOverlay: boolean) => {
    if (!obs) {
      return (
        <div className="relative w-full h-full flex flex-col items-center justify-center bg-[#0c1411] text-slate-200 p-6 text-center space-y-2">
          <AlertTriangle className="w-7 h-7 text-amber-300" aria-hidden="true" />
          <p className="text-[14px] font-medium">No satellite image available for this date.</p>
          <p className="text-[12.5px] text-slate-400 max-w-sm">
            Missing imagery is never interpreted as unchanged forest. Select another available date
            above or inspect the evidence checks below.
          </p>
        </div>
      );
    }
    const imgKey = `${obs.image}#${retrySeed}`;
    const isBroken = Boolean(failedImages[imgKey]);

    if (isBroken) {
      return (
        <div
          role="alert"
          className="relative w-full h-full flex flex-col items-center justify-center bg-[#0c1411] text-slate-200 p-6 text-center space-y-3"
        >
          <AlertTriangle className="w-7 h-7 text-amber-300" aria-hidden="true" />
          <div className="space-y-1 max-w-sm">
            <p className="text-[14px] font-semibold text-white">
              Satellite image could not be loaded ({formatHumanDate(obs.date, "short")})
            </p>
            <p className="text-[12.5px] text-slate-300">
              Missing imagery is never treated as unchanged forest. Try reloading the image or
              switching to another available date.
            </p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRetrySeed((s) => s + 1);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1f6349] hover:bg-[#164433] text-white text-[12.5px] font-semibold"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry image</span>
          </button>
        </div>
      );
    }

    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-[#0c1411]">
        <div
          className="relative aspect-square h-full max-h-full max-w-full"
          style={transformStyle}
        >
          <img
            key={imgKey}
            ref={(el) => {
              if (el && el.complete && el.naturalWidth === 0 && !failedImages[imgKey]) {
                setFailedImages((prev) => ({ ...prev, [imgKey]: true }));
              }
            }}
            src={obs.image}
            alt={`Satellite image of ${caseData.id} on ${formatHumanDate(obs.date)} (${describeVisibility(obs.clear).shortLabel})`}
            onError={() => setFailedImages((prev) => ({ ...prev, [imgKey]: true }))}
            className="w-full h-full object-contain pointer-events-none select-none"
            draggable={false}
          />
          {withOverlay && showChangeOverlay && obs.overlay && !failedImages[`${obs.overlay}#${retrySeed}`] && (
            <img
              key={`${obs.overlay}#${retrySeed}`}
              ref={(el) => {
                const k = `${obs.overlay}#${retrySeed}`;
                if (el && el.complete && el.naturalWidth === 0 && !failedImages[k]) {
                  setFailedImages((prev) => ({ ...prev, [k]: true }));
                }
              }}
              src={obs.overlay}
              alt="Highlighted vegetation change"
              onError={() =>
                setFailedImages((prev) => ({ ...prev, [`${obs.overlay!}#${retrySeed}`]: true }))
              }
              className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none opacity-80"
              draggable={false}
            />
          )}
          {showOutline && outlinePaths.length > 0 && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              {outlinePaths.map((d, idx) => (
                <g key={idx}>
                  <path
                    d={d}
                    fill="none"
                    stroke="#000000"
                    strokeWidth={1.1 / Math.max(1, zoom * 0.65)}
                    strokeOpacity={0.75}
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="#ff3b5c"
                    strokeWidth={0.62 / Math.max(1, zoom * 0.65)}
                  />
                </g>
              ))}
            </svg>
          )}
        </div>
      </div>
    );
  };

  const beforeVis = beforeObs ? describeVisibility(beforeObs.clear) : null;
  const afterVis = afterObs ? describeVisibility(afterObs.clear) : null;
  const hasVisibleCloud =
    (beforeObs && beforeObs.cloud >= 0.2) || (afterObs && afterObs.cloud >= 0.2);

  const wrapperClass = expanded
    ? "fixed inset-0 z-50 bg-[#0d1613] flex flex-col"
    : "flex flex-col w-full rounded-xl overflow-hidden border border-[var(--border-soft)] bg-[#0d1613]";

  return (
    <div className={wrapperClass}>
      {/* Calm, Single-Row Friendly Controls Bar (fits cleanly on 1366x768) */}
      <div className="px-3 py-2 bg-[#12221b] text-slate-100 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
        {/* Mode Switch */}
        <div className="flex items-center gap-0.5 bg-[#0b1511] p-0.5 rounded-lg border border-white/10">
          {[
            { id: "swipe", label: "Slider", icon: MoveHorizontal },
            { id: "side_by_side", label: "Side by side", icon: Columns2 },
            { id: "single", label: "Single", icon: ImageIcon },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={mode === m.id}
                onClick={() => handleSetMode(m.id as CompareMode)}
                className={`tc-btn-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] font-medium min-h-[36px] sm:min-h-[32px] focus-visible:outline-emerald-300 ${
                  mode === m.id
                    ? "bg-[#1f6349] text-white"
                    : "text-slate-300 hover:text-white hover:bg-white/5"
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Human-Readable Date Selectors */}
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {mode !== "single" && (
            <label className="inline-flex items-center gap-1.5 w-full sm:w-auto min-w-0">
              <span className="text-[12px] font-semibold text-emerald-300 shrink-0">Before</span>
              <select
                value={beforeObs?.date ?? ""}
                onChange={(e) => onChangeBefore(e.target.value)}
                aria-label="Before comparison date"
                className="flex-1 sm:flex-none bg-[#0b1511] border border-white/20 rounded-lg px-2 py-1.5 text-[12px] text-white min-w-0 w-full sm:w-auto sm:max-w-[175px] xl:max-w-[215px] min-h-[36px] sm:min-h-[32px] focus-visible:outline-emerald-300"
              >
                {availableObservations.map((o) => (
                  <option key={o.date} value={o.date}>
                    {formatHumanDate(o.date, "short")} · {describeVisibility(o.clear).shortLabel}
                    {o.phase === "pre_alert" ? " (before)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="inline-flex items-center gap-1.5 w-full sm:w-auto min-w-0">
            <span className="text-[12px] font-semibold text-rose-300 shrink-0">
              {mode === "single" ? "Date" : afterRoleLabel}
            </span>
            <select
              value={afterObs?.date ?? ""}
              onChange={(e) => onChangeAfter(e.target.value)}
              aria-label={mode === "single" ? "Selected satellite date" : `${afterRoleLabel} comparison date`}
              className="flex-1 sm:flex-none bg-[#0b1511] border border-white/20 rounded-lg px-2 py-1.5 text-[12px] text-white min-w-0 w-full sm:w-auto sm:max-w-[175px] xl:max-w-[215px] min-h-[36px] sm:min-h-[32px] focus-visible:outline-emerald-300"
            >
              {availableObservations.map((o) => (
                <option key={o.date} value={o.date}>
                  {formatHumanDate(o.date, "short")} · {describeVisibility(o.clear).shortLabel}
                  {o.phase === "pre_alert" ? " (before)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Visual Overlays & Zoom */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={showOutline}
            onClick={() => setShowOutline((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-[12px] font-medium border transition-colors min-h-[32px] ${
              showOutline
                ? "border-rose-400/60 bg-rose-950/60 text-rose-100"
                : "border-white/15 text-slate-300 hover:text-white"
            }`}
          >
            Alert outline
          </button>

          <button
            type="button"
            aria-pressed={overlayActiveAndLoaded}
            onClick={() => {
              if (overlayFailed) {
                setRetrySeed((s) => s + 1);
                onToggleChangeOverlay(true);
              } else {
                onToggleChangeOverlay(!showChangeOverlay);
              }
            }}
            disabled={!afterObs?.overlay}
            title={
              afterObs?.overlay
                ? "Highlight pixels where satellite data detected vegetation loss"
                : "Change highlighting is only available on post-alert dates"
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium border transition-colors disabled:opacity-40 min-h-[32px] ${
              overlayActiveAndLoaded
                ? "border-amber-400/70 bg-amber-950/60 text-amber-100"
                : overlayFailed && showChangeOverlay
                ? "border-rose-400/70 bg-rose-950/60 text-rose-100"
                : "border-white/15 text-slate-300 hover:text-white"
            }`}
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{overlayFailed && showChangeOverlay ? "Highlight unavailable" : "Highlight change"}</span>
          </button>

          <div className="inline-flex items-center border border-white/15 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(5, Number((z + 0.5).toFixed(2))))}
              className="tc-btn-press p-1.5 hover:bg-white/10 min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center focus-visible:outline-emerald-300"
              aria-label="Zoom in"
              title="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
              className="tc-btn-press p-1.5 hover:bg-white/10 border-l border-white/15 min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center focus-visible:outline-emerald-300"
              aria-label="Zoom out"
              title="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={zoomToOutline}
              className="tc-btn-press px-2 py-1.5 hover:bg-white/10 border-l border-white/15 text-[12px] inline-flex items-center gap-1 min-h-[36px] sm:min-h-[32px] focus-visible:outline-emerald-300"
              aria-label="Focus on alert outline"
              title="Center and zoom into the outlined area"
            >
              <Focus className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Focus</span>
            </button>
            <button
              type="button"
              onClick={resetView}
              className="p-1.5 hover:bg-white/10 border-l border-white/15 min-h-[32px] min-w-[32px] flex items-center justify-center"
              aria-label="Reset zoom and position"
              title="Reset view"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1.5 rounded-lg border border-white/15 hover:bg-white/10 min-h-[32px] min-w-[32px] flex items-center justify-center"
            aria-label={expanded ? "Exit expanded view" : "Expand satellite comparison"}
            title={expanded ? "Exit expanded view (Esc)" : "Expand view"}
          >
            {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Responsive Non-Overlapping Caption Strip Outside the Image */}
      <div className="px-3 py-2 bg-[#0d1914] border-b border-white/10 text-[12px] text-white space-y-1.5">
        {!hasPostAlertObs && (
          <div className="text-[12px] text-amber-200 bg-amber-950/50 border border-amber-500/35 rounded-md px-2.5 py-1">
            No post-alert satellite image was available yet on {formatHumanDate(activeStep.as_of)} — showing pre-alert baseline imagery only.
          </div>
        )}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
          {mode !== "single" && beforeObs && beforeVis && (
            <div className="inline-flex flex-wrap items-center gap-1.5 bg-[#101c18] border border-emerald-400/40 rounded-md px-2.5 py-1">
              <span className="text-emerald-300 font-semibold">Before</span>
              <span aria-hidden="true">·</span>
              <span>{formatHumanDate(beforeObs.date)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-200">{beforeVis.shortLabel}</span>
              {scientificMode && beforeObs.alert_ndvi !== null && (
                <span className="font-mono-tabular text-slate-300">
                  (NDVI {beforeObs.alert_ndvi.toFixed(2)})
                </span>
              )}
            </div>
          )}
          {afterObs && afterVis && (
            <div
              className={`inline-flex flex-wrap items-center gap-1.5 bg-[#101c18] border rounded-md px-2.5 py-1 ${
                afterIsPreAlert ? "border-amber-400/45" : "border-rose-400/45"
              }`}
            >
              <span
                className={`font-semibold ${
                  afterIsPreAlert ? "text-amber-300" : "text-rose-300"
                }`}
              >
                {mode === "single" ? "Selected view" : afterRoleLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatHumanDate(afterObs.date)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-200">{afterVis.shortLabel}</span>
              {afterObs.cloud >= 0.25 && (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Cloud className="w-3 h-3" aria-hidden="true" /> Clouds
                </span>
              )}
              {scientificMode && afterObs.alert_ndvi !== null && (
                <span className="font-mono-tabular text-slate-300">
                  (NDVI {afterObs.alert_ndvi.toFixed(2)})
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Interactive Satellite Stage */}
      <div
        ref={stageRef}
        className={`relative overflow-hidden cursor-grab active:cursor-grabbing ${
          expanded ? "flex-1" : "h-[340px] sm:h-[430px] lg:h-[470px]"
        }`}
        onPointerDown={handlePointerDownStage}
        onPointerMove={handlePointerMoveStage}
        onPointerUp={handlePointerUpStage}
        onPointerCancel={handlePointerUpStage}
        onWheel={handleWheel}
      >
        {mode === "swipe" && (
          <>
            <div className="absolute inset-0">{renderCanvasLayer(afterObs, true)}</div>
            <div
              className="absolute inset-0"
              style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
            >
              {renderCanvasLayer(beforeObs, false)}
            </div>

            {/* Accessible Swipe Divider */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="Before and after comparison divider"
              aria-valuemin={5}
              aria-valuemax={95}
              aria-valuenow={Math.round(splitPct)}
              aria-valuetext={`${Math.round(splitPct)}% before image shown`}
              data-role="swipe-handle"
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  setSplitPct((p) => Math.max(5, p - 4));
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  setSplitPct((p) => Math.min(95, p + 4));
                } else if (e.key === "PageDown") {
                  e.preventDefault();
                  setSplitPct((p) => Math.max(5, p - 15));
                } else if (e.key === "PageUp") {
                  e.preventDefault();
                  setSplitPct((p) => Math.min(95, p + 15));
                } else if (e.key === "Home") {
                  e.preventDefault();
                  setSplitPct(5);
                } else if (e.key === "End") {
                  e.preventDefault();
                  setSplitPct(95);
                }
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                draggingSplitRef.current = true;
                stageRef.current?.setPointerCapture(e.pointerId);
              }}
              style={{ left: `${splitPct}%` }}
              className="absolute top-0 bottom-0 w-1 -ml-0.5 bg-white shadow-[0_0_16px_rgba(0,0,0,0.85)] cursor-ew-resize z-20 flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-emerald-400"
            >
              <div className="w-9 h-9 rounded-full bg-white text-[#12221b] shadow-xl border-2 border-[#1f6349] flex items-center justify-center">
                <MoveHorizontal className="w-4 h-4" aria-hidden="true" />
              </div>
            </div>
          </>
        )}

        {mode === "side_by_side" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 h-full divide-y sm:divide-y-0 sm:divide-x divide-white/20">
            <div className="relative h-full">
              {renderCanvasLayer(beforeObs, false)}
            </div>
            <div className="relative h-full">
              {renderCanvasLayer(afterObs, true)}
            </div>
          </div>
        )}

        {mode === "single" && (
          <div className="relative w-full h-full">
            {renderCanvasLayer(afterObs, true)}
          </div>
        )}

        {/* Explicit Failure Banner when Highlight Change PNG fails to load (never silently look like zero change) */}
        {showChangeOverlay && afterObs?.overlay && overlayFailed && (
          <div
            role="alert"
            className="absolute bottom-3 left-3 right-3 sm:left-auto sm:max-w-md bg-rose-950/95 border border-rose-400/70 rounded-lg px-3.5 py-2.5 text-[12.5px] text-rose-50 z-30 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong>Change-highlight layer failed to load</strong> for{" "}
                {formatHumanDate(afterObs.date, "short")}. Missing highlight imagery does not mean
                zero forest change.
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRetrySeed((s) => s + 1);
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-semibold text-[12px]"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Plain-English Change Legend when Highlight Change is turned ON and loaded */}
        {overlayActiveAndLoaded && (
          <div className="absolute bottom-3 right-3 bg-[#101c18]/94 border border-white/15 rounded-lg px-3 py-2.5 text-[12px] text-slate-100 space-y-1.5 z-10 pointer-events-none">
            <div className="font-semibold text-slate-300 text-[11px]">
              Highlighted change legend
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-[#e11d48]" />
              <span>Repeated loss inside outline</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-[#f59e0b]" />
              <span>First-time drop inside outline</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-[#f97316]" />
              <span>Change detected nearby (within 100 m)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-[#94a3b8]/75" />
              <span>Hidden by cloud or shadow</span>
            </div>
          </div>
        )}
      </div>

      {/* Contextual Plain-English Visual Guidance Strip */}
      <div className="px-4 py-2.5 bg-[#12221b] border-t border-white/10 text-[13px] text-[#cfe0d7] flex flex-wrap items-center justify-between gap-2">
        <span>
          {mode === "swipe"
            ? "Drag the slider left or right (or press ← / → arrow keys) to compare before and after. "
            : "Drag to pan and scroll to zoom. "}
          {showOutline
            ? "The red outline marks where a possible change was detected."
            : "Turn on Alert outline to see the flagged boundary."}
          {hasVisibleCloud ? " White patches may be clouds hiding the ground." : ""}
        </span>
        {afterObs?.mode === "false_color_swir_nir_red" && (
          <span className="text-[12px] text-amber-200">
            Showing vegetation-enhanced satellite view for this date (green = forest, tan = bare soil).
          </span>
        )}
      </div>
    </div>
  );
}
