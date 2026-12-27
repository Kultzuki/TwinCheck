#!/usr/bin/env python3
"""
00_preflight.py — Phase 0 gate for the Forest-Cover Alert Triage Workspace (TwinCheck).

Runs BEFORE any UI work and verifies, against live public endpoints:
  1. Anonymous Planetary Computer signing (sign_inplace) for S2 L2A, S1 RTC, Cop DEM 30
  2. Sentinel-2 optical availability + dynamic BOA offset contract (PB < 4.0 vs >= 4.0)
  3. Sentinel-1 RTC availability per single relative orbit (sat:relative_orbit) + read test
  4. Copernicus DEM terrain stats (foothills inside AOI-A, steep-slope fraction)
  5. Coverage guardrails (RADD / GLAD-S2 / Drivers / DIST-ALERT) — keyless, point-sampled
  6. GFW integrated alerts (keyless) — versioned tiles decode to the same dates as the API
  7. FIRMS yearly country archives (keyless)
  8. Archetype gate — reads data/shortlist.json once Phase 1 has run

Exit codes: 0 = all PASS | 3 = Phase 1 not run yet | 1 = a check FAILED.
Output: data/preflight_report.json (+ human summary on stdout).
"""
from __future__ import annotations

import csv
import io
import json
import math
import os
import sys
import time
import warnings
from datetime import datetime, timezone
from pathlib import Path

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[1]
CFG = json.loads((ROOT / "pipeline" / "config.json").read_text())
CACHE = ROOT / "pipeline" / "cache"
CACHE.mkdir(parents=True, exist_ok=True)
REPORT_PATH = ROOT / "data" / "preflight_report.json"

PASS, FAIL, PENDING = "PASS", "FAIL", "PENDING_PHASE_1"

import numpy as np
import requests
import planetary_computer as pc
from pystac_client import Client
import rasterio
from rasterio.windows import Window, from_bounds
from PIL import Image
from pyproj import Transformer
from shapely.geometry import box, shape as shape_of

from common import day_iso, lonlat_to_tile

CAT = Client.open(CFG["pc_stac"], modifier=pc.sign_inplace)


# ----------------------------------------------------------------------------- helpers
def to_crs(lon: float, lat: float, epsg: int):
    return Transformer.from_crs("EPSG:4326", f"EPSG:{epsg}", always_xy=True).transform(lon, lat)


def bbox_polygon(bbox):
    w, s, e, n = bbox
    return {"type": "Polygon", "coordinates": [[[w, s], [e, s], [e, n], [w, n], [w, s]]]}


def bbox_centroid(bbox):
    return (bbox[0] + bbox[2]) / 2.0, (bbox[1] + bbox[3]) / 2.0


def stac_search(coll, bbox, start=None, end=None, max_items=500):
    kw = dict(collections=[coll], bbox=list(bbox), max_items=max_items)
    if start and end:
        kw["datetime"] = f"{start}T00:00:00Z/{end}T23:59:59Z"
    return list(CAT.search(**kw).items())


def read_window_from_href(href, lon, lat, half_m, max_px=2048):
    """Open a (signed or public) COG href and read a square window around lon/lat."""
    with rasterio.open(href) as ds:
        epsg = ds.crs.to_epsg()
        if epsg == 4326:
            cx, cy, half = lon, lat, half_m / 111_320.0
        else:
            cx, cy = to_crs(lon, lat, epsg)
            half = half_m
        win = from_bounds(cx - half, cy - half, cx + half, cy + half, ds.transform)
        win = win.intersection(Window(0, 0, ds.width, ds.height))
        if win.width <= 0 or win.height <= 0:
            raise RuntimeError("window does not intersect asset")
        scale = min(1.0, max_px / max(win.width, win.height))
        out_shape = (max(1, int(win.height * scale)), max(1, int(win.width * scale)))
        arr = ds.read(1, window=win, out_shape=out_shape, boundless=True, masked=False)
        return arr, epsg, ds.dtypes[0], (int(out_shape[0]), int(out_shape[1]))


def clamp_to_bbox(lon, lat, b, margin_frac=0.15):
    """Keep a probe point safely inside the item footprint (AOI centroid can sit on a tile edge)."""
    w, s, e, n = b[:4]
    mx, my = (e - w) * margin_frac, (n - s) * margin_frac
    return min(max(lon, w + mx), e - mx), min(max(lat, s + my), n - my)


def raw_item(item_id, coll="sentinel-2-l2a"):
    """Raw STAC item JSON (pystac-client drops unknown asset fields on some items)."""
    r = requests.get(f"{CFG['pc_stac']}/collections/{coll}/items/{item_id}", timeout=60)
    r.raise_for_status()
    return r.json()


def boa_offset_from_raw(raw):
    """Effective BOA_ADD_OFFSET with provenance.

    Live finding (2026-12-19): PC exposes raster:bands[0].offset = -0.1 only on the newest
    items (2026-11+, PB 05.13). PB 04.00-05.11 items (2022-2025) carry NO raster:bands at all,
    although their pixels DO use the -0.1 offset. So: explicit metadata first, then PB rule.
    """
    rb = (raw.get("assets", {}).get("B04", {}) or {}).get("raster:bands")
    if rb and rb[0].get("offset") is not None:
        return float(rb[0]["offset"]), float(rb[0].get("scale", 0.0001)), "stac_raster_band"
    pb = float(raw.get("properties", {}).get("s2:processing_baseline") or 0.0)
    if pb >= 4.0:
        return -0.1, 0.0001, "inferred_from_processing_baseline"
    return 0.0, 0.0001, "pre_PB04_no_offset"


def check(cid, title, status, detail, evidence=None, elapsed=0.0):
    return {"id": cid, "title": title, "status": status, "detail": detail,
            "evidence": evidence or {}, "elapsed_s": round(elapsed, 2)}


# ----------------------------------------------------------------------------- check 1
def check_signing():
    t0 = time.time()
    ev, ok = {}, True
    aoi = CFG["aois"]["peru_mdd"]
    w, s, e, n = aoi["bbox"]
    lon, lat = bbox_centroid(aoi["bbox"])
    for coll, probe_asset in [("sentinel-2-l2a", "B04"), ("sentinel-1-rtc", "vh"), ("cop-dem-glo-30", "data")]:
        try:
            kw = dict(collections=[coll], bbox=[w, s, e, n], max_items=2)
            if coll != "cop-dem-glo-30":
                kw["datetime"] = f"{aoi['window'][0]}T00:00:00Z/{aoi['window'][1]}T23:59:59Z"
            items = list(CAT.search(**kw).items())
            it = items[0]
            href = it.assets[probe_asset].href
            signed = any(k in href for k in ("sig=", "se=", "sv=", "st="))
            plon, plat = clamp_to_bbox(lon, lat, it.bbox)
            arr, epsg, dtype, shape = read_window_from_href(href, plon, plat, 300)
            ev[coll] = {"item": it.id, "asset": probe_asset, "signed": signed, "epsg": epsg,
                        "dtype": dtype, "read_shape": shape, "read_ok": True}
        except Exception as exc:  # noqa: BLE001
            ok = False
            ev[coll] = {"error": f"{type(exc).__name__}: {str(exc)[:200]}"}
    return check("signing", "Anonymous PC sign_inplace for S2 / S1 RTC / Cop DEM",
                 PASS if ok else FAIL,
                 "All three collections search + signed assets read anonymously" if ok
                 else "One or more collections could not be read anonymously",
                 ev, time.time() - t0)


def select_clear_scenes(items, max_cloud=15):
    """Return scenes with known cloud cover strictly below max_cloud (preserving 0.0%)."""
    clear = []
    for item in items:
        cc = item.properties.get("eo:cloud_cover")
        if cc is not None and cc < max_cloud:
            clear.append(item)
    return sorted(clear, key=lambda i: i.properties["datetime"])


# ----------------------------------------------------------------------------- check 2
def check_s2(aoi_key="peru_mdd", light=False):
    t0 = time.time()
    aoi = CFG["aois"][aoi_key]
    bbox, (ws, we) = aoi["bbox"], aoi["window"]
    gate = aoi.get("gate", {})
    items = stac_search("sentinel-2-l2a", bbox, ws, we, 500)
    ccs = sorted(i.properties.get("eo:cloud_cover") for i in items if i.properties.get("eo:cloud_cover") is not None)
    clear = select_clear_scenes(items, max_cloud=15)
    clear_dates = sorted({i.properties["datetime"][:10] for i in clear})
    pbs = {}
    for i in items:
        pb = i.properties.get("s2:processing_baseline", "?")
        pbs[pb] = pbs.get(pb, 0) + 1
    ev = {"n_scenes": len(items), "n_clear_lt15": len(clear), "n_clear_dates": len(clear_dates),
          "median_cloud": round(ccs[len(ccs) // 2], 2) if ccs else None,
          "processing_baselines": dict(sorted(pbs.items())),
          "first_clear_dates": clear_dates[:6], "last_clear_dates": clear_dates[-4:],
          "sample_scene_ids": [i.id for i in clear[:3]]}

    if light:
        return check(f"s2_{aoi_key}", f"Sentinel-2 availability — {aoi['name']}", PASS, 
                     f"{len(clear)} clear scenes / {len(clear_dates)} clear dates", ev, time.time() - t0)

    # dynamic BOA offset contract: 2026 item (explicit raster:bands), AOI-window item (no raster:bands, PB>=4),
    # 2019 item (no offset, PB<4). Also compare effective NDVI on the same pixel: raw vs corrected.
    probe = {}
    try:
        lon, lat = bbox_centroid(bbox)

        def probe_item(it):
            raw = raw_item(it.id)
            off, scl, src = boa_offset_from_raw(raw)
            nir_raw = raw["assets"]["B08"].get("raster:bands")
            out = {"id": it.id, "pb": raw["properties"].get("s2:processing_baseline"),
                   "raster_bands_present": bool(raw["assets"]["B04"].get("raster:bands")),
                   "effective_offset": off, "scale": scl, "offset_source": src}
            try:
                plon, plat = clamp_to_bbox(lon, lat, it.bbox)
                dn_r, _, _, _ = read_window_from_href(it.assets["B04"].href, plon, plat, 320)
                dn_n, _, _, _ = read_window_from_href(it.assets["B08"].href, plon, plat, 320)
                n = min(dn_r.shape[0], dn_n.shape[0])
                dn_r, dn_n = dn_r[:n, :n].astype("float64"), dn_n[:n, :n].astype("float64")
                m = (dn_r > 0) & (dn_n > 0)

                def ndvi(o):
                    r = dn_r[m] * scl + o
                    nn = dn_n[m] * scl + o
                    return float(np.median((nn - r) / (nn + r)))

                out.update({"ndvi_offset0": round(ndvi(0.0), 4), "ndvi_with_effective_offset": round(ndvi(off), 4),
                            "ndvi_with_minus0.1": round(ndvi(-0.1), 4)})
            except Exception as exc:  # noqa: BLE001
                out["ndvi_error"] = f"{type(exc).__name__}: {str(exc)[:120]}"
            return out

        in_window = clear[0] if clear else items[0]
        probe["no_raster_bands_window"] = probe_item(in_window)
        recent = stac_search("sentinel-2-l2a", bbox, "2026-11-01", "2026-12-31", 5)
        if recent:
            probe["pb05_explicit_2026"] = probe_item(recent[0])
        old_items = stac_search("sentinel-2-l2a", bbox, "2019-07-01", "2019-08-15", 5)
        if old_items:
            probe["pb02_pre2022_2019"] = probe_item(old_items[0])
        ev["offset_probe"] = probe

        p24 = probe["no_raster_bands_window"]
        p19 = probe.get("pb02_pre2022_2019", {})
        p26 = probe.get("pb05_explicit_2026", {})
        # contract: PB>=4 without raster:bands -> -0.1 inferred; pre-PB04 -> 0.0; 2026 explicit -> -0.1
        ok_contract = (p24.get("effective_offset") == -0.1 and p24.get("offset_source") == "inferred_from_processing_baseline")
        ok_contract &= (p19.get("effective_offset", 0.0) in (0.0, None))
        if p26:
            ok_contract &= (p26.get("effective_offset") == -0.1 and p26.get("offset_source") == "stac_raster_band")
        # empirical: corrected in-window NDVI must exceed raw-offset-0 NDVI, and the -0.1 correction must push it
        # toward the 2019 baseline (same forest type), i.e. |ndvi(-0.1) - 2019| < |ndvi(0) - 2019|
        if "ndvi_offset0" in p24 and "ndvi_offset0" in p19:
            d0 = abs(p24["ndvi_offset0"] - p19["ndvi_with_effective_offset"])
            dc = abs(p24["ndvi_with_minus0.1"] - p19["ndvi_with_effective_offset"])
            ev["offset_validation"] = {"abs_gap_raw_window_vs_2019": round(d0, 4),
                                       "abs_gap_corrected_window_vs_2019": round(dc, 4),
                                       "correction_helps": bool(dc < d0)}
            # only a soft check: forests change; require gap shrink OR corrected NDVI in plausible forest band
            ok_contract &= bool((dc < d0) or (0.55 <= p24["ndvi_with_minus0.1"] <= 0.95))
        offset_ok = bool(ok_contract)
    except Exception as exc:  # noqa: BLE001
        ev["offset_probe_error"] = f"{type(exc).__name__}: {str(exc)[:200]}"
        offset_ok = False

    ok = len(clear) >= gate.get("clear_scenes_min", 0) and len(clear_dates) >= gate.get("clear_dates_min", 0) and offset_ok
    return check(f"s2_{aoi_key}", f"Sentinel-2 availability + dynamic BOA offset — {aoi['name']}",
                 PASS if ok else FAIL,
                 f"{len(items)} scenes, {len(clear)} clear (<15% CC), {len(clear_dates)} clear dates; dynamic offset contract {'OK' if offset_ok else 'FAILED'}",
                 ev, time.time() - t0)


# ----------------------------------------------------------------------------- check 3
def check_s1():
    t0 = time.time()
    aoi = CFG["aois"]["peru_mdd"]
    bbox, (ws, we) = aoi["bbox"], aoi["window"]
    items = stac_search("sentinel-1-rtc", bbox, ws, we, 300)
    groups = {}
    for i in items:
        p = i.properties
        key = f"{p.get('sat:orbit_state')}:{p.get('sat:relative_orbit')}"
        groups.setdefault(key, []).append({"id": i.id, "dt": p.get("datetime"), "state": p.get("sat:orbit_state"),
                                           "rel": p.get("sat:relative_orbit"), "pol": p.get("sar:polarizations"),
                                           "inc": p.get("sar:incidence_angle")})
    for k in groups:
        groups[k].sort(key=lambda r: r["dt"])
    counts = sorted(((k, len(v), v[0]["dt"][:10], v[-1]["dt"][:10]) for k, v in groups.items()), key=lambda x: -x[1])
    ev = {"n_items": len(items), "n_groups": len(groups),
          "groups": [{"orbit_rel": k, "n": c, "first": f, "last": l} for k, c, f, l in counts],
          "has_relative_orbit_prop": all(i.properties.get("sat:relative_orbit") is not None for i in items) if items else False}

    best_key = counts[0][0] if counts else None
    read_ok, read_info = False, {}
    if best_key:
        best = sorted(groups[best_key], key=lambda r: r["dt"])[len(groups[best_key]) // 2]
        it = next(i for i in items if i.id == best["id"])
        try:
            # swaths are slanted, so the item bbox has empty corners; probe inside the real footprint
            lon, lat = shape_of(it.geometry).intersection(box(*bbox)).representative_point().coords[0]
            arr, epsg, dtype, shape = read_window_from_href(it.assets["vh"].href, lon, lat, 800)
            valid = arr[np.isfinite(arr) & (arr > 0) & (arr != -32768)]
            db = 10.0 * np.log10(valid.astype("float64")) if valid.size else np.array([])
            read_ok = bool(valid.size > 0.3 * arr.size)
            read_info = {"item": it.id, "epsg": epsg, "dtype": dtype, "shape": shape,
                         "valid_frac": round(float(valid.size / arr.size), 3),
                         "zero_filled_frac": round(float(np.mean(arr == 0)), 3),
                         "vh_db_p50": round(float(np.median(db)), 2) if db.size else None}
        except Exception as exc:  # noqa: BLE001
            read_info = {"error": f"{type(exc).__name__}: {str(exc)[:200]}"}
    ev["best_group_read"] = read_info
    ok = bool(best_key) and counts[0][1] >= aoi["gate"].get("s1_group_min", 4) and read_ok and ev["has_relative_orbit_prop"]
    return check("s1_single_relative_orbit", "Sentinel-1 RTC availability per single relative orbit + read test",
                 PASS if ok else FAIL,
                 f"{len(items)} RTC items in {len(groups)} (state:relorbit) groups; best {best_key} has {counts[0][1] if counts else 0} acquisitions; vh read {'OK' if read_ok else 'FAILED'}",
                 ev, time.time() - t0)


# ----------------------------------------------------------------------------- check 4
def check_dem():
    t0 = time.time()
    aoi = CFG["aois"]["peru_mdd"]
    bbox = aoi["bbox"]
    items = stac_search("cop-dem-glo-30", bbox, None, None, 20)
    step_deg = 2 * (1.0 / 3600.0)  # 2 native pixels (~60 m)
    W, S, E, N = bbox
    nr = int(round((N - S) / step_deg))
    nc = int(round((E - W) / step_deg))
    mosaic = np.full((nr, nc), np.nan)
    ev = {"n_tiles": len(items), "tiles": [], "grid": [nr, nc]}
    for it in items:
        try:
            with rasterio.open(it.assets["data"].href) as ds:
                b = ds.bounds
                inter = (max(W, b.left), max(S, b.bottom), min(E, b.right), min(N, b.top))
                if inter[0] >= inter[2] or inter[1] >= inter[3]:
                    continue
                rows = max(1, int(round((inter[3] - inter[1]) / step_deg)))
                cols = max(1, int(round((inter[2] - inter[0]) / step_deg)))
                win = from_bounds(*inter, ds.transform)
                z = ds.read(1, window=win, out_shape=(rows, cols), boundless=True, masked=False).astype("float64")
                z[z == ds.nodata] = np.nan
                r0 = int(round((N - inter[3]) / step_deg))
                c0 = int(round((inter[0] - W) / step_deg))
                r1, c1 = min(nr, r0 + rows), min(nc, c0 + cols)
                mosaic[r0:r1, c0:c1] = z[: r1 - r0, : c1 - c0]
                ev["tiles"].append({"id": it.id, "placed": [r0, c0, r1, c1]})
        except Exception as exc:  # noqa: BLE001
            ev["tiles"].append({"id": it.id, "error": f"{type(exc).__name__}: {str(exc)[:120]}"})
    ok = bool(np.isfinite(mosaic).any())
    if ok:
        lat_mid = (S + N) / 2.0
        dx = step_deg * 111_320.0 * math.cos(math.radians(lat_mid))
        dy = step_deg * 110_574.0
        gy, gx = np.gradient(mosaic)
        slope_deg = np.degrees(np.arctan(np.sqrt((gx / dx) ** 2 + (gy / dy) ** 2)))
        valid = np.isfinite(mosaic)
        steep = float(np.mean(slope_deg[valid] > 25.0) * 100.0) if valid.any() else 0.0
        ev.update({"elev_min_m": round(float(np.nanmin(mosaic)), 1), "elev_median_m": round(float(np.nanmedian(mosaic)), 1),
                   "elev_p95_m": round(float(np.nanpercentile(mosaic, 95)), 1), "elev_max_m": round(float(np.nanmax(mosaic)), 1),
                   "steep_gt25deg_pct_approx": round(steep, 2),
                   "spacing_note": "approx ~60 m resampled slope for preflight; native 30 m used in pipeline",
                   "valid_frac": round(float(valid.mean()), 3)})
        ok = (ev["elev_max_m"] > 800) and (steep >= aoi["gate"].get("steep_pct_min", 0.0))
    return check("dem_terrain", "Copernicus DEM 30 terrain stats inside AOI-A (foothills check)",
                 PASS if ok else FAIL,
                 f"elev {ev.get('elev_min_m')}–{ev.get('elev_max_m')} m; steep>25° ≈ {ev.get('steep_gt25deg_pct_approx')}%"
                 if ok else "DEM read failed or AOI lacks steep foothills",
                 ev, time.time() - t0)


# ----------------------------------------------------------------------------- check 5
def _tile_xy(lon, lat, z):
    n = 2 ** z
    x = (lon + 180.0) / 360.0 * n
    y = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n
    return int(x), int(y), x - int(x), y - int(y)


def _radd_covered_aoi(bbox, z=6, grid=5, fetch_tile=None):
    """Sample a grid across the full AOI bounding box on the RADD coverage raster."""
    from PIL import Image
    w, s, e, n = bbox
    lons = np.linspace(w, e, grid)
    lats = np.linspace(s, n, grid)
    tile_cache = {}
    covered_count = 0
    total_count = 0
    tiles_seen = set()

    def get_tile(tx, ty):
        if (tx, ty) not in tile_cache:
            if fetch_tile is not None:
                tile_cache[(tx, ty)] = fetch_tile(z, tx, ty)
            else:
                url = f"https://tiles.globalforestwatch.org/wur_radd_coverage/v20240704/default/{z}/{tx}/{ty}.png"
                r = requests.get(url, timeout=30)
                r.raise_for_status()
                tile_cache[(tx, ty)] = Image.open(io.BytesIO(r.content)).convert("RGBA")
        return tile_cache[(tx, ty)]

    for lat in lats:
        for lon in lons:
            tx, ty, fx, fy = _tile_xy(float(lon), float(lat), z)
            tiles_seen.add(f"{z}/{tx}/{ty}")
            im = get_tile(tx, ty)
            px = im.getpixel((min(255, int(fx * 256)), min(255, int(fy * 256))))
            if px[:3] == (220, 102, 154):
                covered_count += 1
            total_count += 1

    frac = round(covered_count / max(1, total_count), 4)
    return {
        "covered": covered_count == total_count and total_count > 0,
        "coverage_mode": f"sampled_{grid}x{grid}_grid",
        "samples_covered": covered_count,
        "samples_total": total_count,
        "coverage_frac": frac,
        "tiles": sorted(tiles_seen),
    }


def _extent_covers_aoi(extent_geojson, bbox):
    """Check whether the union of provider extent geometries fully covers the AOI box."""
    from shapely.geometry import shape
    from shapely.ops import unary_union

    aoi_box = box(*bbox)
    features = extent_geojson.get("data", {}).get("features", [])
    geoms = [shape(f["geometry"]) for f in features if f.get("geometry")]
    if not geoms:
        return {"covered": False, "coverage_mode": "polygon_union", "coverage_frac": 0.0}
    union = unary_union(geoms)
    inter_area = union.intersection(aoi_box).area
    frac = round(float(inter_area / max(1e-12, aoi_box.area)), 4)
    return {
        "covered": bool(union.covers(aoi_box)),
        "coverage_mode": "polygon_union",
        "coverage_frac": frac,
    }


def check_coverage():
    t0 = time.time()
    api = CFG["gfw_api"]
    bbox = CFG["aois"]["peru_mdd"]["bbox"]

    def in_extent(ds):
        e = requests.get(f"{api}/dataset/{ds}/latest/extent", timeout=30).json()
        return _extent_covers_aoi(e, bbox)

    details = {ds: in_extent(ds) for ds in ("umd_glad_sentinel2_alerts", "umd_glad_dist_alerts", "wur_alert_drivers")}
    details["wur_radd_alerts"] = _radd_covered_aoi(bbox)
    ev = {k: v["covered"] for k, v in details.items()}
    ev["details"] = details
    ok = all(v["covered"] for v in details.values())
    partial = [k for k, v in details.items() if not v["covered"] and v.get("coverage_frac", 0) > 0]
    if ok:
        msg = "all four cover the full AOI (vector polygon unions + 5x5 RADD raster grid)"
    elif partial:
        msg = f"incomplete/partial AOI coverage for: {', '.join(k for k, v in details.items() if not v['covered'])}"
    else:
        msg = "one or more systems do not cover the full AOI"
    return check("coverage_guardrails", "Coverage: RADD / GLAD-S2 / Drivers / DIST-ALERT over the full AOI",
                 PASS if ok else FAIL, msg, ev, time.time() - t0)


# ----------------------------------------------------------------------------- check 6
def check_gfw_alerts():
    """Decode the pinned tile version and compare it with the API, which always serves the latest."""
    t0 = time.time()
    a, ds = CFG["alerts"], CFG["gfw_alert_dataset"]
    lon, lat, size, z = -70.0, -13.0, 0.05, a["zoom"]
    sql = (f"SELECT latitude, longitude, {ds}__date FROM results WHERE {ds}__date >= '{a['window'][0]}' "
           f"AND {ds}__date <= '{a['window'][1]}'")
    r = requests.post(f"{CFG['gfw_api']}/dataset/{ds}/latest/download/json", timeout=120,
                      json={"sql": sql, "geometry": bbox_polygon([lon, lat, lon + size, lat + size])})
    r.raise_for_status()
    points = r.json()
    tiles, match = {}, 0
    for p in points:
        x, y = lonlat_to_tile(p["longitude"], p["latitude"], z)
        key = int(x), int(y)
        if key not in tiles:
            t = requests.get(f"{CFG['gfw_tiles']}/{ds}/{a['version_current']}/default/{z}/{key[0]}/{key[1]}.png", timeout=60)
            t.raise_for_status()
            tiles[key] = np.array(Image.open(io.BytesIO(t.content)).convert("RGBA"))
        red, green = (int(v) for v in tiles[key][int(y % 1 * 256), int(x % 1 * 256)][:2])
        match += day_iso(red * 255 + green) == p[f"{ds}__date"]
    x, y = (int(v) for v in lonlat_to_tile(lon, lat, z))
    old = requests.get(f"{CFG['gfw_tiles']}/{ds}/{a['version_as_seen']}/default/{z}/{x}/{y}.png", timeout=60)
    rate = match / max(1, len(points))
    ok = rate > .98 and old.status_code == 200
    return check("gfw_alerts", "GFW integrated alerts: keyless access, tile decoding, historical snapshot",
                 PASS if ok else FAIL,
                 f"{match}/{len(points)} tile dates match the API; {a['version_as_seen']} snapshot HTTP {old.status_code}",
                 {"match_rate": round(rate, 4), "versions": [a["version_as_seen"], a["version_current"]]}, time.time() - t0)


# ----------------------------------------------------------------------------- check 7
def check_firms():
    t0 = time.time()
    aoi = CFG["aois"]["peru_mdd"]
    w, s, e, n = aoi["bbox"]
    ws, we = aoi["window"]
    counts = {}
    for src in CFG["firms_archives"]:
        path = CACHE / f"firms_{src}_{ws[:4]}.csv"
        if not path.exists():
            r = requests.get(CFG["firms_archive_url"].format(source=src, year=ws[:4]), timeout=240)
            r.raise_for_status()
            path.write_text(r.text)
        counts[src] = sum(w <= float(h["longitude"]) <= e and s <= float(h["latitude"]) <= n and ws <= h["acq_date"] <= we
                          for h in csv.DictReader(path.open()))
    ok = min(counts.values()) >= aoi["gate"].get("firms_hotspots_min", 1)
    return check("firms_archive", "FIRMS yearly country archives (keyless)", PASS if ok else FAIL,
                 f"hotspots in AOI/window: {counts}", counts, time.time() - t0)


# ----------------------------------------------------------------------------- check 8
def check_archetype_gate():
    title = "Archetype gate — every demo story backed by a reviewed real case"
    path = ROOT / "data" / "shortlist.json"
    if not path.exists():
        return check("archetype_gate", title, PENDING, "run 10_alerts → 20_context → 30_evidence → 40_shortlist")
    stories = json.loads(path.read_text())["stories"]
    missing = [k for k, v in stories.items() if v["required"] and not v["cases"]]
    return check("archetype_gate", title, FAIL if missing else PASS,
                 f"missing: {', '.join(missing)}" if missing else f"{len(stories)} stories checked",
                 {k: v["cases"] for k, v in stories.items()})


# ----------------------------------------------------------------------------- main
def main():
    started = time.time()
    results = []
    print("=" * 100)
    print(f"TwinCheck Phase 0 preflight  |  {datetime.now(timezone.utc).isoformat(timespec='seconds')}")
    print("all sources keyless; Planetary Computer signed anonymously")
    print("=" * 100)

    def run(fn, *a):
        try:
            r = fn(*a)
        except Exception as exc:  # noqa: BLE001
            r = check(getattr(fn, "__name__", "unknown"), "unhandled exception", FAIL,
                      f"{type(exc).__name__}: {str(exc)[:300]}")
        results.append(r)
        print(f"\n[{r['status']}] {r['id']} — {r['title']}\n    {r['detail']}")
        return r

    run(check_signing)
    run(check_s2, "peru_mdd")
    run(check_s1)
    run(check_dem)
    run(check_coverage)
    run(check_gfw_alerts)
    run(check_firms)
    run(check_archetype_gate)

    statuses = [r["status"] for r in results]
    code = 1 if FAIL in statuses else (3 if PENDING in statuses else 0)
    summary = {"PASS": statuses.count(PASS), "FAIL": statuses.count(FAIL), "PENDING_PHASE_1": statuses.count(PENDING)}
    print("\n" + "=" * 100)
    print(f"SUMMARY: {summary}  |  exit={code}  |  {round(time.time() - started, 1)}s")
    print("=" * 100)

    report = {"schema": "twcheck.preflight/3", "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "exit_code": code, "summary": summary,
              "config": {"aois": {k: {kk: v[kk] for kk in ("name", "bbox", "epsg", "window", "alert_systems") if kk in v}
                                  for k, v in CFG["aois"].items()}},
              "checks": results}
    REPORT_PATH.write_text(json.dumps(report, indent=2, default=str))
    print(f"report: {REPORT_PATH}")
    sys.exit(code)


if __name__ == "__main__":
    main()
