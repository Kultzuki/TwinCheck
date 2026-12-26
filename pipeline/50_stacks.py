#!/usr/bin/env python3
"""
50_stacks.py — wide image stacks for the evidence engine.

Twins can sit 5 km away, so each site gets an 11.5 km window: Sentinel-2 at 20 m (Jun–Oct 2025, plus a
2024 seasonal reference), NASA OPERA radar at 30 m (May–Oct 2025) and static layers. Every image keeps
the time it was produced, because a radar image taken in July may not have existed until September.

Sites are the 29 shortlisted cases plus random windows used only to test the engine.
Radar needs the Earthdata token in ~/.config/twincheck/earthdata_token.

Output: data/engine/windows.json, pipeline/cache/static.npz, pipeline/cache/stacks/<site>.npz
"""
from __future__ import annotations

import importlib
import json
import re
import sys
import time
import warnings
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import numpy as np
import planetary_computer as pc
import rasterio
from pyproj import Transformer
from pystac_client import Client
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.warp import reproject
from rasterio.windows import Window
from scipy import ndimage

from common import AOI, CACHE, CFG, DATA, day_number, session, write_json

warnings.filterwarnings("ignore")
context = importlib.import_module("20_context")
E = CFG["engine"]
N20, N30 = E["window_px"], E["window_px"] * 2 // 3
SIZE_M = N20 * 20
S2_BANDS = ["B03", "B04", "B8A", "B12"]
TO_UTM = Transformer.from_crs(4326, AOI["epsg"], always_xy=True).transform
TO_LL = Transformer.from_crs(AOI["epsg"], 4326, always_xy=True).transform
ENV = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MULTIRANGE="YES", GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES",
           GDAL_HTTP_TIMEOUT="40", GDAL_HTTP_CONNECTTIMEOUT="10", GDAL_HTTP_MAX_RETRY="4", GDAL_HTTP_RETRY_DELAY="1",
           CPL_VSIL_CURL_USE_HEAD="NO")
TOKEN = Path.home() / ".config" / "twincheck" / "earthdata_token"
# Both hosts belong to the ASF radar archive and share the application the owner approved. Send the token nowhere else.
TOKEN_HOSTS = {"cumulus.asf.earthdatacloud.nasa.gov", "cumulus.asf.alaska.edu"}
FORWARDING_HOST = "datapool.asf.alaska.edu"
OPERA_NAME = re.compile(r"_T(\d{3})-(\d+)-(IW\d)_(\d{8}T\d{6})Z_(\d{8}T\d{6})Z_(S1.)_30_")


def static_layers():
    """Tree cover, past loss, water history and terrain for the whole area on one 30 m grid."""
    path = CACHE / "static.npz"
    if path.exists():
        return dict(np.load(path))
    dem, tf = context.load_dem()
    gy, gx = np.gradient(dem, 30)
    out = {"dem": dem, "slope": np.rad2deg(np.arctan(np.hypot(gx, gy))).astype("float32"), "origin": [tf.c, tf.f]}
    w, s, e, n = AOI["bbox"]
    h = E["hansen_version"]
    base = f"/vsicurl/https://storage.googleapis.com/earthenginepartners-hansen/{h}/Hansen_{h}_"
    sources = {"treecover": [f"{base}treecover2000_10S_0{t}W.tif" for t in (80, 70)],
               "lossyear": [f"{base}lossyear_10S_0{t}W.tif" for t in (80, 70)]}
    cat = Client.open(CFG["pc_stac"], modifier=pc.sign_inplace)
    sources["water_occ"] = [i.assets["occurrence"].href for i in cat.search(collections=["jrc-gsw"], bbox=AOI["bbox"]).items()]
    for name, hrefs in sources.items():
        grid = np.full(dem.shape, 255, "uint8")
        for href in hrefs:
            with rasterio.Env(**{**ENV, "GDAL_HTTP_TIMEOUT": "300"}), rasterio.open(href) as ds:
                b = ds.bounds
                win = rasterio.windows.from_bounds(max(w - .1, b.left), max(s - .1, b.bottom), min(e + .1, b.right),
                                                   min(n + .1, b.top), ds.transform).round_offsets().round_lengths()
                src = ds.read(1, window=win)
                part = np.full(dem.shape, 255, "uint8")
                reproject(src, part, src_transform=ds.window_transform(win), src_crs=ds.crs, dst_transform=tf,
                          dst_crs=AOI["epsg"], src_nodata=255, dst_nodata=255, resampling=Resampling.nearest)
            grid = np.where(grid == 255, part, grid)
        out[name] = grid
        print("static", name, "missing", round(float((grid == 255).mean()), 4), flush=True)
    np.savez_compressed(path, **out)
    return out


def windows():
    path = DATA / "engine" / "windows.json"
    if path.exists():
        return json.loads(path.read_text())
    out = []
    for c in json.loads((DATA / "shortlist.json").read_text())["cases"]:
        out.append({"id": c["id"], "kind": "case", "lon": c["lon"], "lat": c["lat"]})
    cases = np.array([TO_UTM(c["lon"], c["lat"]) for c in out])
    rng, taken = np.random.default_rng(E["random_seed"]), []
    w, s, e, n = AOI["bbox"]
    while len(taken) < E["random_windows"]:
        lon, lat = rng.uniform(w + .05, e - .05), rng.uniform(s + .05, n - .05)
        xy = np.array(TO_UTM(lon, lat))
        far = np.hypot(*(cases - xy).T).min() >= E["random_min_m_from_cases"]
        if far and all(np.hypot(*(xy - t)) >= SIZE_M for t in taken):
            taken.append(xy)
            out.append({"id": f"RND-{len(taken):02d}", "kind": "random", "lon": round(lon, 6), "lat": round(lat, 6)})
    for site in out:
        x, y = TO_UTM(site["lon"], site["lat"])
        site["origin"] = [round(x / 60) * 60 - SIZE_M // 2, round(y / 60) * 60 + SIZE_M // 2]
    write_json(path, out)
    return out


def boundless(ds, x0, y1, step, n):
    """Read an n-by-n window at `step` metres, padding with zeros outside the image."""
    f = step / ds.res[0]
    col, row = (x0 - ds.transform.c) / ds.res[0], (ds.transform.f - y1) / ds.res[0]
    if col >= ds.width or row >= ds.height or col + n * f <= 0 or row + n * f <= 0:
        return None
    return ds.read(1, window=Window(round(col), round(row), round(n * f), round(n * f)), out_shape=(n, n),
                   boundless=True, fill_value=0, resampling=Resampling.average)


def sentinel2(site, items, pool, *, strict=False):
    from omnicloudmask import predict_from_array
    x0, y1 = site["origin"]
    near = [i for i in items if i.bbox[0] <= site["lon"] + .06 and i.bbox[2] >= site["lon"] - .06
            and i.bbox[1] <= site["lat"] + .06 and i.bbox[3] >= site["lat"] - .06]

    def read(job):
        item, band = job
        for attempt in range(3):
            try:
                with rasterio.Env(**ENV), rasterio.open(pc.sign(item.assets[band].href)) as ds:
                    return boundless(ds, x0, y1, 20, N20)
            except rasterio.errors.RasterioError:
                time.sleep(2 * attempt + 1)
        if strict:
            raise OSError(f"missing {item.id} {band}")
        print("  gave up on", item.id, band, flush=True)

    got = list(pool.map(read, [(i, b) for i in near for b in S2_BANDS]))
    days = {}
    for k, item in enumerate(near):
        bands = got[k * 4:k * 4 + 4]
        if any(b is None for b in bands):
            continue
        chip, day = np.stack(bands).astype("uint16"), item.properties["datetime"][:10]
        known = item.properties["s2:generation_time"][:19] + "Z"
        if day not in days:
            days[day] = [chip, known, [item.id]]
            continue
        have = days[day]
        gap = (have[0] == 0).any(0) & (chip > 0).all(0)
        if gap.any():
            have[0][:, gap] = chip[:, gap]
            have[1] = max(have[1], known)
            have[2].append(item.id)
    dates = [d for d in sorted(days) if (days[d][0] > 0).all(0).mean() > .3]
    if not dates and strict:
        return None
    chips = np.stack([days[d][0] for d in dates])
    masks = np.stack([predict_from_array(c[[1, 0, 2]].astype("float32"))[0] for c in chips]).astype("uint8")
    masks[(chips == 0).any(1)] = 9
    return dates, [days[d][1] for d in dates], ["+".join(days[d][2]) for d in dates], chips, masks


def season_reference(dates, chips, masks):
    """Previous year's greenness per image, and its change from early to late dry season."""
    refl = (chips.astype("float32") - 1000) / 10000
    ndvi = np.where(masks == 0, (refl[:, 2] - refl[:, 1]) / (refl[:, 2] + refl[:, 1]), np.nan)
    early, late = np.array([d[5:] <= "07-31" for d in dates]), np.array([d[5:] >= "09-01" for d in dates])
    change = np.nanmedian(ndvi[late], 0) - np.nanmedian(ndvi[early], 0)
    return {"season_prior": change.astype("float32"), "prior_ndvi": ndvi.astype("float16"), "prior_dates": dates}


def radar_catalogue():
    path = CACHE / "opera_catalogue.json"
    if path.exists():
        return json.loads(path.read_text())
    s, headers, best = session(), {}, {}
    d0, d1 = E["radar_window"]
    while True:
        r = s.get("https://cmr.earthdata.nasa.gov/search/granules.umm_json", headers=headers, timeout=90,
                  params={"short_name": "OPERA_L2_RTC-S1_V1", "bounding_box": ",".join(map(str, AOI["bbox"])),
                          "temporal": f"{d0}T00:00:00Z,{d1}T23:59:59Z", "page_size": 2000})
        r.raise_for_status()
        items = r.json()["items"]
        for g in items:
            name = g["umm"]["GranuleUR"]
            track, burst, swath, seen, made, sat = OPERA_NAME.search(name).groups()
            url = next(u["URL"] for u in g["umm"]["RelatedUrls"] if u["URL"].startswith("https") and u["URL"].endswith("_VH.tif"))
            ring = g["umm"]["SpatialExtent"]["HorizontalSpatialDomain"]["Geometry"]["GPolygons"][0]["Boundary"]["Points"]
            lon, lat = [p["Longitude"] for p in ring], [p["Latitude"] for p in ring]
            key = f"{track}-{burst}-{swath}-{seen}"
            if key not in best or made > best[key]["made"]:
                best[key] = {"track": track, "burst": f"{burst}-{swath}", "seen": seen, "made": made, "sat": sat, "url": url,
                             "bbox": [min(lon), min(lat), max(lon), max(lat)]}
        after = r.headers.get("CMR-Search-After")
        if not items or not after:
            break
        headers = {"CMR-Search-After": after}
    write_json(path, list(best.values()))
    return list(best.values())


class Radar:
    def __init__(self, strict=False):
        self.strict = strict
        self.http = session()
        self.auth = {"Authorization": "Bearer " + TOKEN.read_text().strip()}

    def signed(self, url):
        """Follow archive redirects until they leave the archive; the last address is pre-signed and needs no token."""
        for _ in range(4):
            part = urlsplit(url)
            if part.scheme != "https":
                raise OSError("insecure archive redirect")
            if part.hostname not in TOKEN_HOSTS | {FORWARDING_HOST}:
                return url
            r = self.http.get(url, headers=self.auth if part.hostname in TOKEN_HOSTS else None, allow_redirects=False, timeout=60)
            if r.status_code in (401, 403) or "urs.earthdata.nasa.gov" in r.headers.get("Location", ""):
                raise PermissionError(f"radar archive refused the token (HTTP {r.status_code}, {part.hostname})")
            if "Location" not in r.headers:
                raise OSError(f"no redirect (HTTP {r.status_code})")
            url = urljoin(url, r.headers["Location"])
        raise OSError("too many redirects")

    def read(self, job):
        url, x0, y1 = job
        for attempt in range(4):
            try:
                with rasterio.Env(**ENV), rasterio.open(f"/vsicurl/{self.signed(url)}") as ds:
                    col, row = round((x0 - ds.transform.c) / 30), round((ds.transform.f - y1) / 30)
                    if col >= ds.width or row >= ds.height or col + N30 <= 0 or row + N30 <= 0:
                        return None
                    return ds.read(1, window=Window(col, row, N30, N30), boundless=True, fill_value=ds.nodata)
            except PermissionError:
                raise
            except (rasterio.errors.RasterioError, OSError):
                pass
            time.sleep(2 * attempt + 1)
        if self.strict:
            raise OSError("incomplete radar read")
        print("  gave up on", url.rsplit("/", 1)[-1], flush=True)

    def stacks(self, site, catalogue, pool):
        """One fixed burst per pixel and track, so a pixel's history never switches viewing geometry."""
        x0, y1 = site["origin"]
        half = SIZE_M / 2 / 111000
        by_track = defaultdict(lambda: defaultdict(list))
        for g in catalogue:
            b = g["bbox"]
            if b[0] < site["lon"] + half and b[2] > site["lon"] - half and b[1] < site["lat"] + half and b[3] > site["lat"] - half:
                by_track[g["track"]][g["burst"]].append(g)
        out = {}
        for track, bursts in by_track.items():
            per_burst = []
            for burst, gs in bursts.items():
                gs.sort(key=lambda g: g["seen"])
                mask_urls = [g["url"].replace("_VH.tif", "_mask.tif") for g in (gs[0], gs[-1])]
                masks = [m for m in pool.map(self.read, [(u, x0, y1) for u in mask_urls]) if m is not None]
                if not masks or max((m != 255).mean() for m in masks) < .02:
                    continue
                vh = list(pool.map(self.read, [(g["url"], x0, y1) for g in gs]))
                keep = [k for k, v in enumerate(vh) if v is not None]
                if len(keep) < 8:
                    continue
                cube = np.stack([vh[k] for k in keep]).astype("float32")
                cube[:, np.max(masks, 0) != 0] = np.nan
                cube[cube <= 0] = np.nan
                per_burst.append(([gs[k] for k in keep], cube, np.isfinite(cube).mean(0) >= .8))
            if not per_burst:
                continue
            per_burst.sort(key=lambda b: -b[2].mean())
            days = sorted({g["seen"][:8] for gs, _, _ in per_burst for g in gs})
            merged = np.full((len(days), N30, N30), np.nan, "float32")
            made, free = [""] * len(days), np.ones((N30, N30), bool)
            for gs, cube, good in per_burst:
                take = free & good
                free &= ~take
                if not take.any():
                    continue
                for g, layer in zip(gs, cube):
                    k = days.index(g["seen"][:8])
                    merged[k][take] = layer[take]
                    made[k] = max(made[k], g["made"])
            if free.mean() > .7:
                continue
            iso = lambda t: f"{t[:4]}-{t[4:6]}-{t[6:8]}" + (f"T{t[9:11]}:{t[11:13]}:{t[13:15]}Z" if len(t) > 8 else "")
            ok = [k for k in range(len(days)) if made[k]]
            out[track] = {"vh": merged[ok], "dates": [iso(days[k]) for k in ok], "known": [iso(made[k]) for k in ok]}
        return out


def alert_layers(site, snapshots=None):
    """Alert days on the 20 m grid: earliest day in the period, any older alert, and any high-confidence day."""
    x0, y1 = site["origin"]
    alerts = importlib.import_module("10_alerts")
    out = {}
    lo, hi = day_number("2025-06-01"), day_number(AOI["window"][1])
    corner = [TO_LL(x0 + dx, y1 - dy) for dx in (0, SIZE_M) for dy in (0, SIZE_M)]
    lons, lats = [c[0] for c in corner], [c[1] for c in corner]
    zoom = CFG["alerts"]["zoom"]
    cx0, ry0 = alerts.lonlat_to_tile(min(lons), max(lats), zoom)
    cx1, ry1 = alerts.lonlat_to_tile(max(lons), min(lats), zoom)
    ox, oy = alerts.X0, alerts.Y0
    r0, r1 = max(0, int((ry0 - oy) * 256)), int((ry1 - oy) * 256) + 1
    c0, c1 = max(0, int((cx0 - ox) * 256)), int((cx1 - ox) * 256) + 1
    fresh = np.full((N20, N20), 65535, "uint16")
    sure, old, seen = fresh.copy(), np.zeros((N20, N20), bool), np.zeros((N20, N20), bool)
    for days, high in (SNAPSHOTS if snapshots is None else snapshots).values():
        d, h = days[r0:r1, c0:c1], high[r0:r1, c0:c1]
        rows, cols = np.mgrid[r0:r0 + d.shape[0], c0:c0 + d.shape[1]]
        lon = (ox + (cols + .5) / 256) / 2 ** zoom * 360 - 180
        lat = np.rad2deg(np.arctan(np.sinh(np.pi * (1 - 2 * (oy + (rows + .5) / 256) / 2 ** zoom))))
        x, y = TO_UTM(lon.ravel(), lat.ravel())
        i, j = ((y1 - np.array(y)) // 20).astype(int), ((np.array(x) - x0) // 20).astype(int)
        inside = (i >= 0) & (i < N20) & (j >= 0) & (j < N20)
        i, j, d, h = i[inside], j[inside], d.ravel()[inside], h.ravel()[inside]
        seen[i, j] = True
        now, past = (d >= lo) & (d <= hi), (d > 0) & (d < lo)
        np.minimum.at(fresh, (i[now], j[now]), d[now])
        np.minimum.at(sure, (i[now & h], j[now & h]), d[now & h])
        old[i[past], j[past]] = True
    out.update(alert_day=fresh, alert_high_day=sure, alert_old=old, alert_unknown=~ndimage.binary_closing(seen, iterations=2))
    return out


def distances(site, shapes):
    """Metres to the nearest mapped feature, up to the window edge."""
    x0, y1 = site["origin"]
    tf = from_origin(x0, y1, 20, 20)
    near = [s for s in shapes if s.bounds[0] < x0 + SIZE_M and s.bounds[2] > x0 and s.bounds[1] < y1 and s.bounds[3] > y1 - SIZE_M]
    if not near:
        return np.full((N20, N20), 9999, "float32")
    hit = rasterize(near, (N20, N20), transform=tf, all_touched=True)
    return (ndimage.distance_transform_edt(hit == 0) * 20).astype("float32")


def crop_static(site, static):
    x0, y1 = site["origin"]
    ox, oy = static["origin"]
    xs = ((x0 + 10 + 20 * np.arange(N20) - ox) // 30).astype(int)
    ys = ((oy - (y1 - 10 - 20 * np.arange(N20))) // 30).astype(int)
    return {k: static[k][np.ix_(ys, xs)] for k in ("dem", "slope", "treecover", "lossyear", "water_occ")}


SNAPSHOTS = {}


def main():
    only = set(sys.argv[1:])
    sites = [s for s in windows() if not only or s["id"] in only]
    if only and next(iter(only)).startswith("part="):  # e.g. part=1/3, to run several at once
        k, n = map(int, next(iter(only))[5:].split("/"))
        sites, only = windows()[k - 1::n], set()
    static = static_layers()
    for v in ("version_as_seen", "version_current"):
        d = np.load(DATA / "alerts" / "snapshots" / f"{CFG['alerts'][v]}.npz")
        SNAPSHOTS[CFG["alerts"][v]] = d["days"], d["high"]
    water, roads, _ = context.load_osm()
    cat = Client.open(CFG["pc_stac"])
    find = lambda w: [i for i in cat.search(collections=["sentinel-2-l2a"], bbox=AOI["bbox"], datetime="/".join(w)).items()
                      if "_T19" in i.id and i.properties["eo:cloud_cover"] <= E["max_scene_cloud"]]
    this_year, last_year = find(E["s2_window"]), find(E["prior_window"])
    catalogue, radar = radar_catalogue(), Radar()
    print(f"{len(sites)} sites, {len(this_year)} + {len(last_year)} optical scenes, {len(catalogue)} radar bursts", flush=True)
    (CACHE / "stacks").mkdir(exist_ok=True)
    with ThreadPoolExecutor(6) as pool:
        for site in sites:
            path = CACHE / "stacks" / f"{site['id']}.npz"
            if path.exists() and not only:
                continue
            t = time.time()
            dates, known, scenes, chips, masks = sentinel2(site, this_year, pool)
            pd, _, _, pchips, pmasks = sentinel2(site, last_year, pool)
            layers = {"s2": chips, "s2_mask": masks, "s2_dates": dates, "s2_known": known, "s2_scenes": scenes,
                      **season_reference(pd, pchips, pmasks), "origin": site["origin"],
                      "water_m": distances(site, water), "road_m": distances(site, roads),
                      **alert_layers(site), **crop_static(site, static)}
            tracks = radar.stacks(site, catalogue, pool)
            for track, s in tracks.items():
                layers.update({f"vh_{track}": s["vh"].astype("float32"), f"vh_{track}_dates": s["dates"], f"vh_{track}_known": s["known"]})
            tmp = path.with_suffix(".tmp.npz")
            np.savez_compressed(tmp, **layers)
            tmp.rename(path)
            print(f"{site['id']} optical {len(dates)}+{len(pd)} radar " + " ".join(f"T{k}:{len(s['dates'])}" for k, s in tracks.items())
                  + f" {time.time() - t:.0f}s", flush=True)


if __name__ == "__main__":
    main()
