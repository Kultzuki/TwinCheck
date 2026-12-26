#!/usr/bin/env python3
"""
80_label_select.py — choose the blind-label cases and freeze them before the engine sees them.

Random windows hold few low-confidence alerts, where most false alarms are expected, so extra windows
are added where unseen low-confidence clusters are densest. The set is deliberately enriched with hard
cases: results must be reported per confidence group, never as an overall rate for all alerts.

Output: adds kind "label" windows to data/engine/windows.json; data/labels/selection.json (keep private)
"""
from __future__ import annotations

import json
import sys

import numpy as np
from pyproj import Transformer

from common import CFG, DATA, write_json

L = CFG["labels"]
NEAR = .035  # degrees, about 3.8 km, so twins still fit in the window


def group(c):
    return "low" if c["high_conf_frac"] < .2 else "mixed" if c["high_conf_frac"] < .8 else "high"


def near(c, w):
    return abs(c["lon"] - w["lon"]) < NEAR and abs(c["lat"] - w["lat"]) < NEAR


def main():
    out = DATA / "labels" / "selection.json"
    if out.exists():
        sys.exit(f"{out} is frozen; delete it only if nobody has started labelling")
    path = DATA / "engine" / "windows.json"
    windows = json.loads(path.read_text())
    seen = {p.stem for p in (DATA / "evidence").glob("*.json")}
    cases = [w for w in windows if w["kind"] == "case"]
    pool = [dict(c, group=group(c)) for c in json.loads((DATA / "alerts" / "clusters_context.json").read_text())
            if c["id"] not in seen and .5 <= c["area_ha"] <= 15 and not any(near(c, w) for w in cases)]
    sites = [w for w in windows if w["kind"] == "random"]
    half = CFG["engine"]["window_px"] * 10
    to_utm = Transformer.from_crs(4326, 32719, always_xy=True).transform
    for k in range(1, L["extra_windows"] + 1):
        left = [c for c in pool if c["group"] == "low" and not any(near(c, w) for w in sites)]
        if not left:
            break
        best = max(left, key=lambda c: sum(near(o, c) for o in left))
        x, y = to_utm(best["lon"], best["lat"])
        w = {"id": f"LAB-{k:02d}", "kind": "label", "lon": best["lon"], "lat": best["lat"],
             "origin": [round(x / 60) * 60 - half, round(y / 60) * 60 + half]}
        windows.append(w)
        sites.append(w)
    rng = np.random.default_rng(CFG["engine"]["random_seed"] + 1)
    chosen = []
    for name, want in L["per_group"].items():
        members = [(c, next((w["id"] for w in sites if near(c, w)), None)) for c in pool if c["group"] == name]
        members = [members[i] for i in rng.permutation(len(members)) if members[i][1]]
        per_site = {}
        for c, site in members:
            if sum(x["group"] == name for x in chosen) == want:
                break
            if per_site.get(site, 0) < L["max_per_window"][name]:
                per_site[site] = per_site.get(site, 0) + 1
                chosen.append({"cluster": c["id"], "site": site, "group": name, "first_date": c["first_date"], "area_ha": c["area_ha"]})
    print({g: sum(x["group"] == g for x in chosen) for g in L["per_group"]}, "from", len({x["site"] for x in chosen}), "windows;",
          sum(w["kind"] == "label" for w in windows), "extra windows")
    if "--dry-run" not in sys.argv:
        write_json(path, windows)
        write_json(out, {"note": "Do not show to labellers.", "cases": chosen})


if __name__ == "__main__":
    main()
