"""Alert outlines and fire hotspots placed on a site's 20 m grid."""
from __future__ import annotations

import functools
import importlib
from datetime import date

import numpy as np

from common import CFG, DATA, CACHE, day_iso, day_number, tile_to_lonlat

context = importlib.import_module("20_context")
MIN_PIXELS = 3  # alert pixels are about 9 m, so 3 fill roughly half of a 20 m cell


@functools.cache
def alert_pixels():
    return np.load(CACHE / "alerts" / "MDD_pixels.npz")


@functools.cache
def hotspots():
    pts, days = context.load_fires()
    return pts, np.array([day_number(date.fromordinal(int(d)).isoformat()) for d in days])


@functools.cache
def original_snapshot():
    version = CFG["alerts"]["version_as_seen"]
    with np.load(DATA / "alerts" / "snapshots" / f"{version}.npz") as z:
        return {version: (z["days"], z["high"])}


def prepare_replay(site):
    # Cached stacks combine both archive versions. Keep later revisions out of matching.
    stacks = importlib.import_module("50_stacks")
    site.layers.update(stacks.alert_layers(site.layers, original_snapshot()))
    add_fire_layer(site, CFG["engine"]["twins"]["fire_m"])


def outline_days(cid, origin, n, *, original=False):
    """Day on which each cell became mostly alerted (0 = never)."""
    px, (x0, y1) = alert_pixels(), origin
    ox, oy, z = (int(v) for v in px["origin"])
    cells = {}
    pixels = px[cid]
    if original:
        days, _ = next(iter(original_snapshot().values()))
        pixels = pixels[:, days[pixels[0], pixels[1]] == pixels[2]]
    for r, c, d, _ in pixels.T:
        x, y = context.TO_UTM(*tile_to_lonlat(ox + (c + .5) / 256, oy + (r + .5) / 256, z))
        cells.setdefault((int((y1 - y) // 20), int((x - x0) // 20)), []).append(int(d))
    out = np.zeros((n, n), "uint16")
    for (i, j), d in cells.items():
        if len(d) >= MIN_PIXELS and 0 <= i < n and 0 <= j < n:
            out[i, j] = sorted(d)[MIN_PIXELS - 1]
    return out


def fires_near(mask, origin, radius):
    rows, cols = np.nonzero(mask)
    x, y = origin[0] + cols * 20 + 10, origin[1] - rows * 20 - 10
    pts, days = hotspots()
    near = (np.abs(pts[:, 0] - x.mean()) < 8000) & (np.abs(pts[:, 1] - y.mean()) < 8000)
    return sorted(day_iso(d) for p, d in zip(pts[near], days[near]) if np.hypot(x - p[0], y - p[1]).min() <= radius)


def add_fire_layer(site, radius):
    """Earliest hotspot day within `radius` of each cell since June."""
    n, (x0, y1) = site.ndvi.shape[1], site.layers["origin"]
    layer = np.full((n, n), 65535, "uint16")
    pts, days = hotspots()
    reach = int(radius // 20)
    yy, xx = np.mgrid[-reach:reach + 1, -reach:reach + 1]
    disk = np.hypot(yy, xx) * 20 <= radius
    for (x, y), d in zip(pts, days):
        i, j = int((y1 - y) // 20), int((x - x0) // 20)
        if d < day_number("2025-06-01") or not (-reach < i < n + reach and -reach < j < n + reach):
            continue
        a, b = slice(max(0, i - reach), min(n, i + reach + 1)), slice(max(0, j - reach), min(n, j + reach + 1))
        part = disk[a.start - i + reach:a.stop - i + reach, b.start - j + reach:b.stop - j + reach]
        layer[a, b][part] = np.minimum(layer[a, b][part], d)
    site.layers["fire_day"] = layer
