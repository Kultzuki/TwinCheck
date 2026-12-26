"""Phase 3C predictions. No reviewer answers used here."""
from collections import defaultdict
from datetime import date, timedelta
import hashlib
import json
from pathlib import Path
import numpy as np
import engine
import sites
from common import AOI, CACHE, DATA, ROOT, day_iso, write_json

OUT = DATA / "labels/reviews/benchmark"
METHODS = ("basic", "twins", "full")
END = AOI["window"][1]
DROP = engine.T["pixel_ndvi_drop"]


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def freeze():
    files = [ROOT / "pipeline" / f for f in ("engine.py", "sites.py", "config.json", "50_stacks.py", "90_benchmark.py")]
    files += [ROOT / "docs/PHASE3_PROTOCOL.md", DATA / "labels/key.json"]
    files += [OUT.parent / f for f in ("agreement.json", "visual_followup.md", "originals.sha256")]
    hashes = {str(f.relative_to(ROOT)): digest(f) for f in files}
    path = OUT / "frozen.json"
    if path.exists() and json.loads(path.read_text()) != hashes:
        raise ValueError("Frozen inputs changed. Preserve this run before starting another.")
    write_json(path, hashes)


def basic(site, foot, first, day):
    pre = engine.usable(site.dates, site.known, day, before=first)
    if not pre:
        return None, None
    ref = engine.baseline(site, pre)[0][foot]
    for k in reversed(engine.usable(site.dates, site.known, day)):
        if site.dates[k] < first:
            break
        change = site.ndvi[k][foot] - ref
        if np.isfinite(change).mean() >= engine.T["min_clear"]:
            return site.dates[k], round(float(np.nanmedian(change)), 3)
    return None, None


def threshold(delta):
    return "wait" if delta is None else "loss" if delta < -DROP else "negative"


def classify(result):
    reading = result["reading"]
    full = {"loss_supported":"loss", "possible_loss":"wait", "not_enough_evidence":"wait",
            "not_forest_before":"negative", "no_loss_seen":"negative", "shared_change":"negative"}[reading]
    last = next((r for r in reversed(result["optical"]) if "gap" in r), {})
    gate = reading in ("not_forest_before", "not_enough_evidence") and not last
    if reading == "not_forest_before":
        twin = matched = "negative"
    elif gate or result["checks"]["river"]["status"] == "unknown":
        twin = matched = "wait"
    else:
        twin, matched = threshold(last.get("gap")), threshold(last.get("change"))
    return dict(full=full, twins=twin, matched=matched, reading=reading,
                twin_date=last.get("date"), gap=last.get("gap"), raw=last.get("change"),
                radar=result["checks"]["radar"]["status"], views=len([r for r in result["optical"] if "gap" in r]))


def run(site, row):
    first = row["first_date"]
    foot = np.zeros(site.ndvi.shape[1:], bool)
    foot[tuple(np.array(row["cells"]).T)] = True
    forest = engine.forest_part(site, foot, first)
    twins = engine.select_twins(site, forest, first) if forest.sum() >= engine.C["min_cells"] else []
    fires = sites.fires_near(foot, site.layers["origin"], engine.C["fire_radius_m"])
    days = {first, END, *fires}
    days.update(day_iso(t["disturbed_day"]) for t in twins if t["disturbed_day"] != engine.NO_ALERT)
    for dates, known in [(site.dates, site.known)] + [(r["dates"], r["known"]) for r in site.radar.values()]:
        days.update(max(d, t[:10]) for d,t in zip(dates, known, strict=True) if t)
    days.update((date.fromisoformat(first)+timedelta(days=n)).isoformat() for n in (7,14,30))
    steps = []
    for day in sorted(d for d in days if first <= d <= END):
        result = engine.assess(site, foot, first, day, fires, twins)
        seen, delta = basic(site, foot, first, day)
        steps.append(dict(day=day, basic=threshold(delta), basic_date=seen, delta=delta, **classify(result)))
    return dict(case=row["case"], first=first, group=row["group"], steps=steps, final=result)


def main():
    freeze()
    groups = defaultdict(list)
    rows = json.loads((DATA / "labels/key.json").read_text())["cases"]
    assert sorted(r["case"] for r in rows) == [f"CASE-{i:02}" for i in range(1,81)]
    for r in rows:
        groups[r["site"]].append(r)
    count = 0
    for sid, members in groups.items():
        site = engine.load_site(CACHE / "stacks" / (sid + ".npz"))
        sites.prepare_replay(site)
        for r in members:
            write_json(OUT / (r["case"]+".json"), run(site, r))
            count += 1
        print(count, "of 80", flush=True)


if __name__ == "__main__":
    main()
