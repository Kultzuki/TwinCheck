#!/usr/bin/env python3
"""
85_label_pack.py — picture pack and answer sheets for blind labelling.

Case numbers are shuffled and ten undisturbed control patches are mixed in, so nothing in the pack
hints at alert confidence, withdrawal or the engine's reading. Every picture uses the same brightness.

Output: data/labels/pack/ (send this), data/labels/key.json (keep private)
"""
from __future__ import annotations

import csv
import hashlib
import importlib
import json
import shutil
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import planetary_computer as pc
import rasterio
from PIL import Image, ImageDraw, ImageFont
from pystac_client import Client

import engine
import sites
from common import AOI, CACHE, CFG, DATA, ROOT, write_json

stacks = importlib.import_module("50_stacks")
selftest = importlib.import_module("70_selftest")
OUT = DATA / "labels" / "pack"
HALF = 640  # metres from centre to picture edge
SHOW = 420  # pixels per picture
COLUMNS = ["case", "answer", "sure", "first_date_seen", "reason", "note"]
FONT = ImageFont.load_default(size=18)


def choose_dates(site, foot, first):
    """Clearest three dates before the alert and six after, spread through time."""
    clear = np.isfinite(site.ndvi[:, foot]).mean(1)
    r, c = np.nonzero(foot)
    box = np.s_[:, max(0, int(r.mean()) - 32):int(r.mean()) + 32, max(0, int(c.mean()) - 32):int(c.mean()) + 32]
    around = np.isfinite(site.ndvi[box]).mean((1, 2))
    good = [k for k in range(len(site.dates)) if clear[k] >= .9 and around[k] >= .6]
    before, after = [k for k in good if site.dates[k] < first], [k for k in good if site.dates[k] >= first]

    def spread(ks, n):
        return ks if len(ks) <= n else sorted({ks[round(i * (len(ks) - 1) / (n - 1))] for i in range(n)})
    return spread(before, 3), spread(after, 6)


def picture(scene_ids, items, x0, y1):
    n, out = HALF * 2 // 10, None
    for sid in scene_ids.split("+"):
        bands = []
        for band in ("B04", "B03", "B02"):
            for attempt in range(4):
                try:
                    with rasterio.Env(**stacks.ENV), rasterio.open(pc.sign(items[sid].assets[band].href)) as ds:
                        bands.append(stacks.boundless(ds, x0, y1, 10, n))
                    break
                except rasterio.errors.RasterioError:
                    time.sleep(2 * attempt + 1)
            else:
                raise RuntimeError(f"could not read {sid} {band}")
        if any(b is None for b in bands):
            continue
        a = np.stack(bands, -1).astype("float32")
        out = a if out is None else np.where(out == 0, a, out)
    v = np.clip((out - 1000) / 1800, 0, 1) ** .75
    return Image.fromarray((v * 255).astype("uint8")).resize((SHOW, SHOW), Image.LANCZOS)


def draw_outline(draw, foot, origin, x0, y1):
    scale = SHOW / (HALF * 2)
    pad = np.pad(foot, 1)
    for i, j in zip(*np.nonzero(foot)):
        x, y = (origin[0] + j * 20 - x0) * scale, (y1 - origin[1] + i * 20) * scale
        s = 20 * scale
        for hidden, line in ((pad[i, j + 1], (x, y, x + s, y)), (pad[i + 2, j + 1], (x, y + s, x + s, y + s)),
                             (pad[i + 1, j], (x, y, x, y + s)), (pad[i + 1, j + 2], (x + s, y, x + s, y + s))):
            if not hidden:
                draw.line(line, fill=(255, 40, 40), width=2)


def sheet(name, site, foot, first, items, pool):
    before, after = choose_dates(site, foot, first)
    r, c = np.nonzero(foot)
    origin = site.layers["origin"]
    x0 = round((origin[0] + (c.min() + c.max() + 1) * 10 - HALF) / 10) * 10
    y1 = round((origin[1] - (r.min() + r.max() + 1) * 10 + HALF) / 10) * 10
    ks = before + after
    signature = json.dumps([name, first, x0, y1, r.tolist(), c.tolist(),
                            [str(site.layers["scenes"][k]) for k in ks], SHOW, HALF])
    cache = CACHE / "label_sheets" / (hashlib.sha256(signature.encode()).hexdigest() + ".jpg")
    dest = OUT / "pictures" / f"{name}.jpg"
    if cache.exists():
        shutil.copyfile(cache, dest)
        return [site.dates[k] for k in ks]
    shots = list(pool.map(lambda k: picture(str(site.layers["scenes"][k]), items, x0, y1), ks))
    canvas = Image.new("RGB", (3 * (SHOW + 12) + 12, 48 + 3 * (SHOW + 40)), "white")
    draw = ImageDraw.Draw(canvas)
    draw.text((12, 12), f"{name}     alert date {first}     each picture is 1.28 km wide", fill="black", font=FONT)
    slots = [(0, i) for i in range(len(before))] + [(1 + i // 3, i % 3) for i in range(len(after))]
    for (row, col), k, im in zip(slots, ks, shots):
        draw_outline(ImageDraw.Draw(im), foot, origin, x0, y1)
        x, y = 12 + col * (SHOW + 12), 48 + row * (SHOW + 40)
        draw.text((x, y + 6), f"{'BEFORE' if row == 0 else 'AFTER'}   {site.dates[k]}", fill="black", font=FONT)
        canvas.paste(im, (x, y + 30))
    if not before:
        draw.text((12, 60), "No clear picture before the alert", fill="black", font=FONT)
    if not after:
        draw.text((12, 60 + SHOW + 40), "No clear picture after the alert", fill="black", font=FONT)
    cache.parent.mkdir(parents=True, exist_ok=True)
    tmp = cache.with_suffix(".tmp.jpg")
    canvas.save(tmp, quality=90)
    tmp.replace(cache)
    shutil.copyfile(cache, dest)
    return [site.dates[k] for k in ks]


def load(site_id):
    path = CACHE / "stacks" / f"{site_id}.npz"
    site = engine.load_site(path)
    with np.load(path) as z:
        site.layers["scenes"] = z["s2_scenes"]
    return site


def main():
    key = DATA / "labels" / "key.json"
    if key.exists() and "--redo" not in sys.argv:
        sys.exit("The pack is already made. Use --redo only if nobody has started labelling.")
    cases = json.loads((DATA / "labels" / "selection.json").read_text())["cases"]
    missing = sorted({c["site"] for c in cases if not (CACHE / "stacks" / f"{c['site']}.npz").exists()})
    if missing and "--wait" not in sys.argv:
        sys.exit(f"still waiting for downloads: {missing}")
    rng = np.random.default_rng(CFG["engine"]["random_seed"] + 2)
    by_site = {}
    for c in cases:
        by_site.setdefault(c["site"], []).append(c)
    control_sites = set(rng.choice(sorted(by_site), CFG["labels"]["controls"], replace=False))
    order = [f"CASE-{i:02d}" for i in rng.permutation(len(cases) + len(control_sites)) + 1]
    if any(OUT.glob("answers*.csv")):
        sys.exit("Preserve existing answer sheets in a separate folder before rebuilding.")
    (OUT / "pictures").mkdir(parents=True, exist_ok=True)
    cat = Client.open(CFG["pc_stac"])
    items = {i.id: i for i in cat.search(collections=["sentinel-2-l2a"], bbox=AOI["bbox"], datetime="/".join(CFG["engine"]["s2_window"])).items()}
    names = {s: [order.pop() for _ in range(len(m) + int(s in control_sites))] for s, m in by_site.items()}
    rows = []
    retries = {}
    with ThreadPoolExecutor(3) as pool:
        pending = list(by_site)
        while pending:
            sid = next((s for s in pending if (CACHE / "stacks" / f"{s}.npz").exists()), None)
            if sid is None:
                time.sleep(30)
                continue
            pending.remove(sid)
            members = by_site[sid]
            site = load(sid)
            jobs = []
            for c in members:
                days = sites.outline_days(c["cluster"], site.layers["origin"], site.ndvi.shape[1])
                jobs.append((c, days > 0, c["first_date"]))
            if sid in control_sites:
                sites.add_fire_layer(site, CFG["engine"]["twins"]["fire_m"])
                shapes = []
                for _, f, _ in jobs:
                    r, q = np.nonzero(f)
                    shapes.append(f[r.min():r.max() + 1, q.min():q.max() + 1])
                foot, first, _ = selftest.pretend_alerts(site, shapes, [c["first_date"] for c in members],
                    np.random.default_rng(CFG["engine"]["random_seed"] + 3 + sorted(by_site).index(sid)))[0]
                jobs.append(({"cluster": None, "site": sid, "group": "control", "first_date": first}, foot, first))
            for name, (c, foot, first) in zip(names[sid], jobs, strict=True):
                if any(row["case"] == name for row in rows):
                    continue
                try:
                    shown = sheet(name, site, foot, first, items, pool)
                except (RuntimeError, OSError) as exc:
                    retries[name] = retries.get(name, 0) + 1
                    if retries[name] > 6:
                        raise
                    print(name, "retrying later", type(exc).__name__, flush=True)
                    pending.append(sid)
                    time.sleep(min(120, 5 * 2 ** retries[name]))
                    break
                rows.append({"case": name, **c, "cells": np.argwhere(foot).tolist(), "dates_shown": shown})
                print(name, len(shown), "pictures", flush=True)
    rows.sort(key=lambda r: r["case"])

    for who in ("labeller_1", "labeller_2"):
        with (OUT / f"answers_{who}.csv").open("w", newline="") as f:
            w = csv.writer(f)
            w.writerow(COLUMNS)
            w.writerows([r["case"], "", "", "", "", ""] for r in rows)
    shutil.copy(ROOT / "docs" / "LABELLING_GUIDE.md", OUT / "START_HERE.md")
    write_json(key, {"note": "Private until both labellers finish.", "cases": rows})
    print(len(rows), "cases in", OUT)


if __name__ == "__main__":
    main()
