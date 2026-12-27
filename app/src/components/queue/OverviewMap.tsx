"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { AlertTriangle, ArrowRight, Maximize2, RotateCcw, Shield } from "lucide-react";
import type { CaseSummary, CaseWorkflowState } from "@/lib/types";
import {
  buildAlertHeadline,
  formatPlaceName,
  PLAIN_READING,
} from "@/lib/plain-language";

export type QueueCase = CaseSummary & { workflow: CaseWorkflowState };

interface OverviewMapProps {
  cases: QueueCase[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpenCase: (id: string) => void;
}

const MDD_BOUNDS: [[number, number], [number, number]] = [
  [-71.02, -13.36],
  [-69.03, -12.34],
];

function readingMarkerColor(reading: CaseSummary["reading"]): string {
  switch (reading) {
    case "loss_supported":
      return "#d92d20";
    case "possible_loss":
      return "#dc6803";
    case "not_enough_evidence":
      return "#0284c7";
    case "shared_change":
      return "#0d9488";
    case "no_loss_seen":
      return "#16a34a";
    case "not_forest_before":
      return "#94a3b8";
  }
}

export function OverviewMap({
  cases,
  selectedId,
  onSelect,
  onOpenCase,
}: OverviewMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [showParks, setShowParks] = useState(true);
  const [showRivers, setShowRivers] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    let cancelled = false;
    let map: maplibregl.Map | null = null;

    async function init() {
      setMapError(null);
      const res = await fetch("/data/context/mdd_basemap.json");
      if (!res.ok) throw new Error("Regional basemap metadata unavailable.");
      const basemapMeta = (await res.json()) as {
        image: string;
        coordinates: [[number, number], [number, number], [number, number], [number, number]];
      };
      if (cancelled || !containerRef.current) return;

      try {
        map = new maplibregl.Map({
        container: containerRef.current,
        style: {
          version: 8,
          sources: {
            "mdd-basemap": {
              type: "image",
              url: basemapMeta.image,
              coordinates: basemapMeta.coordinates,
            },
            parks: { type: "geojson", data: "/data/context/parks.geojson" },
            rivers: { type: "geojson", data: "/data/context/rivers.geojson" },
            roads: { type: "geojson", data: "/data/context/roads.geojson" },
            cases: {
              type: "geojson",
              data: { type: "FeatureCollection", features: [] },
            },
          },
          layers: [
            { id: "bg", type: "background", paint: { "background-color": "#0e1a15" } },
            {
              id: "basemap-raster",
              type: "raster",
              source: "mdd-basemap",
              paint: { "raster-opacity": 0.96 },
            },
            {
              id: "parks-fill",
              type: "fill",
              source: "parks",
              paint: { "fill-color": "#34d399", "fill-opacity": 0.14 },
            },
            {
              id: "parks-line",
              type: "line",
              source: "parks",
              paint: {
                "line-color": "#6ee7b7",
                "line-width": 1.4,
                "line-dasharray": [3, 2],
                "line-opacity": 0.78,
              },
            },
            {
              id: "rivers-line",
              type: "line",
              source: "rivers",
              paint: {
                "line-color": "#38bdf8",
                "line-width": 1.1,
                "line-opacity": 0.5,
              },
            },
            {
              id: "roads-line",
              type: "line",
              source: "roads",
              paint: {
                "line-color": "#e2e8f0",
                "line-width": 0.8,
                "line-opacity": 0.25,
              },
            },
            {
              id: "cases-halo",
              type: "circle",
              source: "cases",
              paint: {
                "circle-radius": ["case", ["==", ["get", "selected"], true], 16, 10],
                "circle-color": ["get", "color"],
                "circle-opacity": ["case", ["==", ["get", "selected"], true], 0.42, 0.18],
              },
            },
            {
              id: "cases-dot",
              type: "circle",
              source: "cases",
              paint: {
                "circle-radius": ["case", ["==", ["get", "selected"], true], 8.5, 6],
                "circle-color": ["get", "color"],
                "circle-stroke-width": ["case", ["==", ["get", "selected"], true], 3, 1.8],
                "circle-stroke-color": "#ffffff",
              },
            },
          ],
        },
        bounds: MDD_BOUNDS,
        fitBoundsOptions: { padding: 32 },
        maxZoom: 14,
        minZoom: 7,
        attributionControl: false,
      });

      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-left");

      map.on("load", () => {
        if (!cancelled) {
          mapRef.current = map;
          setMapReady(true);
        }
      });

      map.on("click", "cases-dot", (e) => {
        const cid = e.features?.[0]?.properties?.id;
        if (typeof cid === "string") onSelect(cid);
      });

      map.on("mouseenter", "cases-dot", () => {
        if (map) map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "cases-dot", () => {
        if (map) map.getCanvas().style.cursor = "";
      });
      } catch {
        if (!cancelled) {
          setMapError(
            "WebGL or interactive map rendering is unavailable in this browser session."
          );
        }
      }
    }

    init().catch(() => {
      if (!cancelled) {
        setMapError("Could not load the regional overview map.");
      }
    });

    return () => {
      cancelled = true;
      setMapReady(false);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      } else if (map) {
        map.remove();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryNonce]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("cases") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    src.setData({
      type: "FeatureCollection",
      features: cases.map((c) => ({
        type: "Feature",
        properties: {
          id: c.id,
          color: readingMarkerColor(c.reading),
          selected: c.id === selectedId,
        },
        geometry: { type: "Point", coordinates: [c.lon, c.lat] },
      })),
    });
  }, [cases, selectedId, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const pv = showParks ? "visible" : "none";
    const rv = showRivers ? "visible" : "none";
    if (map.getLayer("parks-fill")) map.setLayoutProperty("parks-fill", "visibility", pv);
    if (map.getLayer("parks-line")) map.setLayoutProperty("parks-line", "visibility", pv);
    if (map.getLayer("rivers-line")) map.setLayoutProperty("rivers-line", "visibility", rv);
  }, [showParks, showRivers, mapReady]);

  const selectedCase = cases.find((c) => c.id === selectedId) ?? null;

  return (
    <div className="relative w-full h-full min-h-[420px] bg-[#0e1a15] rounded-xl overflow-hidden border border-[var(--border-soft)] shadow-xs">
      <div
        ref={containerRef}
        className="w-full h-full"
        aria-label="Interactive regional map of forest alerts in Madre de Dios, Peru"
      />

      {mapError && (
        <div
          role="alert"
          className="absolute inset-0 z-30 bg-[#101c18] text-slate-100 p-6 flex flex-col items-center justify-center text-center space-y-3"
        >
          <AlertTriangle className="w-8 h-8 text-amber-300" aria-hidden="true" />
          <div className="space-y-1 max-w-sm">
            <h3 className="text-[16px] font-semibold text-white">
              Regional map unavailable
            </h3>
            <p className="text-[13px] text-slate-300 leading-relaxed">
              {mapError} You can still browse, filter, and open all {cases.length} forest alerts
              from the list.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1f6349] hover:bg-[#164433] text-white text-[13px] font-semibold"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry map</span>
          </button>
        </div>
      )}

      {/* Top-left simple map layer controls */}
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2 z-10">
        <button
          type="button"
          onClick={() => setShowParks((v) => !v)}
          className={`px-3 py-1.5 rounded-lg text-[12.5px] font-medium border transition-colors ${
            showParks
              ? "bg-[#153a2c]/95 text-emerald-100 border-emerald-400/50"
              : "bg-[#101c18]/90 text-slate-200 border-white/15 hover:text-white"
          }`}
        >
          Protected areas
        </button>
        <button
          type="button"
          onClick={() => setShowRivers((v) => !v)}
          className={`px-3 py-1.5 rounded-lg text-[12.5px] font-medium border transition-colors ${
            showRivers
              ? "bg-[#122f42]/95 text-sky-100 border-sky-400/50"
              : "bg-[#101c18]/90 text-slate-200 border-white/15 hover:text-white"
          }`}
        >
          Rivers
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.fitBounds(MDD_BOUNDS, { padding: 32, duration: 500 })}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium bg-[#101c18]/90 text-slate-100 border border-white/15 hover:bg-[#192b24]"
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Show whole region</span>
        </button>
      </div>

      {/* Bottom-right plain-English legend */}
      <div className="absolute bottom-3 right-3 bg-[#101c18]/92 border border-white/15 rounded-lg px-3 py-2.5 text-[11.5px] text-slate-100 space-y-1.5 z-10 hidden sm:block">
        <div className="font-semibold text-slate-300 text-[11px]">
          What the evidence suggests
        </div>
        {[
          { color: "#d92d20", label: "Likely forest loss" },
          { color: "#0284c7", label: "More evidence needed" },
          { color: "#0d9488", label: "Similar to nearby forest" },
          { color: "#16a34a", label: "No loss observed" },
          { color: "#94a3b8", label: "Not forest beforehand" },
        ].map((item) => (
          <div key={item.label} className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full border border-white/80 shrink-0"
              style={{ backgroundColor: item.color }}
            />
            <span>{item.label}</span>
          </div>
        ))}
      </div>

      {/* Selected Alert Contextual Preview Card (positioned cleanly above scale bar) */}
      {selectedCase && (
        <div className="absolute bottom-11 left-3 right-3 sm:right-auto sm:w-[310px] bg-white/97 text-[var(--ink-primary)] border border-[var(--border-soft)] rounded-xl p-3.5 shadow-xl z-10">
          <div className="flex items-start gap-3">
            <img
              src={selectedCase.thumb}
              alt={`Satellite preview of ${selectedCase.id}`}
              className="w-14 h-14 rounded-lg object-cover border border-[var(--border-soft)] shrink-0 bg-[#101c18]"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[11.5px] text-[var(--ink-muted)] font-medium">
                Alert {selectedCase.id}
              </div>
              <div className="text-[13.5px] font-semibold leading-snug text-[var(--ink-primary)] mt-0.5">
                {buildAlertHeadline(
                  selectedCase.reading,
                  selectedCase.protected,
                  null,
                  selectedCase.river_status
                )}
              </div>
              <div className="text-[12px] text-[var(--ink-secondary)] mt-1">
                {PLAIN_READING[selectedCase.reading].shortLabel}
                {selectedCase.lost_ha !== null && selectedCase.lost_ha > 0
                  ? ` · ${selectedCase.lost_ha.toFixed(2)} ha inside`
                  : ""}
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-[var(--border-soft)] flex items-center justify-between gap-2">
            {selectedCase.protected.length > 0 ? (
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--brand-forest)] truncate">
                <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{formatPlaceName(selectedCase.protected, null)}</span>
              </span>
            ) : (
              <span className="text-[11.5px] text-[var(--ink-muted)]">
                Outside mapped reserves
              </span>
            )}
            <button
              type="button"
              onClick={() => onOpenCase(selectedCase.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white text-[12.5px] font-semibold shrink-0 transition-colors"
            >
              <span>Review</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
