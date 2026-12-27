#!/usr/bin/env python3
"""
prepare_app_data.py — Reproducible offline asset preparation for the TwinCheck web application.

Converts existing local satellite caches, engine outputs, OSM context layers, FIRMS hotspots,
and public benchmark summaries into lightweight, web-ready assets in `app/public/data/`.

Design guarantees:
- Reuses local cached data only; zero live downloads or API tokens required.
- Does not alter any engine thresholds, formulas, or benchmark results.
- Reprojects every raster from EPSG:32719 to an axis-aligned EPSG:3857 grid and exports
  exact WGS84 (EPSG:4326) corner bounds so MapLibre overlays align to sub-pixel accuracy.
- Preserves strict temporal fidelity: dated alert outlines, dated optical/radar observations,
  and dated change overlays contain only information available by that date.
- Keeps private label keys, reviewer sheets, and raw caches completely outside `app/public/`.
"""
from __future__ import annotations

import importlib
import json
import math
import sys
import warnings
from collections import Counter
from datetime import date, datetime, timezone
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.features import shapes as raster_shapes
from rasterio.transform import from_bounds, from_origin
from rasterio.warp import reproject
from scipy import ndimage
from shapely.geometry import mapping, shape
from shapely.ops import transform as shapely_transform, unary_union

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))

import engine  # noqa: E402
import sites  # noqa: E402
from common import AOI, CACHE, CFG, DATA, day_iso, day_number, write_json  # noqa: E402

context = importlib.import_module("20_context")

APP_DATA = ROOT / "app" / "public" / "data"
EPSG_UTM = f"EPSG:{AOI['epsg']}"
EPSG_MERC = "EPSG:3857"
EPSG_WGS = "EPSG:4326"

UTM_TO_WGS = Transformer.from_crs(EPSG_UTM, EPSG_WGS, always_xy=True).transform
UTM_TO_MERC = Transformer.from_crs(EPSG_UTM, EPSG_MERC, always_xy=True).transform
MERC_TO_WGS = Transformer.from_crs(EPSG_MERC, EPSG_WGS, always_xy=True).transform

OFFSET_DN = 1000
C = CFG["engine"]["cutoffs"]
T = CFG["engine"]["twins"]


def utm_bounds_to_merc_box(x0: float, y1: float, width_m: float, height_m: float):
    """Return an axis-aligned EPSG:3857 bounding box covering the UTM rectangle and its WGS84 corners."""
    x1, y0 = x0 + width_m, y1 - height_m
    corners_utm = [(x0, y1), (x1, y1), (x1, y0), (x0, y0)]
    mx, my = zip(*(UTM_TO_MERC(x, y) for x, y in corners_utm))
    m_west, m_east = min(mx), max(mx)
    m_south, m_north = min(my), max(my)
    w_nw = MERC_TO_WGS(m_west, m_north)
    w_ne = MERC_TO_WGS(m_east, m_north)
    w_se = MERC_TO_WGS(m_east, m_south)
    w_sw = MERC_TO_WGS(m_west, m_south)
    coords = [
        [round(w_nw[0], 7), round(w_nw[1], 7)],
        [round(w_ne[0], 7), round(w_ne[1], 7)],
        [round(w_se[0], 7), round(w_se[1], 7)],
        [round(w_sw[0], 7), round(w_sw[1], 7)],
    ]
    bbox = [coords[0][0], coords[2][1], coords[1][0], coords[0][1]]
    return (m_west, m_south, m_east, m_north), coords, bbox


def warp_rgba_to_merc(
    rgba_utm: np.ndarray,
    x0: float,
    y1: float,
    pixel_m: float,
    out_px: int,
    resampling: Resampling = Resampling.bilinear,
):
    """Warp an (H, W, 4) uint8 RGBA array from EPSG:32719 into an axis-aligned EPSG:3857 image."""
    h, w, ch = rgba_utm.shape
    src_tf = from_origin(x0, y1, pixel_m, pixel_m)
    (mw, ms, me, mn), coords, bbox = utm_bounds_to_merc_box(x0, y1, w * pixel_m, h * pixel_m)
    aspect = (mn - ms) / max(1e-6, (me - mw))
    out_w = out_px
    out_h = max(1, int(round(out_px * aspect)))
    dst_tf = from_bounds(mw, ms, me, mn, out_w, out_h)
    dst = np.zeros((ch, out_h, out_w), dtype="uint8")
    src = np.moveaxis(rgba_utm, 2, 0)
    for b in range(ch):
        reproject(
            source=src[b],
            destination=dst[b],
            src_transform=src_tf,
            src_crs=EPSG_UTM,
            dst_transform=dst_tf,
            dst_crs=EPSG_MERC,
            src_nodata=None,
            dst_nodata=0,
            resampling=resampling,
        )
    return np.moveaxis(dst, 0, 2), coords, bbox


def render_true_color_rgb(chip_6band: np.ndarray) -> np.ndarray:
    """Consistent Sentinel-2 true-color rendering matching 30_evidence.py (B04, B03, B02)."""
    v = np.clip((chip_6band[[0, 1, 2]].astype("float32") - OFFSET_DN) / 1800.0, 0.0, 1.0) ** 0.75
    rgb = (v.transpose(1, 2, 0) * 255.0).astype("uint8")
    valid = (chip_6band[[0, 1, 2]] > 0).all(axis=0)
    alpha = np.where(valid, 255, 0).astype("uint8")
    return np.dstack([rgb, alpha])


def render_swir_nir_red(s2_4band: np.ndarray) -> np.ndarray:
    """
    False-color vegetation composite from 20m stack bands [B03, B04, B8A, B12].
    Maps R=SWIR2 (B12), G=NIR (B8A), B=Red (B04) so dense healthy forest renders emerald green,
    bare soil / clearing renders magenta-tan, water renders dark navy, and cloud renders white.
    """
    b_red = s2_4band[1].astype("float32") - OFFSET_DN
    b_nir = s2_4band[2].astype("float32") - OFFSET_DN
    b_swir = s2_4band[3].astype("float32") - OFFSET_DN
    r = np.clip(b_swir / 2600.0, 0.0, 1.0) ** 0.8
    g = np.clip(b_nir / 4200.0, 0.0, 1.0) ** 0.8
    b = np.clip(b_red / 1800.0, 0.0, 1.0) ** 0.8
    rgb = (np.stack([r, g, b], axis=-1) * 255.0).astype("uint8")
    valid = (s2_4band > 0).all(axis=0)
    alpha = np.where(valid, 255, 0).astype("uint8")
    return np.dstack([rgb, alpha])


def mask_to_geojson_wgs84(mask: np.ndarray, x0: float, y1: float, pixel_m: float):
    """Polygonize a boolean grid in EPSG:32719 and reproject accurately to WGS84 GeoJSON geometry."""
    if not mask.any():
        return None
    tf = from_origin(x0, y1, pixel_m, pixel_m)
    geoms = [shape(g) for g, v in raster_shapes(mask.astype("uint8"), mask=mask, transform=tf) if v == 1]
    if not geoms:
        return None
    merged = unary_union(geoms)
    wgs = shapely_transform(UTM_TO_WGS, merged)
    return mapping(wgs)


def mask_interior_point_wgs84(mask: np.ndarray, x0: float, y1: float, pixel_m: float):
    """Return a guaranteed interior [lon, lat] point inside the mask geometry (handles multipolygons)."""
    if not mask.any():
        return None
    tf = from_origin(x0, y1, pixel_m, pixel_m)
    geoms = [shape(g) for g, v in raster_shapes(mask.astype("uint8"), mask=mask, transform=tf) if v == 1]
    if not geoms:
        return None
    merged = unary_union(geoms)
    # Pick the largest polygon component when multipolygon so representative_point sits inside main body
    if merged.geom_type == "MultiPolygon":
        largest = max(merged.geoms, key=lambda g: g.area)
        rep = largest.representative_point()
    else:
        rep = merged.representative_point()
    if not merged.covers(rep):
        # Fallback to exact center of the occupied pixel nearest to centroid
        rows, cols = np.nonzero(mask)
        idx = int(np.argmin((rows - rows.mean()) ** 2 + (cols - cols.mean()) ** 2))
        rx = x0 + (float(cols[idx]) + 0.5) * pixel_m
        ry = y1 - (float(rows[idx]) + 0.5) * pixel_m
        lon, lat = UTM_TO_WGS(rx, ry)
    else:
        lon, lat = UTM_TO_WGS(float(rep.x), float(rep.y))
    return [round(float(lon), 6), round(float(lat), 6)]


def round_coords(obj, digits=6):
    if isinstance(obj, float):
        return round(obj, digits)
    if isinstance(obj, list):
        return [round_coords(x, digits) for x in obj]
    if isinstance(obj, tuple):
        return [round_coords(x, digits) for x in obj]
    if isinstance(obj, dict):
        return {k: round_coords(v, digits) for k, v in obj.items()}
    return obj


def build_regional_context():
    """Export simplified offline OSM vector layers and regional DEM + forest hillshade basemap."""
    ctx_dir = APP_DATA / "context"
    ctx_dir.mkdir(parents=True, exist_ok=True)

    # 1. Regional offline basemap from pipeline/cache/static.npz (DEM + Hansen treecover + JRC water)
    st = np.load(CACHE / "static.npz")
    dem = st["dem"]
    tc = st["treecover"]
    water_occ = st["water_occ"]
    lossyear = st["lossyear"]
    ox, oy = float(st["origin"][0]), float(st["origin"][1])

    # Subsample 4x (120 m resolution) for fast, crisp regional basemap
    step = 4
    dem_s = dem[::step, ::step].astype("float32")
    tc_s = tc[::step, ::step].astype("float32")
    w_s = water_occ[::step, ::step].astype("float32")
    ly_s = lossyear[::step, ::step]
    h_s, w_img = dem_s.shape

    # Compute shaded relief (NW sun azimuth 315 deg, altitude 45 deg)
    dem_filled = np.where(np.isfinite(dem_s), dem_s, np.nanmedian(dem_s))
    gy, gx = np.gradient(dem_filled, 30.0 * step)
    slope = np.arctan(np.hypot(gx, gy) * 2.4)
    aspect = np.arctan2(-gx, gy)
    az, alt = np.deg2rad(315.0), np.deg2rad(45.0)
    shade = np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect)
    shade = np.clip(shade, 0.25, 1.15)

    # Dark cartographic palette: deep forest slate-emerald for canopy, warm dark charcoal for non-forest/highland,
    # muted slate-blue for rivers/water, subtle ochre tint for historical pre-2025 loss.
    forest_frac = np.clip(np.where(tc_s == 255, 50.0, tc_s) / 100.0, 0.0, 1.0)
    r = (26 * (1 - forest_frac) + 19 * forest_frac) * shade
    g = (32 * (1 - forest_frac) + 46 * forest_frac) * shade
    b = (36 * (1 - forest_frac) + 37 * forest_frac) * shade

    # Historical loss subtle warm accent
    has_loss = (ly_s > 0) & (ly_s <= 24)
    r = np.where(has_loss, r * 0.7 + 52 * 0.3, r)
    g = np.where(has_loss, g * 0.7 + 44 * 0.3, g)
    b = np.where(has_loss, b * 0.7 + 34 * 0.3, b)

    # Water bodies (JRC occurrence > 25%)
    is_water = (w_s > 25) & (w_s <= 100)
    r = np.where(is_water, 20, r)
    g = np.where(is_water, 49, g)
    b = np.where(is_water, 68, b)

    rgba = np.dstack([
        np.clip(r, 0, 255).astype("uint8"),
        np.clip(g, 0, 255).astype("uint8"),
        np.clip(b, 0, 255).astype("uint8"),
        np.full((h_s, w_img), 255, dtype="uint8"),
    ])
    warped, coords, bbox = warp_rgba_to_merc(rgba, ox, oy, 30.0 * step, out_px=1600, resampling=Resampling.bilinear)
    Image.fromarray(warped[:, :, :3]).save(ctx_dir / "mdd_basemap.webp", "WEBP", quality=86)
    write_json(ctx_dir / "mdd_basemap.json", {
        "image": "/data/context/mdd_basemap.webp",
        "coordinates": coords,
        "bbox": bbox,
        "attribution": "Copernicus DEM GLO-30, Hansen GFC 2024 v1.12, JRC Global Surface Water",
    })

    # 2. Simplified OSM GeoJSONs (parks, rivers, roads) in WGS84
    water, roads, parks = context.load_osm()

    park_features = []
    for name, geom in parks:
        simp = geom.simplify(40.0, preserve_topology=True)
        if simp.is_empty:
            continue
        wgs = shapely_transform(UTM_TO_WGS, simp)
        kind = "reserve" if ("Reserva" in name or "Parque" in name) else "conservation"
        park_features.append({
            "type": "Feature",
            "properties": {"name": name, "kind": kind},
            "geometry": round_coords(mapping(wgs), 5),
        })
    write_json(ctx_dir / "parks.geojson", {"type": "FeatureCollection", "features": park_features})

    river_features = []
    for geom in water:
        if geom.length < 300 and geom.area < 50000:
            continue
        simp = geom.simplify(35.0, preserve_topology=True)
        if simp.is_empty:
            continue
        wgs = shapely_transform(UTM_TO_WGS, simp)
        river_features.append({
            "type": "Feature",
            "properties": {"kind": "polygon" if geom.geom_type in ("Polygon", "MultiPolygon") else "line"},
            "geometry": round_coords(mapping(wgs), 5),
        })
    write_json(ctx_dir / "rivers.geojson", {"type": "FeatureCollection", "features": river_features})

    road_features = []
    for geom in roads:
        if geom.length < 250:
            continue
        simp = geom.simplify(30.0, preserve_topology=True)
        if simp.is_empty:
            continue
        wgs = shapely_transform(UTM_TO_WGS, simp)
        road_features.append({
            "type": "Feature",
            "properties": {"kind": "road"},
            "geometry": round_coords(mapping(wgs), 5),
        })
    write_json(ctx_dir / "roads.geojson", {"type": "FeatureCollection", "features": road_features})
    print(f"Regional context ready: basemap + {len(park_features)} parks, {len(river_features)} rivers, {len(road_features)} roads", flush=True)


def compute_priority_rubric(case_meta: dict, step: dict, *, include_retrospective: bool = True) -> dict:
    """
    Transparent, deterministic review-priority rubric (0–100).
    Explicitly separates urgency/triage priority from evidence confidence.
    When include_retrospective=False (historical replay), future 2026 provider withdrawals are excluded.
    Not a trained machine learning probability.
    """
    factors = []
    reading = step["reading"]
    checks = step["checks"]

    # 1. Vegetation change / evidence state
    if reading == "loss_supported":
        factors.append({"key": "sustained_loss", "label": "Sustained vegetation loss supported", "points": 32})
    elif reading == "possible_loss":
        factors.append({"key": "possible_loss", "label": "Possible loss needs confirmation", "points": 22})
    elif reading == "not_enough_evidence":
        factors.append({"key": "insufficient_evidence", "label": "Insufficient imagery — needs follow-up check", "points": 16})
    elif reading == "shared_change":
        factors.append({"key": "shared_change", "label": "Shared seasonal browning — lower urgency", "points": 6})
    else:
        factors.append({"key": "no_loss_or_nonforest", "label": "No supported forest loss detected", "points": 4})

    # 2. Protected-area overlap
    if case_meta.get("protected"):
        factors.append({
            "key": "protected_area",
            "label": f"Inside protected area ({case_meta['protected'][0]})",
            "points": 20,
        })

    # 3. Affected / alert forest area
    eff_ha = step.get("lost_ha") if step.get("lost_ha") is not None and step.get("lost_ha") > 0 else step.get("forest_ha", 0.0)
    if eff_ha >= 4.0:
        factors.append({"key": "area_large", "label": f"Large affected forest area ({eff_ha:.2f} ha)", "points": 15})
    elif eff_ha >= 1.5:
        factors.append({"key": "area_medium", "label": f"Moderate forest area ({eff_ha:.2f} ha)", "points": 10})
    elif eff_ha >= 0.4:
        factors.append({"key": "area_small", "label": f"Small forest patch ({eff_ha:.2f} ha)", "points": 5})

    # 4. Independent radar support
    if checks["radar"]["status"] == "supports_loss":
        factors.append({"key": "radar_support", "label": "Independent OPERA radar supports loss", "points": 10})

    # 5. Nearby clearing outside alert boundary
    nearby_ha = checks["nearby"].get("lost_ha") or 0.0
    if checks["nearby"]["status"] == "loss_beside_alert" and nearby_ha >= C["nearby_ha"]:
        factors.append({"key": "nearby_clearing", "label": f"Nearby loss detected ({nearby_ha:.2f} ha within 100 m)", "points": 8})

    # 6. Contradictory / Watchdog-risk signals
    wd = case_meta.get("withdrawn_frac", 0.0) if include_retrospective else 0.0
    if include_retrospective and reading == "loss_supported" and wd >= 0.5:
        factors.append({
            "key": "withdrawn_contradiction",
            "label": f"Provider later withdrew {round(wd * 100)}% despite visible loss (Watchdog risk)",
            "points": 12,
        })
    elif reading == "loss_supported" and checks["radar"]["status"] == "no_change":
        factors.append({
            "key": "sensor_disagreement",
            "label": "Optical and radar disagree — requires human review",
            "points": 6,
        })
    elif reading == "loss_supported" and checks["fire"]["status"] == "nearby":
        factors.append({
            "key": "fire_context",
            "label": "Nearby fire detected — verify cutting vs. burn sequence",
            "points": 5,
        })

    score = min(100, sum(f["points"] for f in factors))
    tier = "Urgent" if score >= 65 else "High" if score >= 45 else "Standard" if score >= 25 else "Low"
    return {
        "score": score,
        "tier": tier,
        "method": (
            "Deterministic point rubric (not an ML probability)"
            if include_retrospective
            else "Deterministic point rubric using dated inputs only (retrospective withdrawal excluded)"
        ),
        "factors": factors,
    }


def compute_change_overlay(
    site: engine.Site,
    foot: np.ndarray,
    forest: np.ndarray,
    twins: list[dict],
    first_date: str,
    date_idx: int,
    prior_loss_counts: np.ndarray,
    chip_x0: float,
    chip_y1: float,
) -> tuple[np.ndarray | None, np.ndarray]:
    """
    Compute an RGBA change-highlighting grid on the 20m window cropped to the 2.56km chip box,
    using exact engine.py thresholds (dv - mv < -0.15 and db - mb < -0.15).
    Returns (rgba_20m_crop_or_None, updated_loss_counts).
    """
    as_of = site.dates[date_idx]
    pre = engine.usable(site.dates, site.known, as_of, before=first_date)
    base_v, base_b = engine.baseline(site, pre)
    dv = site.ndvi[date_idx] - base_v
    db = site.nbr[date_idx] - base_b
    seen = np.isfinite(dv) & np.isfinite(db)
    day = day_number(as_of)

    patches = [(engine.shifted(forest, t["dy"], t["dx"]), t["disturbed_day"]) for t in twins]
    live = [p for p, until in patches if p is not None and until > day and seen[p].mean() >= T["min_clear"]]

    around = engine.nearby_ring(foot) & (base_v >= T["forest_ndvi"]) & (base_b >= T["forest_nbr"])

    # Stack crop indices matching the 2.56 km chip window
    sx0, sy1 = int(site.layers["origin"][0]), int(site.layers["origin"][1])
    c0 = int(round((chip_x0 - sx0) / 20))
    r0 = int(round((sy1 - chip_y1) / 20))
    sz = 128  # 128 * 20m = 2560m = exact chip size
    c1, r1 = c0 + sz, r0 + sz

    rgba = np.zeros((sz, sz, 4), dtype="uint8")

    # Cloud / missing mask inside the 2.56km window (soft slate-white tint)
    cloud_crop = ~seen[r0:r1, c0:c1]
    rgba[cloud_crop] = (148, 163, 184, 110)

    new_counts = prior_loss_counts.copy()
    forest_clear = round(float(seen[forest].mean()), 3) if forest.any() else 0.0
    # Strict engine eligibility gate: require BOTH >=70% clear forest AND >=5 clear twins
    # so cloud-rejected passes never render loss pixels or increment repeat persistence.
    if forest_clear >= T["min_clear"] and len(live) >= T["min_twins"]:
        tv = np.array([np.median(dv[p & seen]) for p in live])
        tb = np.array([np.median(db[p & seen]) for p in live])
        mv, mb = float(np.median(tv)), float(np.median(tb))
        lost = seen & (dv - mv < -T["pixel_ndvi_drop"]) & (db - mb < -T["pixel_nbr_drop"])

        # Track persistent loss across clear observations seen so far (never future)
        new_counts[lost] += 1

        # Shared seasonal browning (where twins themselves dropped >= 0.05 and pixel dropped similarly without local loss)
        if mv <= -C["season_drop"]:
            shared = seen & (dv <= -C["season_drop"]) & (~lost) & (base_v >= T["forest_ndvi"])
            sh_crop = shared[r0:r1, c0:c1]
            rgba[sh_crop] = (20, 184, 166, 95)  # muted teal for shared seasonal change

        # Nearby loss (within 100 m outside outline)
        nearby_lost = (lost & around)[r0:r1, c0:c1]
        rgba[nearby_lost] = (249, 115, 22, 195)  # orange

        # Loss inside alert: separate persistent (>=2 observations) vs single observation
        inside_single = (lost & forest & (new_counts == 1))[r0:r1, c0:c1]
        inside_persist = (lost & forest & (new_counts >= 2))[r0:r1, c0:c1]
        rgba[inside_single] = (245, 158, 11, 210)   # amber: single observation
        rgba[inside_persist] = (225, 29, 72, 225)   # crimson: persistent loss

    return rgba, new_counts


def process_case(case_meta: dict, all_fires_utm: np.ndarray, all_fire_days: np.ndarray):
    cid = case_meta["id"]
    out_dir = APP_DATA / "cases" / cid
    img_dir = out_dir / "img"
    thumb_dir = out_dir / "thumbs"
    ov_dir = out_dir / "overlays"
    twin_dir = out_dir / "twins"
    for d in (out_dir, img_dir, thumb_dir, ov_dir, twin_dir):
        d.mkdir(parents=True, exist_ok=True)

    # Load existing engine output, 20m stack, and 10m chip
    eng_case = json.loads((DATA / "engine" / "cases" / f"{cid}.json").read_text())
    site = engine.load_site(CACHE / "stacks" / f"{cid}.npz")
    sites.prepare_replay(site)
    stack_raw = np.load(CACHE / "stacks" / f"{cid}.npz")
    chip_raw = np.load(CACHE / "chips" / f"{cid}.npz")

    sx0, sy1 = int(site.layers["origin"][0]), int(site.layers["origin"][1])
    cx0, cy1 = int(chip_raw["origin"][0]), int(chip_raw["origin"][1])
    n20 = site.ndvi.shape[1]

    days_grid = sites.outline_days(cid, (sx0, sy1), n20, original=True)
    first_date = eng_case["first_date"]
    end_date = AOI["window"][1]

    # 1. Dated alert outline GeoJSONs, interior points, circular 100 m nearby bands & dated twin sets (no future leakage!)
    grow_days = sorted({int(d) for d in days_grid[days_grid > 0] if d <= day_number(end_date)})
    outlines_by_date = {}
    dated_twins_cache: dict[str, list[dict]] = {}
    for dn in grow_days:
        iso = day_iso(dn)
        mask = (days_grid > 0) & (days_grid <= dn)
        geom = mask_to_geojson_wgs84(mask, sx0, sy1, 20.0)
        if geom:
            interior_pt = mask_interior_point_wgs84(mask, sx0, sy1, 20.0)
            nb_ring = engine.nearby_ring(mask)
            nb_geom = mask_to_geojson_wgs84(nb_ring, sx0, sy1, 20.0)
            forest_d = engine.forest_part(site, mask, first_date)
            dated_twins_cache[iso] = (
                engine.select_twins(site, forest_d, first_date) if forest_d.sum() >= C["min_cells"] else []
            )
            outlines_by_date[iso] = {
                "date": iso,
                "area_ha": round(float(mask.sum()) * 0.04, 2),
                "geometry": round_coords(geom, 6),
                "interior_point": interior_pt,
                "nearby_band_geometry": round_coords(nb_geom, 6) if nb_geom else None,
            }

    final_foot = (days_grid > 0) & (days_grid <= day_number(end_date))
    final_forest = engine.forest_part(site, final_foot, first_date)
    final_twins = engine.select_twins(site, final_forest, first_date) if final_forest.sum() >= C["min_cells"] else []
    nearby_band = engine.nearby_ring(final_foot)
    nearby_band_geom = mask_to_geojson_wgs84(nearby_band, sx0, sy1, 20.0)

    # 2. Full-resolution dated satellite images (10m RGB where available, 20m SWIR/NIR/Red fallback)
    chip_dates = chip_raw["dates"].tolist()
    chip_map = {d: idx for idx, d in enumerate(chip_dates)}
    stack_dates = site.dates
    stack_known = site.known
    stack_scenes = stack_raw["s2_scenes"].tolist()

    # Pre-alert composite from 20m wide stack (11.52 km) for wide map context behind all twins
    pre_idxs = [k for k, d in enumerate(stack_dates) if d < first_date]
    s2_raw = stack_raw["s2"]
    s2_mask = stack_raw["s2_mask"]

    def wide_composite(idxs: list[int]) -> np.ndarray:
        if not idxs:
            return s2_raw[0]
        arr = s2_raw[idxs].astype("float32")
        m = s2_mask[idxs] == 0
        arr_masked = np.where(m[:, None, :, :], arr, np.nan)
        with np.errstate(all="ignore"):
            med = np.nanmedian(arr_masked, axis=0)
        fallback = np.median(arr, axis=0)
        return np.where(np.isfinite(med), med, fallback).astype("uint16")

    wide_pre_rgba = render_swir_nir_red(wide_composite(pre_idxs))
    wide_pre_w, wide_coords, wide_bbox = warp_rgba_to_merc(wide_pre_rgba, sx0, sy1, 20.0, out_px=768)
    Image.fromarray(wide_pre_w[:, :, :3]).save(img_dir / "wide_pre.webp", "WEBP", quality=82)

    # Latest clear post-alert wide composite
    post_clear_idxs = [
        k for k, d in enumerate(stack_dates)
        if d >= first_date and (s2_mask[k][final_foot] == 0).mean() >= T["min_clear"]
    ]
    if post_clear_idxs:
        wide_post_rgba = render_swir_nir_red(s2_raw[post_clear_idxs[-1]])
        wide_post_date = stack_dates[post_clear_idxs[-1]]
    else:
        wide_post_rgba = render_swir_nir_red(s2_raw[-1])
        wide_post_date = stack_dates[-1]
    wide_post_w, _, _ = warp_rgba_to_merc(wide_post_rgba, sx0, sy1, 20.0, out_px=768)
    Image.fromarray(wide_post_w[:, :, :3]).save(img_dir / "wide_post.webp", "WEBP", quality=82)

    # Pre-alert baseline NDVI/NBR for per-date alert & twin metrics
    pre_all = [k for k, d in enumerate(stack_dates) if d < first_date]
    base_v, base_b = engine.baseline(site, pre_all)

    # Prepare per-date images, thumbnails, cloud stats, and change overlays
    observations = []
    chip_coords_ref = None
    chip_bbox_ref = None
    loss_counts = np.zeros((n20, n20), dtype="uint16")

    # Select dates to export: ALL chip dates + any post-alert stack dates + up to 2 June pre-alert dates
    june_pre = [d for d in stack_dates if d < first_date and d not in chip_map]
    keep_dates = sorted(set(chip_dates) | {d for d in stack_dates if d >= first_date} | set(june_pre[-2:]))

    # Map stack index
    stack_idx_map = {d: k for k, d in enumerate(stack_dates)}

    # Also compute per-twin NDVI series across all kept dates
    twin_patches = [engine.shifted(final_forest, t["dy"], t["dx"]) for t in final_twins]
    twin_series_by_date: dict[str, list[float | None]] = {}

    for d in keep_dates:
        sk = stack_idx_map.get(d)
        known_at = stack_known[sk] if sk is not None else f"{d}T23:59:59Z"
        scene_id = stack_scenes[sk] if sk is not None else ""

        if d in chip_map:
            ci = chip_map[d]
            rgba_utm = render_true_color_rgb(chip_raw["chips"][ci])
            warped, coords, bbox = warp_rgba_to_merc(rgba_utm, cx0, cy1, 10.0, out_px=512)
            mode = "true_color_rgb"
            # Compute cloud/shadow fractions over the 10m alert footprint or 20m footprint
            if sk is not None:
                m_grid = s2_mask[sk]
                clear_frac = float((m_grid[final_foot] == 0).mean())
                cloud_frac = float(np.isin(m_grid[final_foot], (1, 2)).mean())
                shadow_frac = float((m_grid[final_foot] == 3).mean())
            else:
                cm = chip_raw["masks"][ci]
                af = chip_raw["foot"] > 0
                clear_frac = float((cm[af] == 0).mean())
                cloud_frac = float(np.isin(cm[af], (1, 2)).mean())
                shadow_frac = float((cm[af] == 3).mean())
        else:
            # 20m SWIR/NIR/Red fallback cropped to the exact 2.56km chip window
            c0 = int(round((cx0 - sx0) / 20))
            r0 = int(round((sy1 - cy1) / 20))
            crop = s2_raw[sk][:, r0:r0 + 128, c0:c0 + 128]
            rgba_utm = render_swir_nir_red(crop)
            warped, coords, bbox = warp_rgba_to_merc(rgba_utm, cx0, cy1, 20.0, out_px=512)
            mode = "false_color_swir_nir_red"
            m_grid = s2_mask[sk]
            clear_frac = float((m_grid[final_foot] == 0).mean())
            cloud_frac = float(np.isin(m_grid[final_foot], (1, 2)).mean())
            shadow_frac = float((m_grid[final_foot] == 3).mean())

        if chip_coords_ref is None:
            chip_coords_ref, chip_bbox_ref = coords, bbox

        img_path = img_dir / f"{d}.webp"
        Image.fromarray(warped[:, :, :3]).save(img_path, "WEBP", quality=84)

        # Center-cropped thumbnail (focused on the alert area)
        thumb_img = Image.fromarray(warped[:, :, :3])
        tw_px, th_px = thumb_img.size
        pad = int(min(tw_px, th_px) * 0.22)
        thumb_img.crop((pad, pad, tw_px - pad, th_px - pad)).resize((128, 128), Image.LANCZOS).save(
            thumb_dir / f"{d}.webp", "WEBP", quality=80
        )

        # NDVI / NBR values on this date for alert forest & matched twins
        alert_ndvi = None
        twin_median_ndvi = None
        twin_vals = []
        if sk is not None:
            nv = site.ndvi[sk]
            if final_forest.any():
                vals = nv[final_forest]
                vals = vals[np.isfinite(vals)]
                if len(vals) >= max(1, int(final_forest.sum() * 0.3)):
                    alert_ndvi = round(float(np.median(vals)), 3)
            elif final_foot.any():
                vals = nv[final_foot]
                vals = vals[np.isfinite(vals)]
                if len(vals) >= max(1, int(final_foot.sum() * 0.3)):
                    alert_ndvi = round(float(np.median(vals)), 3)

            for idx_t, p in enumerate(twin_patches):
                if p is None:
                    twin_vals.append(None)
                    continue
                if d >= first_date and final_twins[idx_t]["disturbed_day"] <= day_number(d):
                    twin_vals.append(None)
                    continue
                tv = nv[p]
                if np.isfinite(tv).mean() >= T["min_clear"]:
                    twin_vals.append(round(float(np.nanmedian(tv)), 3))
                else:
                    twin_vals.append(None)
            valid_tw = [v for v in twin_vals if v is not None]
            if len(valid_tw) >= T["min_twins"]:
                twin_median_ndvi = round(float(np.median(valid_tw)), 3)
        twin_series_by_date[d] = twin_vals

        # Engine-derived change highlighting overlay for post-alert stack dates using the dated outline & dated twins
        overlay_url = None
        if sk is not None and d >= first_date:
            foot_as_of = (days_grid > 0) & (days_grid <= day_number(d))
            forest_as_of = engine.forest_part(site, foot_as_of, first_date)
            valid_ods = [od for od in outlines_by_date if od <= d]
            od_for_d = valid_ods[-1] if valid_ods else first_date
            twins_for_d = dated_twins_cache.get(od_for_d, [])
            if forest_as_of.any():
                ov_rgba, loss_counts = compute_change_overlay(
                    site, foot_as_of, forest_as_of, twins_for_d, first_date, sk, loss_counts, cx0, cy1
                )
                if ov_rgba is not None:
                    ov_w, _, _ = warp_rgba_to_merc(ov_rgba, cx0, cy1, 20.0, out_px=512, resampling=Resampling.nearest)
                    Image.fromarray(ov_w, mode="RGBA").save(ov_dir / f"{d}.png", "PNG", optimize=True)
                    overlay_url = f"/data/cases/{cid}/overlays/{d}.png"

        observations.append({
            "date": d,
            "known_at": known_at,
            "known_date": known_at[:10],
            "phase": "pre_alert" if d < first_date else "post_alert",
            "scene_id": scene_id,
            "mode": mode,
            "clear": round(clear_frac, 3),
            "cloud": round(cloud_frac, 3),
            "shadow": round(shadow_frac, 3),
            "usable": clear_frac >= T["min_clear"],
            "alert_ndvi": alert_ndvi,
            "twin_median_ndvi": twin_median_ndvi,
            "image": f"/data/cases/{cid}/img/{d}.webp",
            "thumb": f"/data/cases/{cid}/thumbs/{d}.webp",
            "overlay": overlay_url,
        })

    # 3. Matched spatial twins: GeoJSON patches, centroids, similarity stats, and pre/post visual crops
    twins_out = []
    if final_twins:
        # Compute alert's own baseline attributes for direct side-by-side comparison
        alert_attrs = {
            "ndvi": round(float(np.nanmedian(base_v[final_forest])), 3),
            "nbr": round(float(np.nanmedian(base_b[final_forest])), 3),
            "season": round(float(np.nanmedian(site.layers["season_prior"][final_forest])), 3),
            "treecover": round(float(np.nanmedian(site.layers["treecover"][final_forest])), 1),
            "elev": round(float(np.nanmedian(site.layers["dem"][final_forest])), 1),
            "slope": round(float(np.nanmedian(site.layers["slope"][final_forest])), 1),
        }
        # Save alert SWIR/NIR/Red crop for apples-to-apples comparison with twin crops
        ar, ac = np.nonzero(final_forest)
        ar_mid, ac_mid = int(round(ar.mean())), int(round(ac.mean()))
        half_crop = 24  # 48 * 20m = 960m patch view

        def save_patch_crop(img_rgba: np.ndarray, r_center: int, c_center: int, out_path: Path):
            h, w, _ = img_rgba.shape
            r0 = max(0, min(h - 2 * half_crop, r_center - half_crop))
            c0 = max(0, min(w - 2 * half_crop, c_center - half_crop))
            patch_img = Image.fromarray(img_rgba[r0:r0 + 2 * half_crop, c0:c0 + 2 * half_crop, :3])
            patch_img.resize((160, 160), Image.NEAREST).save(out_path, "WEBP", quality=85)

        save_patch_crop(wide_pre_rgba, ar_mid, ac_mid, twin_dir / "alert_pre.webp")
        save_patch_crop(wide_post_rgba, ar_mid, ac_mid, twin_dir / "alert_post.webp")

        sector_names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
        for idx_t, t in enumerate(final_twins):
            p = twin_patches[idx_t]
            if p is None:
                continue
            pr, pc_arr = np.nonzero(p)
            pr_mid, pc_mid = float(pr.mean()), float(pc_arr.mean())
            cx_utm = sx0 + (pc_mid + 0.5) * 20.0
            cy_utm = sy1 - (pr_mid + 0.5) * 20.0
            tlon, tlat = UTM_TO_WGS(cx_utm, cy_utm)
            geom = mask_to_geojson_wgs84(p, sx0, sy1, 20.0)
            save_patch_crop(wide_pre_rgba, int(round(pr_mid)), int(round(pc_mid)), twin_dir / f"twin_{idx_t + 1}_pre.webp")
            save_patch_crop(wide_post_rgba, int(round(pr_mid)), int(round(pc_mid)), twin_dir / f"twin_{idx_t + 1}_post.webp")

            # Compute twin's pre-alert baseline & post-alert NDVI delta
            pre_vals = [twin_series_by_date[d][idx_t] for d in keep_dates if d < first_date and twin_series_by_date[d][idx_t] is not None]
            post_vals = [(d, twin_series_by_date[d][idx_t]) for d in keep_dates if d >= first_date and twin_series_by_date[d][idx_t] is not None]
            base_ndvi_t = round(float(np.median(pre_vals)), 3) if pre_vals else t["ndvi"]
            latest_ndvi_t = post_vals[-1][1] if post_vals else None
            latest_change_t = round(latest_ndvi_t - base_ndvi_t, 3) if latest_ndvi_t is not None else None

            twins_out.append({
                "id": f"T-{idx_t + 1:02d}",
                "index": idx_t + 1,
                "lon": round(tlon, 6),
                "lat": round(tlat, 6),
                "distance_m": t["distance_m"],
                "sector": t["sector"],
                "direction": sector_names[t["sector"] % 8],
                "mismatch": t["mismatch"],
                "ndvi": t["ndvi"],
                "nbr": t["nbr"],
                "season": t["season"],
                "treecover": round(t["treecover"], 1),
                "elev": round(t["elev"], 1),
                "slope": round(t["slope"], 1),
                "latest_ndvi": latest_ndvi_t,
                "latest_change": latest_change_t,
                "geometry": round_coords(geom, 6),
                "pre_image": f"/data/cases/{cid}/twins/twin_{idx_t + 1}_pre.webp",
                "post_image": f"/data/cases/{cid}/twins/twin_{idx_t + 1}_post.webp",
                "series": {d: twin_series_by_date[d][idx_t] for d in keep_dates},
            })
    else:
        alert_attrs = None

    # 4. Fire hotspots near this case (with exact dates & WGS84 coordinates, filtered by date in UI!)
    rows_f, cols_f = np.nonzero(final_foot)
    ax_utm = sx0 + cols_f * 20.0 + 10.0
    ay_utm = sy1 - rows_f * 20.0 - 10.0
    near_box = (np.abs(all_fires_utm[:, 0] - ax_utm.mean()) < 4000) & (np.abs(all_fires_utm[:, 1] - ay_utm.mean()) < 4000)
    fire_points = []
    min_fire_day = day_number(first_date) - C["fire_days_before"]
    max_fire_day = day_number(end_date)
    for pt, fday in zip(all_fires_utm[near_box], all_fire_days[near_box]):
        if not (min_fire_day <= fday <= max_fire_day):
            continue
        dist_m = float(np.hypot(ax_utm - pt[0], ay_utm - pt[1]).min())
        if dist_m <= 2500:
            flon, flat = UTM_TO_WGS(float(pt[0]), float(pt[1]))
            fire_points.append({
                "date": day_iso(int(fday)),
                "lon": round(flon, 6),
                "lat": round(flat, 6),
                "distance_m": round(dist_m),
                "within_check_radius": dist_m <= C["fire_radius_m"],
            })
    fire_points.sort(key=lambda x: (x["date"], x["distance_m"]))

    # 5. Radar per-track daily series (keeping orbit tracks strictly separate & tracking known_at!)
    radar_series_out = []
    for track, r in sorted(site.radar.items()):
        s_db = engine.radar_series(r["vh"], final_forest if final_forest.any() else final_foot)
        twin_dbs = [engine.radar_series(r["vh"], p) for p in twin_patches if p is not None]
        pts = []
        for idx_r, (rd, rk) in enumerate(zip(r["dates"], r["known"])):
            val = float(s_db[idx_r]) if np.isfinite(s_db[idx_r]) else None
            tw_vals = [float(td[idx_r]) for td in twin_dbs if np.isfinite(td[idx_r])]
            tw_med = round(float(np.median(tw_vals)), 2) if len(tw_vals) >= T["min_twins"] else None
            pts.append({
                "date": rd,
                "known_at": rk,
                "known_date": rk[:10] if rk else "",
                "alert_db": round(val, 2) if val is not None else None,
                "twin_median_db": tw_med,
            })
        radar_series_out.append({"track": track, "points": pts})

    # 6. Historical replay timeline (using the engine's exact dated-outline optical rows & twin counts)
    final_engine = eng_case["final"]
    timeline_steps = []
    for step in eng_case["timeline"]:
        as_of = step["as_of"]
        valid_outline_dates = [od for od in outlines_by_date if od <= as_of]
        outline_date = step.get("outline_date") or (valid_outline_dates[-1] if valid_outline_dates else first_date)
        step_optical = step.get("optical")
        if step_optical is None:
            step_optical = [o for o in final_engine["optical"] if o["date"] <= as_of and o["known_at"][:10] <= as_of]
        clear_opt = [o for o in step_optical if o.get("clear", 0) >= T["min_clear"]]
        judged_opt = [o for o in step_optical if "gap" in o and o.get("twins", 0) >= T["min_twins"]]
        step_priority = compute_priority_rubric(case_meta, step, include_retrospective=False)
        timeline_steps.append({
            **step,
            "outline_date": outline_date,
            "outline_ha": step.get("outline_ha", outlines_by_date.get(outline_date, {}).get("area_ha", case_meta["area_ha"])),
            "twins_total": step.get("twins_total", len(dated_twins_cache.get(outline_date, []))),
            "optical": step_optical,
            "optical_count": len(step_optical),
            "last_optical": step.get("last_optical", step_optical[-1] if step_optical else None),
            "last_clear_optical": step.get("last_clear_optical", clear_opt[-1] if clear_opt else None),
            "last_judged_optical": step.get("last_judged_optical", judged_opt[-1] if judged_opt else None),
            "priority": step_priority,
        })

    # Pick default before and after image dates for instant visual clarity
    clear_pre = [o["date"] for o in observations if o["phase"] == "pre_alert" and o["usable"] and o["mode"] == "true_color_rgb"]
    if not clear_pre:
        clear_pre = [o["date"] for o in observations if o["phase"] == "pre_alert" and o["usable"]]
    if not clear_pre:
        clear_pre = [observations[0]["date"]]
    default_before = clear_pre[-1]

    clear_post = [o["date"] for o in observations if o["phase"] == "post_alert" and o["usable"] and o["mode"] == "true_color_rgb"]
    if not clear_post:
        clear_post = [o["date"] for o in observations if o["phase"] == "post_alert" and o["usable"]]
    if not clear_post:
        clear_post = [observations[-1]["date"]]
    default_after = clear_post[-1]

    # Pick queue thumbnail (latest clear post-alert true-color image)
    queue_thumb = f"/data/cases/{cid}/thumbs/{default_after}.webp"

    priority = compute_priority_rubric(case_meta, final_engine)

    # Full case detail bundle
    detail = {
        "id": cid,
        "story": case_meta["story"],
        "role": case_meta["role"],
        "lon": case_meta["lon"],
        "lat": case_meta["lat"],
        "area_ha": case_meta["area_ha"],
        "first_date": first_date,
        "raw_first_date": case_meta["first_date"],
        "last_date": case_meta["last_date"],
        "high_conf_frac": case_meta["high_conf_frac"],
        "protected": case_meta["protected"],
        "terrain": case_meta["terrain"],
        "water_m": final_engine["checks"]["river"].get("water_m"),
        "road_m": round(float(site.layers["road_m"][final_foot].min())) if final_foot.any() else None,
        "treecover_2000_pct": round(float(np.nanmedian(site.layers["treecover"][final_foot])), 1) if final_foot.any() else None,
        "prior_loss_share": round(float((site.layers["lossyear"][final_foot] > 0).mean()), 3) if final_foot.any() else 0.0,
        "season_prior_ndvi": round(float(np.nanmedian(site.layers["season_prior"][final_forest if final_forest.any() else final_foot])), 3) if final_foot.any() else None,
        # Retrospective metadata — explicitly separated so historical replay never leaks it
        "retrospective": {
            "withdrawn_frac": case_meta["withdrawn_frac"],
            "snapshot_as_seen": CFG["alerts"]["version_as_seen"],
            "snapshot_current": CFG["alerts"]["version_current"],
            "curation_note": case_meta.get("note"),
            "disclaimer": "Withdrawal status compares the 2025-10-01 and 2026-12-23 alert snapshots and was NOT known during 2025 historical review.",
        },
        "priority": priority,
        "defaults": {
            "before_date": default_before,
            "after_date": default_after,
            "as_of": end_date,
        },
        "bounds": {
            "chip_coordinates": chip_coords_ref,
            "chip_bbox": chip_bbox_ref,
            "wide_coordinates": wide_coords,
            "wide_bbox": wide_bbox,
            "wide_pre_image": f"/data/cases/{cid}/img/wide_pre.webp",
            "wide_post_image": f"/data/cases/{cid}/img/wide_post.webp",
            "wide_post_date": wide_post_date,
        },
        "outlines": outlines_by_date,
        "nearby_band_geometry": round_coords(nearby_band_geom, 6) if nearby_band_geom else None,
        "alert_baseline": alert_attrs,
        "alert_crops": {
            "pre": f"/data/cases/{cid}/twins/alert_pre.webp",
            "post": f"/data/cases/{cid}/twins/alert_post.webp",
        } if alert_attrs else None,
        "twins": twins_out,
        "observations": observations,
        "radar_series": radar_series_out,
        "fire_points": fire_points,
        "final": {
            "as_of": final_engine["as_of"],
            "reading": final_engine["reading"],
            "twins_used": final_engine["twins_used"],
            "confidence": final_engine["confidence"],
            "forest_ha": final_engine["forest_ha"],
            "lost_ha": final_engine["lost_ha"],
            "first_loss_seen": final_engine["first_loss_seen"],
            "checks": final_engine["checks"],
            "optical": final_engine["optical"],
        },
        "timeline": timeline_steps,
        "provenance": {
            "crs_source": EPSG_UTM,
            "crs_display": EPSG_MERC,
            "crs_vectors": EPSG_WGS,
            "alert_source": f"Global Nature Watch integrated alerts ({CFG['alerts']['version_as_seen']} replay snapshot)",
            "optical_source": "Copernicus Sentinel-2 L2A (Planetary Computer, baseline >= 04.00 offset corrected)",
            "radar_source": "NASA OPERA RTC-S1 (same-track VH backscatter, production time enforced)",
            "cloud_mask": "OmniCloudMask",
            "context_sources": "Copernicus DEM GLO-30, Hansen GFC 2024 v1.12, JRC Global Surface Water, NASA FIRMS, OpenStreetMap (ODbL)",
            "publication_note": "Alert dates approximate provider publication dates; daily confidence histories are unavailable.",
        },
    }
    write_json(out_dir / "case.json", detail)

    # Queue summary record (lightweight)
    return {
        "id": cid,
        "story": case_meta["story"],
        "role": case_meta["role"],
        "lon": case_meta["lon"],
        "lat": case_meta["lat"],
        "area_ha": case_meta["area_ha"],
        "forest_ha": final_engine["forest_ha"],
        "lost_ha": final_engine["lost_ha"],
        "nearby_lost_ha": final_engine["checks"]["nearby"].get("lost_ha"),
        "first_date": first_date,
        "raw_first_date": case_meta["first_date"],
        "last_date": case_meta["last_date"],
        "last_clear_date": final_engine["checks"]["cloud"].get("last_clear"),
        "reading": final_engine["reading"],
        "confidence": final_engine["confidence"],
        "twins_count": len(twins_out),
        "radar_status": final_engine["checks"]["radar"]["status"],
        "fire_status": final_engine["checks"]["fire"]["status"],
        "river_status": final_engine["checks"]["river"]["status"],
        "protected": case_meta["protected"],
        "withdrawn_frac": case_meta["withdrawn_frac"],
        "high_conf_frac": case_meta["high_conf_frac"],
        "priority": priority,
        "thumb": queue_thumb,
        "bbox": chip_bbox_ref,
        "outline": outlines_by_date[max(outlines_by_date)]["geometry"] if outlines_by_date else None,
    }


def build_validation_bundle():
    """
    Build sanitized public validation dataset for the Validation & Research page.
    Pulls strictly from real generated reports & public JSON summaries.
    Never exposes private reviewer spreadsheets, identities, notes, selection keys, or raw answer keys.
    If private benchmark outputs are absent (e.g., on a public git checkout), preserves the
    checked-in sanitized app/public/data/validation.json cleanly.
    """
    scores_path = DATA / "labels" / "reviews" / "benchmark" / "scores.json"
    p3_path = ROOT / "docs" / "PHASE3_RESULTS.md"
    existing_val_path = APP_DATA / "validation.json"
    if not scores_path.exists() or not p3_path.exists():
        if existing_val_path.exists():
            print(
                "Validation bundle: private benchmark scores/report absent; preserving existing sanitized app/public/data/validation.json",
                flush=True,
            )
            return
        raise SystemExit(
            f"Missing benchmark inputs ({scores_path}, {p3_path}) and no existing {existing_val_path}. "
            "See README.md for offline setup vs. private evaluation regeneration."
        )

    alert_summary = json.loads((DATA / "alerts" / "summary.json").read_text())
    scores = json.loads(scores_path.read_text())
    selftest_random = json.loads((DATA / "engine" / "selftest_random.json").read_text())
    selftest_case = json.loads((DATA / "engine" / "selftest_case.json").read_text())
    shortlist = json.loads((DATA / "shortlist.json").read_text())

    def summarize_selftest(st_data: dict):
        rows = st_data["rows"]
        readings = ("loss_supported", "possible_loss", "no_loss_seen", "shared_change", "not_forest_before", "not_enough_evidence")
        table = []
        for group, label in (("pretend", "Forest controls"), ("real", "Provider alerts (high-conf)")):
            for when, day_label in (("14", "Day 14"), ("30", "Day 30"), ("end", "Oct 31")):
                cnt = Counter(r[when]["reading"] for r in rows if r["type"] == group)
                table.append({
                    "sample": label,
                    "when": day_label,
                    "total": sum(cnt.values()),
                    **{k: cnt[k] for k in readings},
                })
        controls = [r for r in rows if r["type"] == "pretend"]
        flagged = [r for r in controls if r["end"]["reading"] in ("loss_supported", "possible_loss")]
        flagged_details = [
            {
                "area": r["site"],
                "size_ha": r["ha"],
                "reading": r["end"]["reading"],
                "optical_flags": r["end"]["optical_flags"],
                "judged": r["end"]["judged"],
                "radar": [{"track": t, "gap_db": g, "z": z} for t, g, z in r["end"]["radar"]],
            }
            for r in flagged
        ]
        return {
            "windows": len(st_data["windows"]),
            "controls_total": len(controls),
            "controls_flagged": len(flagged),
            "controls_flag_rate": round(len(flagged) / max(1, len(controls)), 4),
            "table": table,
            "flagged_details": flagged_details,
        }

    # Parse public case ledger and tables from docs/PHASE3_RESULTS.md (already public & sanitized)
    p3_text = (ROOT / "docs" / "PHASE3_RESULTS.md").read_text()
    ledger = []
    in_ledger = False
    for line in p3_text.splitlines():
        if line.startswith("## Case ledger"):
            in_ledger = True
            continue
        if in_ledger and line.startswith("| CASE-"):
            parts = [p.strip() for p in line.strip("|").split("|")]
            if len(parts) == 7:
                ledger.append({
                    "case": parts[0],
                    "sample": parts[1],
                    "reference": parts[2],
                    "basic": parts[3],
                    "twins": parts[4],
                    "full_reading": parts[5],
                    "days": parts[6],
                })

    # Exact numbers from docs/PHASE3_RESULTS.md and docs/REVIEW_AGREEMENT.md
    validation = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "historical_alerts": {
            "region": "Madre de Dios, Peru",
            "window": alert_summary["window"],
            "snapshot_as_seen": alert_summary["versions"]["as_seen"],
            "snapshot_current": alert_summary["versions"]["current"],
            "total_clusters": alert_summary["clusters"],
            "withdrawn_rate_low_conf": alert_summary["withdrawn_rate_low_conf"],
            "withdrawn_rate_high_conf": alert_summary["withdrawn_rate_high_conf"],
            "clusters_mostly_withdrawn": alert_summary["clusters_mostly_withdrawn"],
            "withdrawn_audit_counts": shortlist["withdrawn_audit_counts"],
            "audit_caveat": "Observational AI visual assessment of 29 mostly withdrawn clusters (>=0.5 ha), not ground truth.",
        },
        "phase2_heldout": summarize_selftest(selftest_random),
        "phase2_dev": summarize_selftest(selftest_case),
        "phase3_agreement": {
            "total_cases": 80,
            "real_alerts": 70,
            "hidden_controls": 10,
            "reviewers": 2,
            "total_assessments": 160,
            "overall_exact_agreement": 65 / 80,
            "real_alerts_exact_agreement": 55 / 70,
            "real_alerts_definite_agreement": 54 / 70,
            "controls_agreement": 1.0,
            "cohens_kappa_all": 0.691,
            "cohens_kappa_real": 0.648,
            "by_confidence": [
                {"group": "Low confidence", "exact": 29, "definite": 28, "total": 35},
                {"group": "Mixed confidence", "exact": 14, "definite": 14, "total": 20},
                {"group": "High confidence", "exact": 12, "definite": 12, "total": 15},
                {"group": "Hidden controls", "exact": 10, "definite": 10, "total": 10},
            ],
            "confusion_matrix": {
                "labels": ["Loss", "No loss", "Not forest", "Cannot tell"],
                "rows": [
                    [30, 0, 0, 0],
                    [12, 18, 1, 1],
                    [1, 0, 6, 0],
                    [0, 0, 0, 1],
                ],
            },
            "followup_note": "A subsequent owner visual follow-up on the 12 direct Loss vs. No-loss splits plus 1 nonforest split added 10 cases (9 loss, 1 nonforest) evaluated separately from the 54 independent blind agreements. Six cases remain unresolved and unscored.",
        },
        "phase3_scores": scores,
        "phase3_common_subset_blind": {
            "n": 46,
            "methods": [
                {"id": "basic", "name": "Basic NDVI", "hits": 24, "fp": 4, "tn": 13, "fn": 5, "accuracy": 0.804, "precision": 0.857, "recall": 0.828, "f1": 0.842},
                {"id": "twins", "name": "Spatial twins", "hits": 25, "fp": 3, "tn": 14, "fn": 4, "accuracy": 0.848, "precision": 0.893, "recall": 0.862, "f1": 0.877},
                {"id": "full", "name": "Full TwinCheck", "hits": 27, "fp": 4, "tn": 13, "fn": 2, "accuracy": 0.870, "precision": 0.871, "recall": 0.931, "f1": 0.900},
            ],
        },
        "phase3_common_subset_expanded": {
            "n": 56,
            "methods": [
                {"id": "basic", "name": "Basic NDVI", "hits": 32, "fp": 5, "tn": 13, "fn": 6, "accuracy": 0.804, "precision": 0.865, "recall": 0.842, "f1": 0.853},
                {"id": "twins", "name": "Spatial twins", "hits": 33, "fp": 4, "tn": 14, "fn": 5, "accuracy": 0.839, "precision": 0.892, "recall": 0.868, "f1": 0.880},
                {"id": "full", "name": "Full TwinCheck", "hits": 35, "fp": 5, "tn": 13, "fn": 3, "accuracy": 0.857, "precision": 0.875, "recall": 0.921, "f1": 0.897},
            ],
        },
        "phase3_detection_time": {
            "blind_common_n": 25,
            "blind": [
                {"id": "basic", "name": "Basic NDVI", "detected": 28, "total": 30, "median_days_all": 15.0, "median_days_common": 15, "reversals": 3},
                {"id": "twins", "name": "Spatial twins", "detected": 25, "total": 30, "median_days_all": 16.0, "median_days_common": 16, "reversals": 0},
                {"id": "full", "name": "Full TwinCheck", "detected": 27, "total": 30, "median_days_all": 22.0, "median_days_common": 22, "reversals": 0},
            ],
            "expanded_common_n": 33,
            "expanded": [
                {"id": "basic", "name": "Basic NDVI", "detected": 36, "total": 39, "median_days_all": 17.0, "median_days_common": 16, "reversals": 3},
                {"id": "twins", "name": "Spatial twins", "detected": 33, "total": 39, "median_days_all": 22.0, "median_days_common": 22, "reversals": 0},
                {"id": "full", "name": "Full TwinCheck", "detected": 35, "total": 39, "median_days_all": 22.0, "median_days_common": 22, "reversals": 0},
            ],
        },
        "phase3_confidence_breakdown_blind": {
            "low": {"n": 28, "basic": {"f1": 0.875, "acc": 0.857, "cov": 1.0}, "twins": {"f1": 0.903, "acc": 0.885, "cov": 0.929}, "full": {"f1": 0.933, "acc": 0.920, "cov": 0.893}},
            "mixed": {"n": 14, "basic": {"f1": 0.545, "acc": 0.643, "cov": 1.0}, "twins": {"f1": 0.727, "acc": 0.769, "cov": 0.929}, "full": {"f1": 0.833, "acc": 0.818, "cov": 0.786}},
            "high": {"n": 12, "basic": {"f1": 0.889, "acc": 0.833, "cov": 1.0}, "twins": {"f1": 0.875, "acc": 0.800, "cov": 0.833}, "full": {"f1": 0.889, "acc": 0.800, "cov": 0.833}},
        },
        "subtraction_ablation": {
            "note": "Holding eligible pixels, dates, and gates fixed, subtracting nearby twin change changed zero final classifications on the 54 agreed cases (25 hits, 4 false alarms, 16 correct negatives, 4 misses, 5 waits in both rows), although it did alter intermediate earlier calls. The overall TwinCheck improvement therefore reflects the combined effect of forest baseline gating, persistence, radar, and abstention—not spatial subtraction in isolation.",
            "matched_without_subtraction": {"hits": 25, "fp": 4, "tn": 16, "fn": 4, "wait": 5, "f1": 0.862},
            "spatial_twins_with_subtraction": {"hits": 25, "fp": 4, "tn": 16, "fn": 4, "wait": 5, "f1": 0.862},
        },
        "notable_validation_cases": [
            {
                "id": "CASE-52",
                "status": "Follow-up visual review (separate from primary 54)",
                "category": "Missed by one blind reviewer",
                "summary": "Visible clearing inside the outline was missed in one blind review panel; TwinCheck supported loss at day 60. Highlights why automatic change highlighting helps human reviewers spot subtle openings.",
                "outcome": "TwinCheck: loss_supported (day 60)",
            },
            {
                "id": "CASE-40",
                "status": "Follow-up visual review (separate from primary 54)",
                "category": "Agricultural harvesting false alarm",
                "summary": "Previously cultivated green crop passed the pre-alert NDVI >= 0.70 forest gate and was flagged as loss when harvested. Shows why historical land-cover context must be shown before escalating.",
                "outcome": "TwinCheck: loss_supported (false alarm vs. NOT FOREST)",
            },
            {
                "id": "CASE-67",
                "status": "Primary blind agreement (54)",
                "category": "Pre-alert vegetation change",
                "summary": "Visible change was noted on July 14, before the August 1 alert date. Because the engine builds its baseline from pre-alert imagery, it cannot independently date losses that started before the alert.",
                "outcome": "TwinCheck: loss_supported (day 37)",
            },
            {
                "id": "CASE-38",
                "status": "Primary blind agreement (54)",
                "category": "Loss beside alert, missed inside",
                "summary": "Engine missed loss inside the outline (no_loss_seen) but raised a separate nearby-change warning showing 2.60 ha of loss in the surrounding 100 m band. Motivates keeping the nearby change overlay visible.",
                "outcome": "TwinCheck: no_loss_seen + 2.60 ha nearby warning",
            },
            {
                "id": "CASE-37",
                "status": "Primary blind agreement (54)",
                "category": "Insufficient eligible spatial twins",
                "summary": "Only one eligible spatial twin existed, causing TwinCheck to hold (not_enough_evidence) even though basic NDVI showed a sharp drop. Shows why a hold queue and manual review route are essential.",
                "outcome": "TwinCheck: not_enough_evidence (wait)",
            },
            {
                "id": "CASE-20 & CASE-71",
                "status": "Primary blind agreement (54)",
                "category": "Persistence beat single-snapshot methods",
                "summary": "Both basic NDVI and spatial twins ended negative on the final snapshot, whereas TwinCheck retained support from earlier multi-date evidence.",
                "outcome": "TwinCheck: loss_supported (days 10 and 49)",
            },
        ],
        "limitations": [
            "Human visual agreement on satellite panels is not field-verified ground truth, and satellite imagery cannot determine whether a clearing was legally authorised.",
            "The 80-case benchmark is small, geographically clustered in Madre de Dios, Peru, and deliberately enriched with low-confidence alerts.",
            "TwinCheck trades speed for confirmation: median detection delay on the 25 common losses is 22 days vs. 15 days for basic NDVI and 16 days for spatial twins.",
            "Holding pixels, dates, and gates fixed, twin subtraction alone changed zero final classifications on the 54 agreed cases; do not attribute the whole gain to subtraction alone.",
            "Green cultivated crops can pass the pre-alert NDVI/NBR forest baseline gate and trigger agricultural harvesting false alarms (e.g., CASE-40).",
            "Losses that began before the supplied alert date cannot be independently dated by the pre-alert baseline (e.g., CASE-67).",
            "The benchmark evaluated fixed reviewed outlines retrospectively; live alert outlines grow over time and daily provider publication histories are unavailable.",
            "The 0.42% Phase 2 held-out control flag rate (2 of 480 simulated undisturbed patches) is a quiet-forest false-trigger check, not an overall accuracy rate.",
        ],
        "ledger": ledger,
    }
    write_json(APP_DATA / "validation.json", validation)
    print(f"Validation bundle ready: {len(ledger)} public ledger rows", flush=True)


def main():
    APP_DATA.mkdir(parents=True, exist_ok=True)
    shortlist_path = DATA / "shortlist.json"
    if not shortlist_path.exists():
        raise SystemExit(f"Missing required shortlist file: {shortlist_path}")
    shortlist = json.loads(shortlist_path.read_text())
    only = set(sys.argv[1:])
    known_ids = {c["id"] for c in shortlist["cases"]}
    unknown = sorted(only - known_ids)
    if unknown:
        raise SystemExit(f"Unknown case ID(s): {', '.join(unknown)}")

    targets = [c for c in shortlist["cases"] if not only or c["id"] in only]
    missing_inputs = []
    for c in targets:
        cid = c["id"]
        for req in (
            DATA / "engine" / "cases" / f"{cid}.json",
            CACHE / "stacks" / f"{cid}.npz",
            CACHE / "chips" / f"{cid}.npz",
        ):
            if not req.exists():
                missing_inputs.append(str(req.relative_to(ROOT)))
    if not (CACHE / "static.npz").exists() and not only:
        missing_inputs.append("pipeline/cache/static.npz")
    if missing_inputs:
        raise SystemExit(
            "Missing required local cache/engine files for prepare_app_data.py:\n  - "
            + "\n  - ".join(missing_inputs[:10])
            + ("\n  ..." if len(missing_inputs) > 10 else "")
            + "\nSee README.md: offline demo uses checked-in app/public/data/; full rebuild requires local pipeline/cache/."
        )

    if not only:
        build_regional_context()

    all_fires_utm, all_fire_days = sites.hotspots()

    cases_summary = []
    for idx, c in enumerate(targets, 1):
        summary = process_case(c, all_fires_utm, all_fire_days)
        cases_summary.append(summary)
        print(f"[{idx:02d}/{len(targets)}] {c['id']} -> priority {summary['priority']['score']} ({summary['priority']['tier']}) | {summary['reading']}", flush=True)

    manifest_path = APP_DATA / "cases_manifest.json"
    if only:
        if not manifest_path.exists():
            raise SystemExit(f"Cannot merge targeted rebuild into missing {manifest_path}; run a full build first.")
        existing_manifest = json.loads(manifest_path.read_text())
        by_id = {c["id"]: c for c in existing_manifest.get("cases", [])}
        for s in cases_summary:
            by_id[s["id"]] = s
        merged_cases = list(by_id.values())
        merged_cases.sort(key=lambda x: (-x["priority"]["score"], -(x["lost_ha"] or x["forest_ha"] or 0), x["id"]))
        existing_manifest["generated_at"] = datetime.now(timezone.utc).isoformat()
        existing_manifest["case_count"] = len(merged_cases)
        existing_manifest["cases"] = merged_cases
        write_json(manifest_path, existing_manifest)
        print(f"Updated {len(cases_summary)} case(s) and merged/re-sorted cases_manifest.json ({len(merged_cases)} total cases).", flush=True)
    else:
        cases_summary.sort(key=lambda x: (-x["priority"]["score"], -(x["lost_ha"] or x["forest_ha"] or 0), x["id"]))
        manifest = {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "aoi": AOI,
            "stories": shortlist["stories"],
            "case_count": len(cases_summary),
            "cases": cases_summary,
            "ranking_doc": {
                "title": "Explainable Triage Priority Rubric",
                "summary": "Priority ranks which alerts deserve reviewer attention first using transparent additive rules. It is separate from the engine's evidence reading and is NOT a trained machine learning probability.",
                "factors": [
                    {"factor": "Evidence reading", "max_points": 32, "rule": "Sustained loss +32, possible loss +22, insufficient evidence (needs check) +16, shared change +6, no loss/nonforest +4"},
                    {"factor": "Protected-area overlap", "max_points": 20, "rule": "+20 if inside a mapped reserve or conservation area"},
                    {"factor": "Affected forest area", "max_points": 15, "rule": ">=4.0 ha: +15, >=1.5 ha: +10, >=0.4 ha: +5"},
                    {"factor": "Watchdog / contradiction risk", "max_points": 12, "rule": "+12 if provider withdrew >=50% despite visible loss; +6 if optical and radar disagree; +5 if nearby fire context"},
                    {"factor": "Independent radar support", "max_points": 10, "rule": "+10 when same-track OPERA radar supports loss"},
                    {"factor": "Nearby clearing", "max_points": 8, "rule": "+8 when >=0.20 ha of loss is detected within 100 m outside the outline"},
                ],
            },
        }
        write_json(manifest_path, manifest)
        build_validation_bundle()
        print("Done! Prepared all 29 cases + regional context + validation bundle.", flush=True)


if __name__ == "__main__":
    main()
