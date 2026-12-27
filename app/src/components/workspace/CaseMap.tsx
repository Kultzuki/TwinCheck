"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import {
  AlertTriangle,
  Columns2,
  Crosshair,
  Eye,
  Keyboard,
  Layers,
  MapPin,
  Pentagon,
  Redo2,
  RotateCcw,
  Square,
  Trees,
  Undo2,
  X,
} from "lucide-react";
import type {
  AnnotationCategory,
  CaseDetail,
  GeoJSONGeometry,
  ObservationAsset,
  ReviewAnnotation,
  TimelineStep,
} from "@/lib/types";
import { ANNOTATION_CATEGORIES } from "@/lib/review-schema";
import { describeVisibility, formatHumanDate } from "@/lib/plain-language";
import { AccessibleModal } from "@/components/ui/AccessibleModal";

export type DrawTool = "none" | "polygon" | "rectangle" | "point";

export interface MapNoteDraft {
  draftPoints: Array<[number, number]>;
  redoStack: Array<[number, number]>;
  completedGeometry: GeoJSONGeometry | null;
  category: AnnotationCategory;
  label: string;
  note: string;
  imageDate: string | null;
}

export const EMPTY_MAP_DRAFT: MapNoteDraft = {
  draftPoints: [],
  redoStack: [],
  completedGeometry: null,
  category: "suspected_clearing",
  label: "",
  note: "",
  imageDate: null,
};

interface CaseMapProps {
  caseData: CaseDetail;
  activeStep: TimelineStep;
  activeObs: ObservationAsset;
  availableObservations: ObservationAsset[];
  onSelectMapImageDate: (date: string) => void;
  selectedTwinId: string | null;
  onSelectTwin: (id: string | null) => void;
  annotations: ReviewAnnotation[];
  focusedAnnotationId: string | null;
  showChangeOverlay: boolean;
  onToggleChangeOverlay: (val: boolean) => void;
  showTwins: boolean;
  onToggleTwins: (val: boolean) => void;
  drawTool: DrawTool;
  onDrawToolChange: (tool: DrawTool) => void;
  draft: MapNoteDraft;
  onDraftChange: React.Dispatch<React.SetStateAction<MapNoteDraft>>;
  onSaveAnnotation: (payload: {
    geometry: GeoJSONGeometry;
    category: AnnotationCategory;
    label: string;
    note: string;
    image_date: string;
  }) => Promise<void>;
  onSwitchToCompare?: () => void;
  flyTarget: { lon: number; lat: number; zoom?: number; nonce: number } | null;
}

function twinChangeUpTo(
  series: Record<string, number | null>,
  baselineNdvi: number,
  asOfDate: string
): number | null {
  const dates = Object.keys(series)
    .filter((d) => d <= asOfDate && series[d] !== null && series[d] !== undefined)
    .sort();
  if (dates.length === 0) return null;
  const val = series[dates[dates.length - 1]!];
  if (val === null || val === undefined) return null;
  return val - baselineNdvi;
}

function outlineBbox(geom: GeoJSONGeometry | null): [[number, number], [number, number]] | null {
  if (!geom) return null;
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
  return [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ];
}

function fallbackInteriorPoint(geom: GeoJSONGeometry | null, fallbackLon: number, fallbackLat: number): [number, number] {
  if (!geom) return [Number(fallbackLon.toFixed(6)), Number(fallbackLat.toFixed(6))];
  const ring =
    geom.type === "Polygon"
      ? (geom.coordinates as [number, number][][])[0]
      : geom.type === "MultiPolygon"
      ? (geom.coordinates as [number, number][][][])[0]?.[0]
      : null;
  if (ring && ring.length >= 3) {
    const pts = ring.slice(0, -1);
    const lon = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const lat = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    return [Number(lon.toFixed(6)), Number(lat.toFixed(6))];
  }
  return [Number(fallbackLon.toFixed(6)), Number(fallbackLat.toFixed(6))];
}

export function CaseMap({
  caseData,
  activeStep,
  activeObs,
  availableObservations,
  onSelectMapImageDate,
  selectedTwinId,
  onSelectTwin,
  annotations,
  focusedAnnotationId,
  showChangeOverlay,
  onToggleChangeOverlay,
  showTwins,
  onToggleTwins,
  drawTool,
  onDrawToolChange,
  draft,
  onDraftChange,
  onSaveAnnotation,
  onSwitchToCompare,
  flyTarget,
}: CaseMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapRetryNonce, setMapRetryNonce] = useState(0);

  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [showDrawMenu, setShowDrawMenu] = useState(false);
  const [showOutline, setShowOutline] = useState(true);
  const [showNearbyBand, setShowNearbyBand] = useState(
    (caseData.final.checks.nearby.lost_ha ?? 0) >= 0.2
  );
  const [showSpiderLines, setShowSpiderLines] = useState(true);
  const [showParks, setShowParks] = useState(caseData.protected.length > 0);
  const [showRivers, setShowRivers] = useState((caseData.water_m ?? 999) < 150);
  const [showRoads, setShowRoads] = useState(false);
  const [showFires, setShowFires] = useState(caseData.final.checks.fire.count > 0);
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [overlayOpacity, setOverlayOpacity] = useState(0.8);

  const [savingAnn, setSavingAnn] = useState(false);
  const [annError, setAnnError] = useState<string | null>(null);

  const { draftPoints, redoStack, completedGeometry, category: annCategory, label: annLabel, note: annNote, imageDate: draftImageDate } = draft;
  const setDraftPoints = useCallback(
    (next: Array<[number, number]> | ((prev: Array<[number, number]>) => Array<[number, number]>)) => {
      onDraftChange((prev) => ({
        ...prev,
        draftPoints: typeof next === "function" ? next(prev.draftPoints) : next,
        imageDate: prev.imageDate ?? activeObs.date,
      }));
    },
    [onDraftChange, activeObs.date]
  );
  const setRedoStack = useCallback(
    (next: Array<[number, number]> | ((prev: Array<[number, number]>) => Array<[number, number]>)) => {
      onDraftChange((prev) => ({
        ...prev,
        redoStack: typeof next === "function" ? next(prev.redoStack) : next,
      }));
    },
    [onDraftChange]
  );
  const setCompletedGeometry = useCallback(
    (geom: GeoJSONGeometry | null) => {
      onDraftChange((prev) => ({
        ...prev,
        completedGeometry: geom,
        imageDate: geom ? (prev.imageDate ?? activeObs.date) : prev.imageDate,
      }));
    },
    [onDraftChange, activeObs.date]
  );

  const drawToolRef = useRef<DrawTool>(drawTool);
  drawToolRef.current = drawTool;
  const draftPointsRef = useRef(draftPoints);
  draftPointsRef.current = draftPoints;

  const activeOutlineEntry = useMemo(() => {
    const o = caseData.outlines[activeStep.outline_date];
    if (o) return o;
    const keys = Object.keys(caseData.outlines).sort();
    return keys.length ? caseData.outlines[keys[0]!] ?? null : null;
  }, [caseData.outlines, activeStep.outline_date]);

  const activeOutline = activeOutlineEntry?.geometry ?? null;
  const activeNearbyBand = activeOutlineEntry?.nearby_band_geometry ?? caseData.nearby_band_geometry;

  const firesUpToDate = useMemo(
    () => caseData.fire_points.filter((f) => f.date <= activeStep.as_of),
    [caseData.fire_points, activeStep.as_of]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    let map: maplibregl.Map | null = null;

    async function init() {
      setMapError(null);
      const res = await fetch("/data/context/mdd_basemap.json");
      if (!res.ok) throw new Error("Regional basemap metadata could not be loaded.");
      const basemapMeta = (await res.json()) as {
        image: string;
        coordinates: [[number, number], [number, number], [number, number], [number, number]];
      };
      if (cancelled || !containerRef.current) return;

      const chipBbox = caseData.bounds.chip_bbox;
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
            "wide-s2": {
              type: "image",
              url: caseData.bounds.wide_pre_image,
              coordinates: caseData.bounds.wide_coordinates,
            },
            "chip-s2": {
              type: "image",
              url: activeObs.image,
              coordinates: caseData.bounds.chip_coordinates,
            },
            "change-overlay": {
              type: "image",
              url: activeObs.overlay ?? activeObs.image,
              coordinates: caseData.bounds.chip_coordinates,
            },
            parks: { type: "geojson", data: "/data/context/parks.geojson" },
            rivers: { type: "geojson", data: "/data/context/rivers.geojson" },
            roads: { type: "geojson", data: "/data/context/roads.geojson" },
            "nearby-band": {
              type: "geojson",
              data: caseData.nearby_band_geometry
                ? { type: "Feature", properties: {}, geometry: caseData.nearby_band_geometry as GeoJSON.Geometry }
                : { type: "FeatureCollection", features: [] },
            },
            outline: {
              type: "geojson",
              data: activeOutline
                ? { type: "Feature", properties: {}, geometry: activeOutline as GeoJSON.Geometry }
                : { type: "FeatureCollection", features: [] },
            },
            twins: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
            "twin-lines": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
            fires: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
            annotations: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
            "draft-shape": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          },
          layers: [
            { id: "bg", type: "background", paint: { "background-color": "#0e1a15" } },
            { id: "basemap-raster", type: "raster", source: "mdd-basemap", paint: { "raster-opacity": 0.9 } },
            {
              id: "wide-raster",
              type: "raster",
              source: "wide-s2",
              paint: { "raster-opacity": 0.52, "raster-saturation": -0.4 },
            },
            {
              id: "chip-raster",
              type: "raster",
              source: "chip-s2",
              paint: { "raster-opacity": 1.0, "raster-resampling": "nearest" },
            },
            {
              id: "change-raster",
              type: "raster",
              source: "change-overlay",
              layout: { visibility: "none" },
              paint: { "raster-opacity": 0.8, "raster-resampling": "nearest" },
            },
            {
              id: "parks-fill",
              type: "fill",
              source: "parks",
              layout: { visibility: "none" },
              paint: { "fill-color": "#10b981", "fill-opacity": 0.08 },
            },
            {
              id: "parks-line",
              type: "line",
              source: "parks",
              layout: { visibility: "none" },
              paint: { "line-color": "#6ee7b7", "line-width": 1.6, "line-dasharray": [4, 2] },
            },
            {
              id: "rivers-line",
              type: "line",
              source: "rivers",
              layout: { visibility: "none" },
              paint: { "line-color": "#38bdf8", "line-width": 1.4, "line-opacity": 0.75 },
            },
            {
              id: "roads-line",
              type: "line",
              source: "roads",
              layout: { visibility: "none" },
              paint: { "line-color": "#f8fafc", "line-width": 1.2, "line-opacity": 0.55 },
            },
            {
              id: "nearby-band-line",
              type: "line",
              source: "nearby-band",
              layout: { visibility: "none" },
              paint: { "line-color": "#fb923c", "line-width": 1.6, "line-dasharray": [3, 2] },
            },
            {
              id: "twin-lines-layer",
              type: "line",
              source: "twin-lines",
              layout: { visibility: "none" },
              paint: {
                "line-color": ["get", "color"],
                "line-width": ["case", ["==", ["get", "selected"], true], 2.5, 1.4],
                "line-dasharray": [3, 2],
                "line-opacity": 0.85,
              },
            },
            {
              id: "twins-fill",
              type: "fill",
              source: "twins",
              layout: { visibility: "none" },
              paint: {
                "fill-color": ["get", "color"],
                "fill-opacity": ["case", ["==", ["get", "selected"], true], 0.48, 0.22],
              },
            },
            {
              id: "twins-line",
              type: "line",
              source: "twins",
              layout: { visibility: "none" },
              paint: {
                "line-color": ["get", "color"],
                "line-width": ["case", ["==", ["get", "selected"], true], 3, 2],
              },
            },
            {
              id: "outline-casing",
              type: "line",
              source: "outline",
              paint: { "line-color": "#000000", "line-width": 4.2, "line-opacity": 0.65 },
            },
            {
              id: "outline-line",
              type: "line",
              source: "outline",
              paint: { "line-color": "#ff3b5c", "line-width": 2.4 },
            },
            {
              id: "fires-dot",
              type: "circle",
              source: "fires",
              layout: { visibility: "none" },
              paint: {
                "circle-radius": 6,
                "circle-color": "#f97316",
                "circle-stroke-width": 1.8,
                "circle-stroke-color": "#fef08a",
              },
            },
            {
              id: "annotations-fill",
              type: "fill",
              source: "annotations",
              filter: ["==", ["geometry-type"], "Polygon"],
              paint: {
                "fill-color": ["get", "color"],
                "fill-opacity": ["case", ["==", ["get", "focused"], true], 0.42, 0.22],
              },
            },
            {
              id: "annotations-line",
              type: "line",
              source: "annotations",
              filter: ["==", ["geometry-type"], "Polygon"],
              paint: {
                "line-color": ["get", "color"],
                "line-width": ["case", ["==", ["get", "focused"], true], 3.2, 2.2],
              },
            },
            {
              id: "annotations-point",
              type: "circle",
              source: "annotations",
              filter: ["==", ["geometry-type"], "Point"],
              paint: {
                "circle-radius": ["case", ["==", ["get", "focused"], true], 8, 6],
                "circle-color": ["get", "color"],
                "circle-stroke-width": 2,
                "circle-stroke-color": "#ffffff",
              },
            },
            {
              id: "draft-fill",
              type: "fill",
              source: "draft-shape",
              filter: ["==", ["geometry-type"], "Polygon"],
              paint: { "fill-color": "#38bdf8", "fill-opacity": 0.25 },
            },
            {
              id: "draft-line",
              type: "line",
              source: "draft-shape",
              paint: { "line-color": "#38bdf8", "line-width": 2.5, "line-dasharray": [2, 1.5] },
            },
            {
              id: "draft-pts",
              type: "circle",
              source: "draft-shape",
              filter: ["==", ["geometry-type"], "Point"],
              paint: {
                "circle-radius": 5.5,
                "circle-color": "#38bdf8",
                "circle-stroke-width": 2,
                "circle-stroke-color": "#0e1a15",
              },
            },
          ],
        },
        bounds: [
          [chipBbox[0], chipBbox[1]],
          [chipBbox[2], chipBbox[3]],
        ],
        fitBoundsOptions: { padding: 36, maxZoom: 15.2 },
        maxZoom: 17.5,
        minZoom: 9.5,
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

      map.on("error", () => {
        // Keep existing map usable if a non-critical tile/overlay fails; only show error if never loaded
        if (!cancelled && !mapRef.current) {
          setMapError("Interactive map graphics could not be initialized on this device.");
        }
      });

      map.on("click", (e) => {
        const tool = drawToolRef.current;
        if (tool === "none") {
          const hits = map?.queryRenderedFeatures(e.point, { layers: ["twins-fill"] });
          const twinId = hits?.[0]?.properties?.id;
          if (typeof twinId === "string") onSelectTwin(twinId);
          return;
        }
        const pt: [number, number] = [
          Number(e.lngLat.lng.toFixed(6)),
          Number(e.lngLat.lat.toFixed(6)),
        ];
        if (tool === "point") {
          setDraftPoints([pt]);
          setRedoStack([]);
          setCompletedGeometry({ type: "Point", coordinates: pt });
          return;
        }
        if (tool === "rectangle") {
          const cur = draftPointsRef.current;
          if (cur.length === 0) {
            setDraftPoints([pt]);
            setRedoStack([]);
          } else {
            const p0 = cur[0]!;
            const ring: Array<[number, number]> = [
              [Math.min(p0[0], pt[0]), Math.min(p0[1], pt[1])],
              [Math.max(p0[0], pt[0]), Math.min(p0[1], pt[1])],
              [Math.max(p0[0], pt[0]), Math.max(p0[1], pt[1])],
              [Math.min(p0[0], pt[0]), Math.max(p0[1], pt[1])],
              [Math.min(p0[0], pt[0]), Math.min(p0[1], pt[1])],
            ];
            setDraftPoints([p0, pt]);
            setCompletedGeometry({ type: "Polygon", coordinates: [ring] });
          }
          return;
        }
        if (tool === "polygon") {
          setDraftPoints((prev) => [...prev, pt]);
          setRedoStack([]);
        }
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
        setMapError("Could not initialize the interactive satellite map.");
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
  }, [caseData.id, mapRetryNonce]);

  // Escape cancels active drawing or open popovers
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showLayerMenu) setShowLayerMenu(false);
      if (showDrawMenu) setShowDrawMenu(false);
      if (drawTool !== "none" && !completedGeometry) {
        onDrawToolChange("none");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showLayerMenu, showDrawMenu, drawTool, completedGeometry, onDrawToolChange]);

  const prevDrawToolRef = useRef<DrawTool>(drawTool);
  useEffect(() => {
    const map = mapRef.current;
    if (map && mapReady) {
      map.getCanvas().style.cursor = drawTool !== "none" ? "crosshair" : "";
    }
    if (prevDrawToolRef.current !== "none" && drawTool === "none") {
      setAnnError(null);
    }
    prevDrawToolRef.current = drawTool;
  }, [drawTool, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const chipSrc = map.getSource("chip-s2") as maplibregl.ImageSource | undefined;
    if (chipSrc) {
      chipSrc.updateImage({ url: activeObs.image, coordinates: caseData.bounds.chip_coordinates });
    }
    const ovSrc = map.getSource("change-overlay") as maplibregl.ImageSource | undefined;
    if (ovSrc && activeObs.overlay) {
      ovSrc.updateImage({ url: activeObs.overlay, coordinates: caseData.bounds.chip_coordinates });
    }
  }, [activeObs, caseData.bounds.chip_coordinates, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("outline") as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(
        activeOutline
          ? { type: "Feature", properties: {}, geometry: activeOutline as GeoJSON.Geometry }
          : { type: "FeatureCollection", features: [] }
      );
    }
    const nbSrc = map.getSource("nearby-band") as maplibregl.GeoJSONSource | undefined;
    if (nbSrc) {
      nbSrc.setData(
        activeNearbyBand
          ? { type: "Feature", properties: {}, geometry: activeNearbyBand as GeoJSON.Geometry }
          : { type: "FeatureCollection", features: [] }
      );
    }
  }, [activeOutline, activeNearbyBand, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const twinsSrc = map.getSource("twins") as maplibregl.GeoJSONSource | undefined;
    const linesSrc = map.getSource("twin-lines") as maplibregl.GeoJSONSource | undefined;
    if (!twinsSrc || !linesSrc) return;

    const twinColor = (change: number | null) => {
      if (change === null) return "#94a3b8";
      if (change <= -0.05) return "#f59e0b";
      return "#34d399";
    };

    twinsSrc.setData({
      type: "FeatureCollection",
      features: caseData.twins.map((t) => {
        const ch = twinChangeUpTo(t.series, t.ndvi, activeStep.as_of);
        return {
          type: "Feature",
          properties: { id: t.id, selected: t.id === selectedTwinId, color: twinColor(ch) },
          geometry: t.geometry as GeoJSON.Geometry,
        };
      }),
    });

    linesSrc.setData({
      type: "FeatureCollection",
      features: caseData.twins.map((t) => {
        const ch = twinChangeUpTo(t.series, t.ndvi, activeStep.as_of);
        return {
          type: "Feature",
          properties: { id: t.id, selected: t.id === selectedTwinId, color: twinColor(ch) },
          geometry: { type: "LineString", coordinates: [[caseData.lon, caseData.lat], [t.lon, t.lat]] },
        };
      }),
    });
  }, [caseData.twins, caseData.lon, caseData.lat, activeStep.as_of, selectedTwinId, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("fires") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: "FeatureCollection",
      features: firesUpToDate.map((f, idx) => ({
        type: "Feature",
        properties: { id: idx, date: f.date },
        geometry: { type: "Point", coordinates: [f.lon, f.lat] },
      })),
    });
  }, [firesUpToDate, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("annotations") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const colorByCat = Object.fromEntries(ANNOTATION_CATEGORIES.map((c) => [c.value, c.color]));
    src.setData({
      type: "FeatureCollection",
      features: annotations
        .filter((a) => !a.archived)
        .map((a) => ({
          type: "Feature",
          properties: {
            id: a.id,
            label: a.label,
            color: colorByCat[a.category] ?? "#0f766e",
            focused: a.id === focusedAnnotationId,
          },
          geometry: a.geometry as GeoJSON.Geometry,
        })),
    });
  }, [annotations, focusedAnnotationId, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("draft-shape") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    const features: GeoJSON.Feature[] = [];
    if (completedGeometry) {
      features.push({ type: "Feature", properties: {}, geometry: completedGeometry as GeoJSON.Geometry });
    } else {
      for (const p of draftPoints) {
        features.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: p } });
      }
      if (draftPoints.length >= 2) {
        features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: draftPoints } });
      }
      if (draftPoints.length >= 3 && drawTool === "polygon") {
        features.push({
          type: "Feature",
          properties: {},
          geometry: { type: "Polygon", coordinates: [[...draftPoints, draftPoints[0]!]] },
        });
      }
    }
    src.setData({ type: "FeatureCollection", features });
  }, [draftPoints, completedGeometry, drawTool, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const setVis = (id: string, visible: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
    };
    setVis("outline-casing", showOutline);
    setVis("outline-line", showOutline);
    setVis("nearby-band-line", showNearbyBand);
    setVis("change-raster", showChangeOverlay && Boolean(activeObs.overlay));
    setVis("twins-fill", showTwins);
    setVis("twins-line", showTwins);
    setVis("twin-lines-layer", showTwins && showSpiderLines);
    setVis("parks-fill", showParks);
    setVis("parks-line", showParks);
    setVis("rivers-line", showRivers);
    setVis("roads-line", showRoads);
    setVis("fires-dot", showFires);
    setVis("annotations-fill", showAnnotations);
    setVis("annotations-line", showAnnotations);
    setVis("annotations-point", showAnnotations);
    if (map.getLayer("change-raster")) {
      map.setPaintProperty("change-raster", "raster-opacity", overlayOpacity);
    }
  }, [
    mapReady,
    showOutline,
    showNearbyBand,
    showChangeOverlay,
    activeObs.overlay,
    showTwins,
    showSpiderLines,
    showParks,
    showRivers,
    showRoads,
    showFires,
    showAnnotations,
    overlayOpacity,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !flyTarget) return;
    map.flyTo({ center: [flyTarget.lon, flyTarget.lat], zoom: flyTarget.zoom ?? 14.4, duration: 600 });
  }, [flyTarget, mapReady]);

  const fitAlert = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const b = outlineBbox(activeOutline);
    if (b) {
      map.fitBounds(b, { padding: 110, maxZoom: 15.5, duration: 500 });
    } else {
      const cb = caseData.bounds.chip_bbox;
      map.fitBounds([[cb[0], cb[1]], [cb[2], cb[3]]], { padding: 36, duration: 500 });
    }
  }, [activeOutline, caseData.bounds.chip_bbox]);

  const fitTwins = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    onToggleTwins(true);
    const wb = caseData.bounds.wide_bbox;
    map.fitBounds([[wb[0], wb[1]], [wb[2], wb[3]]], { padding: 28, duration: 550 });
  }, [caseData.bounds.wide_bbox, onToggleTwins]);

  const finishPolygon = () => {
    if (draftPoints.length < 3) return;
    setCompletedGeometry({ type: "Polygon", coordinates: [[...draftPoints, draftPoints[0]!]] });
  };

  const handleUndo = () => {
    if (completedGeometry) {
      setCompletedGeometry(null);
      return;
    }
    if (draftPoints.length === 0) return;
    setRedoStack((r) => [...r, draftPoints[draftPoints.length - 1]!]);
    setDraftPoints(draftPoints.slice(0, -1));
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    setDraftPoints((p) => [...p, redoStack[redoStack.length - 1]!]);
    setRedoStack(redoStack.slice(0, -1));
  };

  const discardDraft = useCallback(() => {
    onDraftChange(EMPTY_MAP_DRAFT);
    setAnnError(null);
    onDrawToolChange("none");
  }, [onDraftChange, onDrawToolChange]);

  const submitAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completedGeometry) return;
    const finalLabel =
      annLabel.trim() ||
      ANNOTATION_CATEGORIES.find((c) => c.value === annCategory)?.label ||
      "Observation";
    setSavingAnn(true);
    setAnnError(null);
    try {
      await onSaveAnnotation({
        geometry: completedGeometry,
        category: annCategory,
        label: finalLabel,
        note: annNote.trim(),
        image_date: draftImageDate ?? activeObs.date,
      });
      onDraftChange(EMPTY_MAP_DRAFT);
      onDrawToolChange("none");
    } catch (err) {
      setAnnError(err instanceof Error ? err.message : "Could not save your note.");
    } finally {
      setSavingAnn(false);
    }
  };

  const startKeyboardPointNote = () => {
    // Strictly choose a guaranteed interior point of the active DATED outline (handles multipolygons & growth)
    const pt: [number, number] =
      activeOutlineEntry?.interior_point ??
      fallbackInteriorPoint(activeOutline, caseData.lon, caseData.lat);
    setShowDrawMenu(false);
    onDrawToolChange("point");
    onDraftChange((prev) => ({
      ...prev,
      draftPoints: [pt],
      redoStack: [],
      completedGeometry: { type: "Point", coordinates: pt },
      imageDate: prev.imageDate ?? activeObs.date,
    }));
  };

  const vis = describeVisibility(activeObs.clear);
  const pinnedImageDate = draftImageDate ?? activeObs.date;

  return (
    <div
      data-map-ready={mapReady ? "true" : "false"}
      className="relative w-full h-[440px] sm:h-[520px] lg:h-[560px] rounded-xl overflow-hidden border border-[var(--border-soft)] bg-[#0e1a15] select-none"
    >
      <div
        ref={containerRef}
        className="w-full h-full"
        aria-label={`Interactive satellite map for alert ${caseData.id}`}
      />

      {/* Graceful WebGL / Map Initialization Failure Recovery */}
      {mapError && (
        <div
          role="alert"
          className="absolute inset-0 z-40 bg-[#101c18] text-slate-100 p-6 flex flex-col items-center justify-center text-center space-y-4"
        >
          <AlertTriangle className="w-9 h-9 text-amber-300" aria-hidden="true" />
          <div className="space-y-1 max-w-md">
            <h3 className="text-[17px] font-semibold text-white">
              Interactive map could not be displayed
            </h3>
            <p className="text-[13.5px] text-slate-300 leading-relaxed">
              {mapError} You still have full access to dated Before &amp; After satellite imagery,
              evidence checks, map notes, and review decisions.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {onSwitchToCompare && (
              <button
                type="button"
                onClick={onSwitchToCompare}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1f6349] hover:bg-[#164433] text-white text-[13.5px] font-semibold"
              >
                <Columns2 className="w-4 h-4" aria-hidden="true" />
                <span>Continue with Before &amp; After comparison</span>
              </button>
            )}
            <button
              type="button"
              onClick={startKeyboardPointNote}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[13.5px] font-medium border border-white/20"
            >
              <Keyboard className="w-4 h-4" aria-hidden="true" />
              <span>Add observation at alert center</span>
            </button>
            <button
              type="button"
              onClick={() => setMapRetryNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-[13px] font-medium"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry map</span>
            </button>
          </div>
        </div>
      )}

      {/* Clean, Uncluttered Map Controls */}
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2 z-20 max-w-[calc(100%-70px)]">
        <button
          type="button"
          onClick={fitAlert}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium bg-[#101c18]/92 hover:bg-[#192c24] text-slate-100 border border-white/15 shadow"
        >
          <Crosshair className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
          <span>Center on alert</span>
        </button>

        {caseData.twins.length > 0 && (
          <button
            type="button"
            onClick={fitTwins}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium border shadow transition-colors ${
              showTwins
                ? "bg-[#174131]/95 text-emerald-100 border-emerald-400/60"
                : "bg-[#101c18]/92 hover:bg-[#192c24] text-slate-100 border-white/15"
            }`}
          >
            <Trees className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Comparison forests ({caseData.twins.length})</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onToggleChangeOverlay(!showChangeOverlay)}
          disabled={!activeObs.overlay}
          title={
            activeObs.overlay
              ? "Highlight areas where satellite data detected vegetation loss"
              : "Available on post-alert dates"
          }
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium border shadow transition-colors disabled:opacity-40 ${
            showChangeOverlay && activeObs.overlay
              ? "bg-amber-950/90 text-amber-100 border-amber-400/70"
              : "bg-[#101c18]/92 hover:bg-[#192c24] text-slate-100 border-white/15"
          }`}
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Highlight change</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowDrawMenu(false);
            setShowLayerMenu((v) => !v);
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium border shadow ${
            showLayerMenu
              ? "bg-[#1f6349] text-white border-emerald-400/60"
              : "bg-[#101c18]/92 hover:bg-[#192c24] text-slate-100 border-white/15"
          }`}
        >
          <Layers className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Map layers</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowLayerMenu(false);
            setShowDrawMenu((v) => !v);
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium border shadow ${
            drawTool !== "none" || showDrawMenu
              ? "bg-sky-700 text-white border-sky-400/70"
              : "bg-[#101c18]/92 hover:bg-[#192c24] text-slate-100 border-white/15"
          }`}
        >
          <Pentagon className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Mark on map</span>
        </button>
      </div>

      {/* Progressive Disclosure: Draw Tools Menu */}
      {showDrawMenu && drawTool === "none" && (
        <div className="absolute top-14 left-3 w-64 bg-white border border-[var(--border-soft)] rounded-xl p-3 shadow-2xl z-30 space-y-2 text-[13px]">
          <div className="flex items-center justify-between">
            <strong className="text-[var(--ink-primary)]">Mark something on the map</strong>
            <button
              type="button"
              onClick={() => setShowDrawMenu(false)}
              aria-label="Close drawing menu"
              className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[12px] text-[var(--ink-secondary)]">
            Your map notes are saved with this alert and included in exported reports.
          </p>
          <div className="space-y-1.5 pt-1">
            {[
              { id: "polygon", label: "Draw custom area (polygon)", icon: Pentagon },
              { id: "rectangle", label: "Draw rectangular box", icon: Square },
              { id: "point", label: "Place a single pin", icon: MapPin },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onDrawToolChange(t.id as DrawTool);
                    setShowDrawMenu(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left font-medium bg-[var(--bg-page)] hover:bg-[var(--bg-sage)] text-[var(--ink-primary)] transition-colors"
                >
                  <Icon className="w-4 h-4 text-[var(--brand-forest)]" />
                  <span>{t.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={startKeyboardPointNote}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left font-medium bg-[var(--bg-sage)] hover:bg-[#d7ebe1] text-[var(--brand-forest)] border border-[#c6ded1] transition-colors"
            >
              <Keyboard className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Place note at alert center (no mouse needed)</span>
            </button>
          </div>
        </div>
      )}

      {/* Map Layers Menu */}
      {showLayerMenu && (
        <div className="absolute top-14 left-3 w-72 bg-white border border-[var(--border-soft)] rounded-xl p-3.5 text-[13px] text-[var(--ink-primary)] shadow-2xl z-30 space-y-2.5">
          <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-2">
            <strong>Map layers</strong>
            <button
              type="button"
              onClick={() => setShowLayerMenu(false)}
              className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              aria-label="Close map layers"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2">
            {[
              { label: "Marked alert outline", checked: showOutline, set: setShowOutline },
              { label: "Highlighted forest change", checked: showChangeOverlay, set: onToggleChangeOverlay, disabled: !activeObs.overlay },
              { label: "100 m surrounding area", checked: showNearbyBand, set: setShowNearbyBand },
              { label: `Comparison forests (${caseData.twins.length})`, checked: showTwins, set: onToggleTwins, disabled: caseData.twins.length === 0 },
              { label: "Lines to comparison forests", checked: showSpiderLines, set: setShowSpiderLines, disabled: !showTwins },
              { label: "Protected area boundaries", checked: showParks, set: setShowParks },
              { label: "Rivers & waterways", checked: showRivers, set: setShowRivers },
              { label: "Roads", checked: showRoads, set: setShowRoads },
              { label: `Nearby fire hotspots (${firesUpToDate.length})`, checked: showFires, set: setShowFires },
              { label: `Your saved map notes (${annotations.length})`, checked: showAnnotations, set: setShowAnnotations },
            ].map((item) => (
              <label
                key={item.label}
                className={`flex items-center gap-2.5 text-[13px] ${
                  item.disabled ? "opacity-45 cursor-not-allowed" : "cursor-pointer"
                }`}
              >
                <input
                  type="checkbox"
                  checked={item.checked}
                  disabled={item.disabled}
                  onChange={(e) => item.set(e.target.checked)}
                  className="accent-[var(--brand-forest)] w-4 h-4"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          {showChangeOverlay && activeObs.overlay && (
            <div className="pt-2 border-t border-[var(--border-soft)]">
              <div className="flex justify-between text-[12px] text-[var(--ink-secondary)] mb-1">
                <span>Change highlight visibility</span>
                <span>{Math.round(overlayOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={overlayOpacity}
                onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                className="w-full accent-[var(--brand-forest)]"
              />
            </div>
          )}
        </div>
      )}

      {/* Active Drawing Helper */}
      {drawTool !== "none" && !completedGeometry && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 bg-[#0f2938]/96 border border-sky-400/60 text-sky-50 px-4 py-2.5 rounded-xl shadow-2xl flex flex-wrap items-center gap-3 text-[13px] z-30">
          <span>
            {drawTool === "polygon"
              ? `Click on the map to outline the area (${draftPoints.length} point${draftPoints.length === 1 ? "" : "s"} placed).`
              : drawTool === "rectangle"
              ? draftPoints.length === 0
                ? "Click the first corner of your box."
                : "Click the opposite corner to finish your box."
              : "Click anywhere on the map to place your pin."}
          </span>
          <div className="flex items-center gap-1.5">
            {drawTool === "polygon" && draftPoints.length >= 3 && (
              <button
                type="button"
                onClick={finishPolygon}
                className="px-3 py-1 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-[12.5px]"
              >
                Finish shape
              </button>
            )}
            <button
              type="button"
              onClick={handleUndo}
              disabled={draftPoints.length === 0}
              className="p-1.5 rounded-lg border border-white/20 hover:bg-white/10 disabled:opacity-40"
              aria-label="Undo last point"
              title="Undo last point"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="p-1.5 rounded-lg border border-white/20 hover:bg-white/10 disabled:opacity-40"
              aria-label="Redo point"
              title="Redo point"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={discardDraft}
              className="px-2.5 py-1 rounded-lg border border-white/20 hover:bg-white/10 text-[12px]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Bottom-Right Map Image Selector Pill (keeps displayed map image explicit & synced) */}
      <div className="absolute bottom-3 right-3 bg-[#101c18]/92 border border-white/15 rounded-lg px-2.5 py-1.5 text-[12px] text-slate-100 z-20 flex items-center gap-2">
        <label className="inline-flex items-center gap-1.5">
          <span className="text-slate-300 font-medium">Map image:</span>
          <select
            value={activeObs.date}
            onChange={(e) => onSelectMapImageDate(e.target.value)}
            aria-label="Map satellite image date"
            className="bg-[#0b1511] border border-white/20 rounded px-1.5 py-0.5 text-[12px] text-white"
          >
            {availableObservations.map((o) => (
              <option key={o.date} value={o.date}>
                {formatHumanDate(o.date, "short")} · {describeVisibility(o.clear).shortLabel}
              </option>
            ))}
          </select>
        </label>
        <span className="hidden sm:inline text-slate-300">· {vis.shortLabel}</span>
      </div>

      {/* Save Map Note Dialog: rendered in an accessible viewport modal outside the clipped map box
          so it works cleanly on 320-390px phones AND above WebGL fallback overlays. */}
      <AccessibleModal
        open={Boolean(completedGeometry)}
        onClose={discardDraft}
        title="Save map note"
        subtitle={`Pinned to the ${formatHumanDate(pinnedImageDate)} satellite image (evidence as of ${formatHumanDate(activeStep.as_of)}).`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={submitAnnotation} className="space-y-3.5 text-[13.5px]">
          {completedGeometry?.type === "Point" && Array.isArray(completedGeometry.coordinates) && (
            <div className="text-[12px] text-[var(--ink-secondary)] bg-[var(--bg-page)] border border-[var(--border-soft)] px-3 py-2 rounded-lg">
              <strong>Placement preview:</strong> Pin inside dated {formatHumanDate(activeStep.outline_date, "short")} outline at{" "}
              <span className="font-mono-tabular">
                {Number((completedGeometry.coordinates as [number, number])[1]).toFixed(5)},{" "}
                {Number((completedGeometry.coordinates as [number, number])[0]).toFixed(5)}
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="map-note-category"
              className="block text-[12.5px] font-semibold text-[var(--ink-secondary)] mb-1"
            >
              What did you spot here?
            </label>
            <select
              id="map-note-category"
              value={annCategory}
              onChange={(e) =>
                onDraftChange((prev) => ({
                  ...prev,
                  category: e.target.value as AnnotationCategory,
                }))
              }
              className="w-full px-3 py-2 text-[13.5px] border border-[var(--border-strong)] rounded-lg bg-white"
            >
              {ANNOTATION_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="map-note-label"
              className="block text-[12.5px] font-semibold text-[var(--ink-secondary)] mb-1"
            >
              Short label
            </label>
            <input
              id="map-note-label"
              type="text"
              value={annLabel}
              onChange={(e) =>
                onDraftChange((prev) => ({ ...prev, label: e.target.value }))
              }
              placeholder="e.g. Cleared riverbank patch or dense cloud"
              className="w-full px-3 py-2 text-[13.5px] border border-[var(--border-strong)] rounded-lg"
              required
            />
          </div>

          <div>
            <label
              htmlFor="map-note-text"
              className="block text-[12.5px] font-semibold text-[var(--ink-secondary)] mb-1"
            >
              Additional notes (optional)
            </label>
            <textarea
              id="map-note-text"
              value={annNote}
              onChange={(e) =>
                onDraftChange((prev) => ({ ...prev, note: e.target.value }))
              }
              rows={2}
              placeholder="Describe what stands out in the satellite image..."
              className="w-full px-3 py-2 text-[13.5px] border border-[var(--border-strong)] rounded-lg resize-none"
            />
          </div>

          {annError && (
            <p role="alert" className="text-[12.5px] text-[var(--status-danger)] font-medium">
              {annError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-soft)]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setCompletedGeometry(null)}
                className="inline-flex items-center gap-1 text-[13px] text-[var(--ink-secondary)] hover:underline min-h-[36px]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Adjust shape</span>
              </button>
              <button
                type="button"
                onClick={discardDraft}
                className="text-[13px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:underline min-h-[36px]"
              >
                Discard
              </button>
            </div>
            <button
              type="submit"
              disabled={savingAnn}
              className="px-4 py-2 rounded-lg bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white font-semibold text-[13.5px] disabled:opacity-50 min-h-[40px]"
            >
              {savingAnn ? "Saving..." : "Save note"}
            </button>
          </div>
        </form>
      </AccessibleModal>
    </div>
  );
}
