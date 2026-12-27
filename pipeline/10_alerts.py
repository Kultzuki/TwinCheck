#!/usr/bin/env python3
"""
10_alerts.py — alert snapshots, withdrawn-alert detection and clustering.

Compares the integrated alert layer as published on 2025-10-01 with the current one. Alerts that
were visible then and have no alert at all now were withdrawn by the provider. Withdrawal is
evidence of a false alarm, not proof: a real clearing hidden by cloud can also be dropped.

Uses versioned map tiles because the API's /{version}/download/json ignores the version.
Tile encoding: days since 2014-12-31 = R*255 + G; B >= 200 is high confidence or better.

Output: data/alerts/{clusters,recent_clusters,summary}.json, data/alerts/snapshots/<version>.npz,
        pipeline/cache/alerts/*_pixels.npz. Keep the snapshots: the provider deletes old versions.
"""
from __future__ import annotations

import io
import math
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image
from scipy import ndimage

from common import AOI, CACHE, CFG, DATA, day_iso, day_number, lonlat_to_tile, session, tile_to_lonlat, write_json

A = CFG["alerts"]
Z = A["zoom"]
S = session()
W, SOUTH, E_, N = AOI["bbox"]
X0, Y0 = (int(v) for v in lonlat_to_tile(W, N, Z))
X1, Y1 = (int(v) for v in lonlat_to_tile(E_, SOUTH, Z))
PX_M = 40075016.686 / 2 ** Z / 256 * math.cos(math.radians((SOUTH + N) / 2))
PX_HA = PX_M ** 2 / 1e4


def fetch_tile(version, x, y):
    path = CACHE / "tiles" / version / f"{x}_{y}.png"
    if not path.exists():
        url = f"{CFG['gfw_tiles']}/{CFG['gfw_alert_dataset']}/{version}/default/{Z}/{x}/{y}.png"
        r = S.get(url, timeout=60)
        r.raise_for_status()
        path.write_bytes(r.content)
    return x, y, np.array(Image.open(io.BytesIO(path.read_bytes())).convert("RGBA"))


def mosaic(version):
    out = DATA / "alerts" / "snapshots" / f"{version}.npz"
    if out.exists():
        d = np.load(out)
        return d["days"], d["high"]
    (CACHE / "tiles" / version).mkdir(parents=True, exist_ok=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    shape = ((Y1 - Y0 + 1) * 256, (X1 - X0 + 1) * 256)
    days, high = np.zeros(shape, "uint16"), np.zeros(shape, bool)
    jobs = [(x, y) for x in range(X0, X1 + 1) for y in range(Y0, Y1 + 1)]
    with ThreadPoolExecutor(12) as pool:
        for x, y, im in pool.map(lambda j: fetch_tile(version, *j), jobs):
            sl = np.s_[(y - Y0) * 256:(y - Y0 + 1) * 256, (x - X0) * 256:(x - X0 + 1) * 256]
            days[sl] = im[..., 0].astype("uint16") * 255 + im[..., 1]
            high[sl] = im[..., 2] >= 200
    np.savez_compressed(out, days=days, high=high)
    return days, high


def px_lonlat(row, col):
    return tile_to_lonlat(X0 + (col + 0.5) / 256, Y0 + (row + 0.5) / 256, Z)


def aoi_bbox_mask(shape, bbox=None):
    """Boolean mask of mosaic pixels whose center falls inside the configured AOI bounding box.

    Full tile mosaics are still saved in data/alerts/snapshots/ for contextual imagery,
    while regional pixel totals and clustering are clipped to the configured AOI box.
    """
    w, south, e_, north = AOI["bbox"] if bbox is None else bbox
    h, w_px = shape
    rows = np.arange(h, dtype="float64")
    cols = np.arange(w_px, dtype="float64")
    n_tiles = 2 ** Z
    lons = (X0 + (cols + 0.5) / 256.0) / n_tiles * 360.0 - 180.0
    lats = np.degrees(np.arctan(np.sinh(np.pi * (1.0 - 2.0 * (Y0 + (rows + 0.5) / 256.0) / n_tiles))))
    return (lons[None, :] >= w) & (lons[None, :] <= e_) & (lats[:, None] >= south) & (lats[:, None] <= north)


def build_id_migration(old_clusters, new_clusters, max_dist_deg=0.002):
    """Map legacy cluster IDs to new AOI-clipped cluster IDs by nearest centroid match."""
    mapping = {}
    used = set()
    for nc in new_clusters:
        best_id, best_d = None, max_dist_deg
        for oc in old_clusters:
            oid = oc["id"]
            if oid in used:
                continue
            d = math.hypot(nc["lon"] - oc["lon"], nc["lat"] - oc["lat"])
            if d < best_d:
                best_d, best_id = d, oid
        if best_id is not None:
            mapping[best_id] = nc["id"]
            used.add(best_id)
    return mapping


def clusters(mask, days, then, withdrawn, high, prefix, pixels=None):
    gap = A["join_gap_px"]
    joined = ndimage.binary_dilation(mask, iterations=gap)
    labels, _ = ndimage.label(joined, structure=np.ones((3, 3)))
    labels[~mask] = 0
    sizes = np.bincount(labels.ravel())
    out = []
    for i, box in enumerate(ndimage.find_objects(labels), start=1):
        if box is None or sizes[i] * PX_HA < A["min_area_ha"]:
            continue
        m = labels[box] == i
        rows, cols = np.nonzero(m)
        rows, cols = rows + box[0].start, cols + box[1].start
        mid = np.argmin((rows - rows.mean()) ** 2 + (cols - cols.mean()) ** 2)
        d = days[rows, cols]
        w, n = px_lonlat(box[0].start - .5, box[1].start - .5)
        e, s = px_lonlat(box[0].stop - .5, box[1].stop - .5)
        lon, lat = px_lonlat(rows[mid], cols[mid])
        uniq, cnt = np.unique(d, return_counts=True)
        if pixels is not None:
            pixels.append(np.stack([rows, cols, d, withdrawn[rows, cols]]).astype("int32"))
        out.append({
            "lon": round(lon, 6), "lat": round(lat, 6), "bbox": [round(v, 6) for v in (w, s, e, n)],
            "area_ha": round(len(rows) * PX_HA, 2),
            "first_date": day_iso(d.min()), "last_date": day_iso(d.max()),
            "area_ha_by_date": {day_iso(u): round(c * PX_HA, 2) for u, c in zip(uniq, cnt)},
            "as_seen_frac": round(float(then[rows, cols].mean()), 3),
            "withdrawn_frac": round(float(withdrawn[rows, cols].mean()), 3),
            "high_conf_frac": round(float(high[rows, cols].mean()), 3),
            "compactness": round(float(m.mean()), 3),
        })
    order = sorted(range(len(out)), key=lambda i: -out[i]["area_ha"])
    out = [out[i] for i in order]
    for k, c in enumerate(out, 1):
        c["id"] = f"{prefix}-{k:04d}"
    if pixels is not None:
        np.savez_compressed(CACHE / "alerts" / f"{prefix}_pixels.npz", origin=[X0, Y0, Z],
                            **{c["id"]: pixels[i] for c, i in zip(out, order)})
    return out


def main(clip_to_aoi: bool = True):
    d_then, h_then = mosaic(A["version_as_seen"])
    d_now, h_now = mosaic(A["version_current"])
    inside = aoi_bbox_mask(d_then.shape) if clip_to_aoi else np.ones(d_then.shape, bool)
    lo, hi = (day_number(d) for d in A["window"])
    then = (d_then >= lo) & (d_then <= hi) & inside
    now = (d_now >= lo) & (d_now <= hi) & inside
    withdrawn = then & (d_now == 0)
    redated = then & ~now & (d_now != 0)

    def rate(sel):
        return round(float(withdrawn[sel].sum() / max(1, sel.sum())), 4)

    days = np.where(then, d_then, d_now)
    high = np.where(then, h_then, h_now)
    old_clusters_path = DATA / "alerts" / "clusters.json"
    old_clusters = []
    if old_clusters_path.exists():
        import json as _json
        old_clusters = _json.loads(old_clusters_path.read_text())
    archive = clusters(then | now, days, then, withdrawn, high, "MDD", [])
    lo_r, hi_r = (day_number(d) for d in A["recent_window"])
    fresh = (d_now >= lo_r) & (d_now <= hi_r) & inside
    recent = clusters(fresh, d_now, fresh, np.zeros_like(fresh), h_now, "NEW", [])

    summary = {
        "versions": {"as_seen": A["version_as_seen"], "current": A["version_current"]},
        "window": A["window"], "pixel_m": round(PX_M, 3),
        "aoi_clipped": bool(clip_to_aoi),
        "aoi_bbox": AOI["bbox"],
        "as_seen_px": int(then.sum()), "current_px": int(now.sum()),
        "withdrawn_px": int(withdrawn.sum()), "redated_px": int(redated.sum()),
        "withdrawn_rate_low_conf": rate(then & ~h_then), "withdrawn_rate_high_conf": rate(then & h_then),
        "low_conf_px_as_seen": int((then & ~h_then).sum()),
        "clusters": len(archive),
        "clusters_mostly_withdrawn": sum(c["withdrawn_frac"] >= .8 for c in archive),
        "recent_clusters": len(recent), "recent_low_conf_share": round(float((fresh & ~h_now).sum() / max(1, fresh.sum())), 3),
    }
    if old_clusters and clip_to_aoi:
        migration = build_id_migration(old_clusters, archive)
        write_json(DATA / "alerts" / "id_migration.json", {
            "note": "Maps legacy unclipped tile-grid MDD IDs to AOI-clipped MDD IDs by centroid proximity.",
            "matched_count": len(migration),
            "old_to_new": migration,
        })
    write_json(DATA / "alerts" / "clusters.json", archive)
    write_json(DATA / "alerts" / "recent_clusters.json", recent)
    write_json(DATA / "alerts" / "summary.json", summary)
    for k, v in summary.items():
        print(f"{k:28} {v}")


if __name__ == "__main__":
    main()
