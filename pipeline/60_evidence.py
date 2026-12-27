#!/usr/bin/env python3
"""
60_evidence.py — run the evidence engine on each shortlisted case, day by day.

The outline only contains cells alerted by the day being judged, and twins are chosen again whenever it
grows, so an August reading never uses September information. Alert dates stand in for publication
dates, which the provider does not archive; real publication can be a few days later.

Output: data/engine/cases/<id>.json with every day on which the evidence or the reading changed.
"""
from __future__ import annotations

import hashlib
import json
import sys

import engine
import sites
from common import AOI, CACHE, CFG, DATA, day_iso, day_number, write_json

C = CFG["engine"]["cutoffs"]
T = CFG["engine"]["twins"]


def timeline(site, days, first_date, end):
    last_day = day_number(end)
    grow = sorted({int(d) for d in days[days > 0] if d <= last_day})
    grow_dates = [day_iso(d) for d in grow]
    events = set(grow_dates) | {k[:10] for k in site.known}
    events |= {k[:10] for r in site.radar.values() for k in r["known"]} | {end}
    fires_all = sites.fires_near(days > 0, site.layers["origin"], C["fire_radius_m"])
    events |= set(fires_all)
    out, chosen, outline_twins = [], {}, {}
    for as_of in sorted(e for e in events if first_date <= e <= end):
        n = day_number(as_of)
        foot = (days > 0) & (days <= n)
        if not foot.any():
            continue
        valid_outline_dates = [od for od in grow_dates if od <= as_of]
        outline_date = valid_outline_dates[-1] if valid_outline_dates else first_date
        size = int(foot.sum())
        if size not in chosen:
            forest = engine.forest_part(site, foot, first_date)
            chosen[size] = engine.select_twins(site, forest, first_date) if forest.sum() >= C["min_cells"] else []
        if outline_date not in outline_twins:
            outline_twins[outline_date] = [{k: v for k, v in t.items() if k != "disturbed_day"} for t in chosen[size]]
        fires = sites.fires_near(foot, site.layers["origin"], C["fire_radius_m"]) if fires_all else []
        res = engine.assess(site, foot, first_date, as_of, fires, chosen[size])
        res["outline_date"] = outline_date
        out.append(res)
    return out, outline_twins


def slim(step):
    rows = step.get("optical") or []
    clear_rows = [r for r in rows if r.get("clear", 0) >= T["min_clear"]]
    judged_rows = [r for r in rows if "gap" in r and r.get("twins", 0) >= T["min_twins"]]
    out = {k: v for k, v in step.items() if k not in ("twins",)}
    out["optical_count"] = len(rows)
    out["last_optical"] = rows[-1] if rows else None
    out["last_clear_optical"] = clear_rows[-1] if clear_rows else None
    out["last_judged_optical"] = judged_rows[-1] if judged_rows else None
    return out


def stack_digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()[:16]


def main(argv=None):
    args = sys.argv[1:] if argv is None else list(argv)
    only = set(args)
    shortlist_cases = json.loads((DATA / "shortlist.json").read_text())["cases"]
    known_ids = {c["id"] for c in shortlist_cases}
    unknown = sorted(only - known_ids)
    if unknown:
        sys.exit(f"Unknown case ID(s) not in shortlist.json: {', '.join(unknown)}")

    targets = [c for c in shortlist_cases if not only or c["id"] in only]
    missing_stacks = [c["id"] for c in targets if not (CACHE / "stacks" / f"{c['id']}.npz").exists()]
    if missing_stacks:
        sys.exit(f"Missing required satellite stack(s) in {CACHE / 'stacks'}: {', '.join(missing_stacks)}")

    completed = []
    for c in targets:
        path = CACHE / "stacks" / f"{c['id']}.npz"
        site = engine.load_site(path)
        sites.prepare_replay(site)
        days = sites.outline_days(c["id"], site.layers["origin"], site.ndvi.shape[1], original=True)
        first = day_iso(days[days > 0].min())
        steps, outline_twins = timeline(site, days, first, AOI["window"][1])
        final = steps[-1]
        write_json(DATA / "engine" / "cases" / f"{c['id']}.json", {
            "id": c["id"],
            "first_date": first,
            "origin_utm": site.layers["origin"].tolist(),
            "grid_m": 20,
            "stack_version": {
                "file": path.name,
                "sha256_16": stack_digest(path),
                "size_bytes": path.stat().st_size,
            },
            "outline_twins": outline_twins,
            "final": final,
            "timeline": [slim(s) for s in steps],
        })
        completed.append(c["id"])
        path_taken = [s for k, s in enumerate(steps) if k == 0 or s["reading"] != steps[k - 1]["reading"]]
        k = final["checks"]
        print(f"{c['id']} {c['story']:20} twins {len(final['twins']):2} forest {final['forest_ha']}ha lost {final['lost_ha']} | "
              f"season {k['season']['status']} radar {k['radar']['status']} "
              f"{[(r['track'], r.get('gap_db'), r.get('z')) for r in k['radar']['tracks']]} river {k['river']['status']} "
              f"fire {k['fire'].get('timing', '-')} | " + " > ".join(f"{s['as_of'][5:]} {s['reading']}" for s in path_taken), flush=True)
    if set(completed) != {c["id"] for c in targets}:
        sys.exit(f"Incomplete replay: requested {len(targets)}, completed {len(completed)}")


if __name__ == "__main__":
    main()
