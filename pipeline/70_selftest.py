#!/usr/bin/env python3
"""
70_selftest.py — does the engine stay quiet on undisturbed forest?

Pretend alerts, with outlines and dates borrowed from real ones, are dropped on forest that has no
high-confidence alert and no mapped loss. The engine should not report loss there. For balance it is
also run on real high-confidence alerts, where it should usually report loss.

Cutoffs may be adjusted using the case windows only. Random windows are the held-out result.
High-confidence alerts are the provider's opinion, not ground truth: this is agreement, not accuracy.

Usage: 70_selftest.py case|random      Output: data/engine/selftest_<kind>.json
"""
from __future__ import annotations

import hashlib
import json
import sys
from collections import Counter
from datetime import date, timedelta

import numpy as np

import engine
import sites
from common import AOI, CACHE, CFG, DATA, ROOT, day_iso, day_number, write_json

E, C = CFG["engine"], CFG["engine"]["cutoffs"]
PER_SITE = 20
LOSS = ("loss_supported", "possible_loss")


def pretend_alerts(site, shapes, dates, rng):
    n = site.ndvi.shape[1]
    never = engine.blocked(site.layers, AOI["window"][1])
    out, taken = [], np.zeros((n, n), bool)
    for _ in range(4000):
        if len(out) == PER_SITE:
            break
        shape = shapes[rng.integers(len(shapes))]
        if max(shape.shape) > 60:
            continue
        i, j = rng.integers(n // 5, 4 * n // 5, 2)
        foot = np.zeros((n, n), bool)
        foot[i:i + shape.shape[0], j:j + shape.shape[1]] = shape
        first = dates[rng.integers(len(dates))]
        if (never & foot).any() or (taken & foot).any() or engine.forest_part(site, foot, first).sum() < .8 * foot.sum():
            continue
        taken |= foot
        out.append((foot, first, bool((site.layers["alert_day"][foot] != engine.NO_ALERT).any())))
    return out


def summary(result):
    checks = result["checks"]
    last = next((r for r in reversed(result["optical"]) if "gap" in r), {})
    return {"reading": result["reading"], "twins": len(result["twins"]), "optical": {k: last.get(k) for k in ("gap", "z", "nbr_z", "lost_share")},
            "optical_flags": sum(map(engine.optical_flag, result["optical"])), "judged": sum("gap" in r for r in result["optical"]),
            "radar": [[r["track"], r["gap_db"], r["z"]] for r in checks["radar"]["tracks"] if "gap_db" in r]}


def report(rows, kind):
    for days in ("14", "30", "end"):
        sel = [r[days] for r in rows if r["type"] == kind]
        count, n = Counter(s["reading"] for s in sel), max(1, len(sel))
        print(f"  {kind:8} {days:>3} n={len(sel)} " + ", ".join(f"{k} {v} ({v / n:.1%})" for k, v in count.most_common()), flush=True)


def main():
    if sys.argv[1:] not in (["case"], ["random"]):
        sys.exit("Expected case or random")
    kind = sys.argv[1]
    sources = ["engine.py", "sites.py", "50_stacks.py", "70_selftest.py", "config.json"]
    hashes = {name: hashlib.sha256((ROOT / "pipeline" / name).read_bytes()).hexdigest() for name in sources}
    rng = np.random.default_rng(E["random_seed"])
    windows = [w for w in json.loads((DATA / "engine" / "windows.json").read_text()) if w["kind"] == kind]
    missing = [w["id"] for w in windows if not (CACHE / "stacks" / (w["id"] + ".npz")).exists()]
    if missing or not windows or (kind == "random" and len(windows) != E["random_windows"]):
        sys.exit(f"Incomplete {kind} sample. Missing stacks: {missing}")
    selection_path = DATA / "labels" / "selection.json"
    if not selection_path.exists():
        sys.exit(
            f"Missing private blind-label selection file: {selection_path}\n"
            "Self-test regeneration excludes blind-label clusters to prevent leakage. "
            "See README.md (Private evaluation workflow) for prerequisites."
        )
    clusters = json.loads((DATA / "alerts" / "clusters.json").read_text())
    # Never reuse a cluster that was looked at while hunting for cases or set aside for labelling.
    seen = {p.stem for p in (DATA / "evidence").glob("*.json")}
    seen |= {c["cluster"] for c in json.loads(selection_path.read_text())["cases"]}  # kept for people
    rows, used = [], set()
    end = AOI["window"][1]
    for w in windows:
        path = CACHE / "stacks" / f"{w['id']}.npz"
        site = engine.load_site(path)
        sites.prepare_replay(site)
        size = site.ndvi.shape[1]
        near = [c for c in clusters if abs(c["lon"] - w["lon"]) < .035 and abs(c["lat"] - w["lat"]) < .035 and c["area_ha"] <= 15]
        shapes, dates, real = [], [], []
        for c in near:
            if c["id"] in seen:
                continue
            outline = sites.outline_days(c["id"], w["origin"], size, original=True)
            days = outline > 0
            if days.sum() < 8:
                continue
            r, q = np.nonzero(days)
            shapes.append(days[r.min():r.max() + 1, q.min():q.max() + 1])
            dates.append(day_iso(outline[days].min()))
            if c["high_conf_frac"] >= .9 and c["withdrawn_frac"] < .1 and c["id"] not in seen | used:
                real.append((c["id"], outline, dates[-1]))
        if not shapes:
            shapes, dates = [np.ones((4, 5), bool), np.ones((3, 9), bool)], ["2025-08-10", "2025-09-05"]
        jobs = [("pretend", None, f, d, a) for f, d, a in pretend_alerts(site, shapes, dates, rng)]
        jobs += [("real", *real[k][:2], real[k][2], True) for k in rng.permutation(len(real))[:PER_SITE // 2]]
        for what, cid, foot, first, alerted in jobs:
            used.add(cid)
            # `foot` is boolean for pretend controls and uint16 acquisition-day grid for real alerts;
            # count occupied cells rather than summing day numbers.
            row = {"site": w["id"], "type": what, "cluster": cid, "first_date": first,
                   "ha": round(float(np.count_nonzero(foot > 0)) * .04, 2), "low_conf_alert_inside": alerted}
            if what == "pretend":
                row["at"] = [int(v[0]) for v in np.nonzero(foot)]
            chosen = {}
            for name, wait in (("14", 14), ("30", 30), ("end", 999)):
                day = min(end, (date.fromisoformat(first) + timedelta(wait)).isoformat())
                active = foot if what == "pretend" else (foot > 0) & (foot <= day_number(day))
                size_now = int(active.sum())
                if size_now not in chosen:
                    forest = engine.forest_part(site, active, first)
                    chosen[size_now] = engine.select_twins(site, forest, first) if forest.sum() >= C["min_cells"] else []
                row[name] = summary(engine.assess(site, active, first, day, twins=chosen[size_now]))
            rows.append(row)
        print(w["id"], Counter(r["type"] for r in rows if r["site"] == w["id"]), "loss read on pretend:",
              sum(r["end"]["reading"] in LOSS for r in rows if r["site"] == w["id"] and r["type"] == "pretend"), flush=True)
    write_json(DATA / "engine" / f"selftest_{kind}.json", {"sources": hashes, "windows": [w["id"] for w in windows], "cutoffs": C, "radar": E["radar"], "twins": E["twins"], "rows": rows})
    for what in ("pretend", "real"):
        report(rows, what)


if __name__ == "__main__":
    main()
