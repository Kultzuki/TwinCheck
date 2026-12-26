#!/usr/bin/env python3
"""
60_evidence.py — run the evidence engine on each shortlisted case, day by day.

The outline only contains cells alerted by the day being judged, and twins are chosen again whenever it
grows, so an August reading never uses September information. Alert dates stand in for publication
dates, which the provider does not archive; real publication can be a few days later.

Output: data/engine/cases/<id>.json with every day on which the evidence or the reading changed.
"""
from __future__ import annotations

import json
import sys

import engine
import sites
from common import AOI, CACHE, CFG, DATA, day_iso, day_number, write_json

C = CFG["engine"]["cutoffs"]


def timeline(site, days, first_date, end):
    last_day = day_number(end)
    grow = sorted({int(d) for d in days[days > 0] if d <= last_day})
    events = {day_iso(d) for d in grow} | {k[:10] for k in site.known}
    events |= {k[:10] for r in site.radar.values() for k in r["known"]} | {end}
    fires_all = sites.fires_near(days > 0, site.layers["origin"], C["fire_radius_m"])
    events |= set(fires_all)
    out, chosen = [], {}
    for as_of in sorted(e for e in events if first_date <= e <= end):
        n = day_number(as_of)
        foot = (days > 0) & (days <= n)
        if not foot.any():
            continue
        size = int(foot.sum())
        if size not in chosen:
            forest = engine.forest_part(site, foot, first_date)
            chosen[size] = engine.select_twins(site, forest, first_date) if forest.sum() >= C["min_cells"] else []
        fires = sites.fires_near(foot, site.layers["origin"], C["fire_radius_m"]) if fires_all else []
        out.append(engine.assess(site, foot, first_date, as_of, fires, chosen[size]))
    return out


def slim(step):
    return {k: v for k, v in step.items() if k not in ("optical", "twins")}


def main():
    only = set(sys.argv[1:])
    for c in json.loads((DATA / "shortlist.json").read_text())["cases"]:
        path = CACHE / "stacks" / f"{c['id']}.npz"
        if (only and c["id"] not in only) or not path.exists():
            continue
        site = engine.load_site(path)
        sites.prepare_replay(site)
        days = sites.outline_days(c["id"], site.layers["origin"], site.ndvi.shape[1], original=True)
        first = day_iso(days[days > 0].min())
        steps = timeline(site, days, first, AOI["window"][1])
        final = steps[-1]
        write_json(DATA / "engine" / "cases" / f"{c['id']}.json", {
            "id": c["id"], "first_date": first, "origin_utm": site.layers["origin"].tolist(), "grid_m": 20,
            "final": final, "timeline": [slim(s) for s in steps]})
        path_taken = [s for k, s in enumerate(steps) if k == 0 or s["reading"] != steps[k - 1]["reading"]]
        k = final["checks"]
        print(f"{c['id']} {c['story']:20} twins {len(final['twins']):2} forest {final['forest_ha']}ha lost {final['lost_ha']} | "
              f"season {k['season']['status']} radar {k['radar']['status']} "
              f"{[(r['track'], r.get('gap_db'), r.get('z')) for r in k['radar']['tracks']]} river {k['river']['status']} "
              f"fire {k['fire'].get('timing', '-')} | " + " > ".join(f"{s['as_of'][5:]} {s['reading']}" for s in path_taken), flush=True)


if __name__ == "__main__":
    main()
