#!/usr/bin/env python3
"""
30_evidence.py — Sentinel-2 time series and visual contact sheets for candidate clusters.

Reads a 2.56 km chip per candidate and date, masks cloud with OmniCloudMask, and compares the alert
footprint with same-date forest around it. The surrounding ring is a placeholder control for case
hunting only; matched spatial twins come in Phase 2.

Output: data/evidence/<id>.json, pipeline/cache/chips/<id>.npz, data/evidence/sheets/<id>.jpg
"""
from __future__ import annotations

import json
import sys
import warnings
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import planetary_computer as pc
import rasterio
from omnicloudmask import predict_from_array
from PIL import Image, ImageDraw
from pyproj import Transformer
from pystac_client import Client
from rasterio.windows import Window
from scipy import ndimage

from common import AOI, CACHE, CFG, DATA, tile_to_lonlat, write_json

warnings.filterwarnings("ignore")
BANDS = ["B04", "B03", "B02", "B08", "B8A", "B12"]
SIZE = 256
OFFSET_DN = 1000  # processing baseline >= 04.00; every 2025 scene here
MAX_SCENE_CLOUD = 85
TO_UTM = Transformer.from_crs(4326, AOI["epsg"], always_xy=True).transform
ENV = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MULTIRANGE="YES", GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES",
           GDAL_HTTP_TIMEOUT="40", GDAL_HTTP_CONNECTTIMEOUT="10", GDAL_HTTP_MAX_RETRY="4", GDAL_HTTP_RETRY_DELAY="1")


def pick(clusters):
    pools = {
        "withdrawn": [c for c in clusters if c["withdrawn_frac"] >= .8],
        "fire": sorted((c for c in clusters if c["fire"]["hotspots"] >= 3 and 3 <= c["area_ha"] <= 60),
                       key=lambda c: -c["fire"]["hotspots"] / c["area_ha"] ** .5)[:12],
        "mining": sorted((c for c in clusters if "Reserva Nacional Tambopata" in c["protected"] and not c["fire"]["hotspots"]),
                         key=lambda c: -c["area_ha"])[:12],
        "steep": sorted((c for c in clusters if c["terrain"]["slope_deg"] > 15 and c["area_ha"] >= .8),
                        key=lambda c: c["terrain"]["shade_2025-08-03"]["cos_i"])[:8],
        "river": sorted((c for c in clusters if c["water_m"] < 30 and c["withdrawn_frac"] < .8 and c["area_ha"] < 25),
                        key=lambda c: -c["area_ha"])[:8],
    }

    def growth(c):
        first = sum(a for d, a in c["area_ha_by_date"].items() if d <= "2025-08-20")
        return c["area_ha"] / first if .2 <= first <= 1.5 else 0
    pools["expanding"] = sorted((c for c in clusters if 4 <= c["area_ha"] <= 40 and growth(c) >= 4 and c["compactness"] > .25),
                                key=lambda c: -c["compactness"])[:12]
    out = {}
    for name, cs in pools.items():
        for c in cs:
            out.setdefault(c["id"], dict(c, pools=[]))["pools"].append(name)
    return list(out.values())


def scenes():
    cat = Client.open(CFG["pc_stac"])
    d0, d1 = AOI["window"]
    items = cat.search(collections=["sentinel-2-l2a"], bbox=AOI["bbox"], datetime=f"{d0}/{d1}T23:59:59Z").items()
    return [i for i in items if i.properties["eo:cloud_cover"] <= MAX_SCENE_CLOUD and "_T19" in i.id]


def read_band(href, x0, y1, step):
    with rasterio.Env(**ENV), rasterio.open(pc.sign(href)) as ds:
        col, row = (x0 - ds.transform.c) / step, (ds.transform.f - y1) / step
        n = SIZE * 10 // step
        if col < 0 or row < 0 or col + n > ds.width or row + n > ds.height:
            return None
        a = ds.read(1, window=Window(round(col), round(row), n, n))
    return a if step == 10 else a.repeat(2, 0).repeat(2, 1)


def load_chip(item, x0, y1):
    red = read_band(item.assets["B04"].href, x0, y1, 10)
    if red is None or (red == 0).mean() > .02:
        return None
    rest = [read_band(item.assets[b].href, x0, y1, 20 if b in ("B8A", "B12") else 10) for b in BANDS[1:]]
    return np.stack([red, *rest])


def footprint(pixels, origin, x0, y1):
    """Alert pixels on the 10 m chip grid as first-alert day (0 = no alert)."""
    ox, oy, z = (int(v) for v in origin)
    grid = np.zeros((SIZE, SIZE), "int32")
    for r, c, d, _ in pixels.T:
        x, y = TO_UTM(*tile_to_lonlat(ox + (c + .5) / 256, oy + (r + .5) / 256, z))
        i, j = int((y1 - y) // 10), int((x - x0) // 10)
        if 0 <= i < SIZE and 0 <= j < SIZE:
            grid[i, j] = d if grid[i, j] == 0 else min(grid[i, j], d)
    return grid


def index(a, b):
    with np.errstate(all="ignore"):
        return (a - b) / (a + b)


def rgb(chip):
    v = np.clip((chip[[0, 1, 2]].astype("float32") - OFFSET_DN) / 1800, 0, 1) ** .75
    return (v.transpose(1, 2, 0) * 255).astype("uint8")


def sheet(cid, title, dates, chips, foot, rows):
    ok = [i for i, r in enumerate(rows) if r["clear"] >= .9]
    if len(ok) > 8:
        ok = sorted({ok[round(k * (len(ok) - 1) / 7)] for k in range(8)})
    if not ok:
        ok = list(range(0, len(rows), max(1, len(rows) // 8)))[:8]
    edge = (foot > 0) ^ ndimage.binary_erosion(foot > 0)
    canvas = Image.new("RGB", (4 * 330, 24 + 2 * 350), "white")
    draw = ImageDraw.Draw(canvas)
    draw.text((6, 6), title, fill="black")
    for k, i in enumerate(ok):
        im = rgb(chips[i])
        im[edge] = (255, 60, 60)
        x, y = k % 4 * 330, 24 + k // 4 * 350
        canvas.paste(Image.fromarray(im[48:208, 48:208]).resize((320, 320), Image.LANCZOS), (x, y + 16))
        r = rows[i]
        draw.text((x + 4, y + 2), f"{dates[i]} clr{r['clear']:.0%} ndvi {r['ndvi']} ring {r['ring_ndvi']} nbr {r['nbr']}", fill="black")
    path = DATA / "evidence" / "sheets" / f"{cid}.jpg"
    path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(path, quality=85)


def process(c, items, pool, px):
    cx, cy = TO_UTM(c["lon"], c["lat"])
    x0, y1 = round(cx / 20) * 20 - SIZE * 5, round(cy / 20) * 20 + SIZE * 5
    foot = footprint(px[c["id"]], px["origin"], x0, y1)
    near = [i for i in items if i.bbox[0] <= c["lon"] <= i.bbox[2] and i.bbox[1] <= c["lat"] <= i.bbox[3]]

    def safe(i):
        try:
            return load_chip(i, x0, y1)
        except rasterio.errors.RasterioIOError as exc:
            print("  read failed", i.id, str(exc)[:80])
    got = {}
    for it, chip in zip(near, pool.map(safe, near)):
        if chip is not None:
            got.setdefault(it.properties["datetime"][:10], (it, chip))
    if not got or not foot.any():
        return None
    dates = sorted(got)
    chips = np.stack([got[d][1] for d in dates])
    masks = np.stack([predict_from_array(ch[[0, 1, 3]].astype("float32"))[0] for ch in chips])
    alert = foot > 0
    ring = ndimage.binary_dilation(alert, iterations=60) & ~ndimage.binary_dilation(alert, iterations=10)
    refl = (chips.astype("float32") - OFFSET_DN) / 10000
    ndvi, nbr = index(refl[:, 3], refl[:, 0]), index(refl[:, 4], refl[:, 5])
    base = [k for k, d in enumerate(dates) if d < c["first_date"]] or [0]
    forest = np.nanmax(np.where(masks[base] == 0, ndvi[base], np.nan), axis=0) > .7
    ring &= forest if (ring & forest).sum() > 500 else True
    rows = []
    for k, d in enumerate(dates):
        clr = masks[k] == 0
        med = lambda a, m: round(float(np.nanmedian(a[m])), 3) if m.sum() >= 5 else None
        rows.append({"date": d, "scene": got[d][0].id, "clear": round(float(clr[alert].mean()), 3),
                     "cloud": round(float(np.isin(masks[k], (1, 2))[alert].mean()), 3),
                     "shadow": round(float((masks[k] == 3)[alert].mean()), 3),
                     "ndvi": med(ndvi[k], alert & clr), "ring_ndvi": med(ndvi[k], ring & clr),
                     "nbr": med(nbr[k], alert & clr), "ring_nbr": med(nbr[k], ring & clr),
                     "red": med(refl[k, 0], alert & clr)})
    (CACHE / "chips").mkdir(exist_ok=True)
    np.savez_compressed(CACHE / "chips" / f"{c['id']}.npz", chips=chips, masks=masks, foot=foot, dates=dates, origin=[x0, y1])
    write_json(DATA / "evidence" / f"{c['id']}.json", {**c, "chip_origin_utm": [x0, y1], "series": rows})
    sheet(c["id"], f"{c['id']} {'/'.join(c['pools'])} {c['area_ha']}ha alerts {c['first_date']}..{c['last_date']} "
          f"withdrawn {c['withdrawn_frac']:.0%} fire {c['fire']['hotspots']} water {c['water_m']}m slope {c['terrain']['slope_deg']}",
          dates, chips, foot, rows)
    return rows


def main():
    clusters = json.loads((DATA / "alerts" / "clusters_context.json").read_text())
    cand = pick(clusters)
    only = set(sys.argv[1:])
    if only:
        cand = [c for c in cand if c["id"] in only]
    items = scenes()
    px = np.load(CACHE / "alerts" / "MDD_pixels.npz")
    print(f"{len(cand)} candidates, {len(items)} scenes")
    with ThreadPoolExecutor(24) as pool:
        for c in cand:
            if (DATA / "evidence" / f"{c['id']}.json").exists() and not only:
                continue
            rows = process(c, items, pool, px)
            print(c["id"], c["pools"], "no imagery" if rows is None else
                  f"{len(rows)} dates, {sum(r['clear'] >= .9 for r in rows)} clear", flush=True)


if __name__ == "__main__":
    main()
