#!/usr/bin/env python3
"""
20_context.py — fire, water, road, protected-area and terrain context for every cluster.

Sources: FIRMS yearly country archives (keyless), OpenStreetMap (ODbL), Copernicus DEM GLO-30.
Shadow uses sun position at the Sentinel-2 overpass: self-shadow from cos(i), cast shadow by
ray-marching the DEM towards the sun.

Output: data/alerts/clusters_context.json
"""
from __future__ import annotations

import csv
import json
from datetime import date

import numpy as np
import planetary_computer as pc
import pvlib
import rasterio
from pyproj import Transformer
from pystac_client import Client
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.warp import reproject
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize, transform, unary_union
from shapely.strtree import STRtree

from common import AOI, CACHE, CFG, DATA, session, write_json

EPSG = AOI["epsg"]
TO_UTM = Transformer.from_crs(4326, EPSG, always_xy=True).transform
OVERPASS_UTC = "15:00"
FIRE_RADIUS_M, FIRE_DAYS = 750, 14


def load_osm():
    path = CACHE / "osm.json"
    if not path.exists():
        w, s, e, n = AOI["bbox"]
        b = f"({s},{w},{n},{e})"
        q = (f'[out:json][timeout:180];(relation["boundary"="protected_area"]{b};way["waterway"~"river|riverbank"]{b};'
             f'way["natural"="water"]{b};relation["natural"="water"]{b};'
             f'way["highway"~"trunk|primary|secondary|tertiary|unclassified|track"]{b};);out geom;')
        r = session().post(CFG["overpass_api"], data={"data": q}, timeout=240)
        r.raise_for_status()
        path.write_text(r.text)
    water, roads, parks = [], [], []
    for el in json.loads(path.read_text())["elements"]:
        t = el["tags"]
        if el["type"] == "way":
            pts = [TO_UTM(p["lon"], p["lat"]) for p in el["geometry"]]
            if len(pts) < 2:
                continue
            closed = pts[0] == pts[-1] and len(pts) > 3
            if "highway" in t:
                roads.append(LineString(pts))
            else:
                water.append(Polygon(pts).buffer(0) if closed else LineString(pts))
            continue
        rings = {"outer": [], "inner": []}
        for m in el.get("members", []):
            if m["type"] == "way" and len(m.get("geometry") or []) > 1:
                rings["inner" if m["role"] == "inner" else "outer"].append(
                    LineString([TO_UTM(p["lon"], p["lat"]) for p in m["geometry"]]))
        area = unary_union(list(polygonize(unary_union(rings["outer"])))) if rings["outer"] else Polygon()
        if rings["inner"]:
            area = area.difference(unary_union(list(polygonize(unary_union(rings["inner"])))))
        if area.is_empty:
            continue
        if t.get("boundary") == "protected_area":
            parks.append((t.get("name", "unnamed"), area))
        else:
            water.append(area)
    return water, roads, parks


def load_fires():
    w, s, e, n = AOI["bbox"]
    pts, days = [], []
    for src in CFG["firms_archives"]:
        year = AOI["window"][0][:4]
        path = CACHE / f"firms_{src}_{year}.csv"
        if not path.exists():
            r = session().get(CFG["firms_archive_url"].format(source=src, year=year), timeout=240)
            r.raise_for_status()
            path.write_text(r.text)
        for row in csv.DictReader(path.open()):
            lon, lat = float(row["longitude"]), float(row["latitude"])
            low = row["confidence"] in ("l", "low") or (row["confidence"].isdigit() and int(row["confidence"]) < 30)
            if w - .02 <= lon <= e + .02 and s - .02 <= lat <= n + .02 and not low:
                pts.append(TO_UTM(lon, lat))
                days.append(date.fromisoformat(row["acq_date"]).toordinal())
    return np.array(pts), np.array(days)


def load_dem():
    w, s, e, n = AOI["bbox"]
    x0, y0 = TO_UTM(w - .08, s - .08)
    x1, y1 = TO_UTM(e + .08, n + .08)
    x0, y1 = int(x0 // 30 * 30), int(y1 // 30 * 30)
    shape = (int((y1 - y0) // 30), int((x1 - x0) // 30))
    tf = from_origin(x0, y1, 30, 30)
    dem = np.full(shape, np.nan, "float32")
    cat = Client.open(CFG["pc_stac"], modifier=pc.sign_inplace)
    for it in cat.search(collections=["cop-dem-glo-30"], bbox=[w - .08, s - .08, e + .08, n + .08]).items():
        with rasterio.open(it.assets["data"].href) as ds:
            part = np.full(shape, np.nan, "float32")
            reproject(rasterio.band(ds, 1), part, dst_transform=tf, dst_crs=EPSG, dst_nodata=np.nan,
                      resampling=Resampling.bilinear)
        dem = np.where(np.isnan(dem), part, dem)
    return dem, tf


def shadow(dem, slope, aspect, day):
    lon, lat = (AOI["bbox"][0] + AOI["bbox"][2]) / 2, (AOI["bbox"][1] + AOI["bbox"][3]) / 2
    sun = pvlib.solarposition.get_solarposition(f"{day} {OVERPASS_UTC}+00:00", lat, lon).iloc[0]
    zen, az, elev = np.deg2rad(sun["zenith"]), np.deg2rad(sun["azimuth"]), np.deg2rad(sun["elevation"])
    cos_i = np.cos(zen) * np.cos(slope) + np.sin(zen) * np.sin(slope) * np.cos(az - aspect)
    cast = np.zeros(dem.shape, bool)
    h, w = dem.shape
    top = np.nanmax(dem) - np.nanmin(dem)
    for k in range(1, int(min(6000, top / np.tan(elev)) // 30) + 1):
        dr, dc = int(round(-np.cos(az) * k)), int(round(np.sin(az) * k))
        rs, cs = slice(max(0, -dr), min(h, h - dr)), slice(max(0, -dc), min(w, w - dc))
        rt, ct = slice(rs.start + dr, rs.stop + dr), slice(cs.start + dc, cs.stop + dc)
        cast[rs, cs] |= dem[rt, ct] - dem[rs, cs] > np.tan(elev) * k * 30
    return cos_i, cast, round(float(sun["elevation"]), 1)


def main():
    clusters = json.loads((DATA / "alerts" / "clusters.json").read_text())
    water, roads, parks = load_osm()
    water_t, road_t = STRtree(water), STRtree(roads)
    fires, fire_days = load_fires()
    dem, tf = load_dem()
    gy, gx = np.gradient(dem, 30)
    slope, aspect = np.arctan(np.hypot(gx, gy)), np.arctan2(-gx, gy)
    sun = {d: shadow(dem, slope, aspect, d) for d in ("2025-08-03", "2025-09-10")}
    print(f"osm water={len(water)} roads={len(roads)} parks={len(parks)} | fires={len(fires)} | "
          f"dem {np.nanmin(dem):.0f}-{np.nanmax(dem):.0f} m, slope>25: {np.nanmean(slope > np.deg2rad(25)):.2%} | "
          + ", ".join(f"{d}: sun {v[2]} deg, cast shadow {v[1].mean():.3%}" for d, v in sun.items()))

    for c in clusters:
        x, y = TO_UTM(c["lon"], c["lat"])
        pt = Point(x, y)
        x0, y0 = TO_UTM(c["bbox"][0], c["bbox"][1])
        x1, y1 = TO_UTM(c["bbox"][2], c["bbox"][3])
        near = np.hypot(np.clip(fires[:, 0], x0, x1) - fires[:, 0], np.clip(fires[:, 1], y0, y1) - fires[:, 1]) <= FIRE_RADIUS_M
        first, last = (date.fromisoformat(c[k]).toordinal() for k in ("first_date", "last_date"))
        hit = near & (fire_days >= first - FIRE_DAYS) & (fire_days <= last + FIRE_DAYS)
        r0, c0 = (int(v) for v in rasterio.transform.rowcol(tf, min(x0, x1), max(y0, y1)))
        r1, c1 = (int(v) for v in rasterio.transform.rowcol(tf, max(x0, x1), min(y0, y1)))
        win = np.s_[max(r0, 0):r1 + 1, max(c0, 0):c1 + 1]
        c["fire"] = {"hotspots": int(hit.sum()),
                     "first": date.fromordinal(int(fire_days[hit].min())).isoformat() if hit.any() else None}
        c["water_m"] = round(pt.distance(water[water_t.nearest(pt)]))
        c["road_m"] = round(pt.distance(roads[road_t.nearest(pt)]))
        c["protected"] = [n for n, g in parks if g.contains(pt)]
        c["terrain"] = {"elev_m": round(float(np.nanmedian(dem[win]))),
                        "slope_deg": round(float(np.rad2deg(np.nanmedian(slope[win]))), 1),
                        **{f"shade_{d}": {"cos_i": round(float(np.nanmedian(v[0][win])), 2),
                                          "cast_frac": round(float(v[1][win].mean()), 2)} for d, v in sun.items()}}
    write_json(DATA / "alerts" / "clusters_context.json", clusters)
    a = lambda f: sum(map(f, clusters))
    print("fire", a(lambda c: c["fire"]["hotspots"] > 0), "| <60m water", a(lambda c: c["water_m"] < 60),
          "| slope>20", a(lambda c: c["terrain"]["slope_deg"] > 20),
          "| in Tambopata", a(lambda c: "Reserva Nacional Tambopata" in c["protected"]),
          "| in Amarakaeri", a(lambda c: "Reserva Comunal Amarakaeri" in c["protected"]))
    print("mostly withdrawn:")
    for c in clusters:
        if c["withdrawn_frac"] >= .8:
            print(c["id"], c["area_ha"], c["first_date"], c["last_date"], "fire", c["fire"]["hotspots"], "water", c["water_m"],
                  "slope", c["terrain"]["slope_deg"], "cos", c["terrain"]["shade_2025-08-03"]["cos_i"], c["compactness"], c["lon"], c["lat"])


if __name__ == "__main__":
    main()
