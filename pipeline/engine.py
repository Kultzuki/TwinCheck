"""
Twin selection and same-date comparison. No downloads here, so it can be tested with made-up scenes.

Two rules hold everywhere: twins are chosen only from what was known by the first alert date, and a
measurement made "as of" a day uses only images produced by the end of that day.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from scipy import ndimage
from scipy.signal import fftconvolve

from common import CFG, day_number

T = CFG["engine"]["twins"]
STEP = 3  # 60 m: keeps shapes identical on both the 20 m and 30 m grids
NO_ALERT = 65535


@dataclass
class Site:
    dates: list
    known: list
    ndvi: np.ndarray
    nbr: np.ndarray
    layers: dict
    radar: dict = field(default_factory=dict)
    # Loaded stacks are immutable. Cache the most recent pre-alert medians for repeated replay.
    baseline_cache: dict | None = None


def load_site(path):
    z = np.load(path)
    refl = (z["s2"].astype("float32") - 1000) / 10000
    clear = z["s2_mask"] == 0

    def index(a, b):
        with np.errstate(all="ignore"):
            return np.where(clear, np.clip((refl[:, a] - refl[:, b]) / (refl[:, a] + refl[:, b]), -1, 1), np.nan)
    skip = ("s2", "s2_mask", "s2_dates", "s2_known", "s2_scenes")
    layers = {k: z[k] for k in z.files if k not in skip and not k.startswith("vh_")}
    radar = {k[3:]: {"vh": z[k], "dates": z[k + "_dates"].tolist(), "known": z[k + "_known"].tolist()}
             for k in z.files if k.startswith("vh_") and k.count("_") == 1}
    return Site(z["s2_dates"].tolist(), z["s2_known"].tolist(), index(2, 1), index(2, 3), layers, radar, {})


def usable(dates, known, as_of, before=None):
    """Positions of images that existed by the end of `as_of`, optionally taken before a date."""
    return [k for k, d in enumerate(dates) if d <= as_of and known[k] and known[k][:10] <= as_of and (before is None or d < before)]


def composite(cube):
    if not len(cube):
        return np.full(cube.shape[1:], np.nan, "float32")
    with np.errstate(all="ignore"):
        return np.nanmedian(cube, axis=0)


def baseline(site, pre):
    cache = site.baseline_cache
    key = tuple(pre)
    if cache is not None and key in cache:
        return cache[key]
    result = composite(site.ndvi[pre]), composite(site.nbr[pre])
    if cache is not None:
        cache.clear()
        cache[key] = result
    return result


def shifted(mask, dy, dx):
    """Move a footprint without wrapping; None if any part leaves the window."""
    rows, cols = np.nonzero(mask)
    rows, cols = rows + dy, cols + dx
    if not len(rows) or rows.min() < 0 or cols.min() < 0 or rows.max() >= mask.shape[0] or cols.max() >= mask.shape[1]:
        return None
    out = np.zeros_like(mask)
    out[rows, cols] = True
    return out


def forest_part(site, foot, first_date):
    """The part of an alert that was green forest before it; only that part can lose forest."""
    pre = usable(site.dates, site.known, first_date, before=first_date)
    with np.errstate(all="ignore"):
        v, b = baseline(site, pre)
    return foot & (v >= T["forest_ndvi"]) & (b >= T["forest_nbr"])


def blocked(layers, first_date):
    """Ground that cannot serve as undisturbed forest, judged on the first alert date.

    Recent low-confidence alerts do not disqualify: they often mark seasonal browning, and removing
    them would leave only twins that stayed green.
    """
    day = day_number(first_date)
    bad = layers["alert_old"] | (layers["alert_high_day"] <= day) | layers["alert_unknown"]
    bad = ndimage.binary_dilation(bad, iterations=2)
    bad |= (layers["treecover"] == 255) | (layers["lossyear"] > 0) | (layers["treecover"] < T["min_treecover"])
    bad |= (layers["water_occ"] > 0) | (layers["water_m"] < T["min_water_m"]) | (layers["road_m"] < T["min_road_m"])
    if "fire_day" in layers:
        bad |= layers["fire_day"] <= day
    return bad


def select_twins(site, foot, first_date):
    """Up to `count` patches of the same shape, nearest in character and spread around the alert."""
    pre = usable(site.dates, site.known, first_date, before=first_date)
    v, b = baseline(site, pre)
    maps = {"ndvi": v, "nbr": b, "season": site.layers["season_prior"],
            "treecover": site.layers["treecover"].astype("float32"), "elev": site.layers["dem"], "slope": site.layers["slope"]}
    rows, cols = np.nonzero(foot)
    kernel = foot[rows.min():rows.max() + 1, cols.min():cols.max() + 1].astype("float32")
    h, w = kernel.shape
    n = kernel.sum()
    total = lambda a: fftconvolve(a.astype("float32"), kernel[::-1, ::-1], mode="valid")
    bad = total(blocked(site.layers, first_date)) / n
    good = np.isfinite(maps["ndvi"]) & np.isfinite(maps["nbr"])
    cover = total(good)
    r, c = np.mgrid[0:bad.shape[0], 0:bad.shape[1]]
    dy, dx = r - rows.min(), c - cols.min()
    dist = np.hypot(dy, dx) * 20
    ok = (dy % STEP == 0) & (dx % STEP == 0) & (bad < .02) & (cover / n >= .9)
    ok &= (dist >= T["min_m"] + max(h, w) * 20) & (dist <= T["max_m"])
    score = np.zeros(bad.shape, "float32")
    own, means = {}, {}
    for name, a in maps.items():
        use = good & np.isfinite(a)
        inside = a[foot & use]
        if not len(inside):
            return []
        own[name] = float(inside.mean())
        with np.errstate(all="ignore"):
            seen = total(use)
            means[name] = np.where(seen >= n / 2, total(np.where(use, a, 0)) / np.maximum(seen, 1), np.nan)
        diff = np.abs(means[name] - own[name]) / T["max_diff"][name]
        ok &= diff <= 1
        score += np.nan_to_num(diff, nan=9) ** 2
    order = np.argwhere(ok)
    order = order[np.argsort(score[ok], kind="stable")]
    twins, sectors = [], [0] * 8
    for cap in (T["per_sector"], T["count"]):
        for i, j in order:
            if len(twins) == T["count"]:
                break
            y, x = int(dy[i, j]), int(dx[i, j])
            sector = int((np.degrees(np.arctan2(x, -y)) % 360) // 45)
            if sectors[sector] >= cap or any(abs(y - t["dy"]) < h + 2 and abs(x - t["dx"]) < w + 2 for t in twins):
                continue
            sectors[sector] += 1
            twins.append({"dy": y, "dx": x, "distance_m": round(float(dist[i, j])), "sector": sector,
                          "mismatch": round(float(score[i, j]) ** .5, 3),
                          **{k: round(float(m[i, j]), 3) for k, m in means.items()}})
    for t in twins:
        m = ndimage.binary_dilation(shifted(foot, t["dy"], t["dx"]), iterations=2)
        t["disturbed_day"] = int(site.layers["alert_high_day"][m].min())
        if "fire_day" in site.layers:
            patch = shifted(foot, t["dy"], t["dx"])
            t["disturbed_day"] = min(t["disturbed_day"], int(site.layers["fire_day"][patch].min()))
    return twins


def nearby_ring(mask, radius_cells=None):
    """Exterior 20 m cells whose cell center is within Euclidean distance <= radius_cells * 20 m."""
    if not mask.any():
        return np.zeros_like(mask, dtype=bool)
    r = T["nearby_cells"] if radius_cells is None else radius_cells
    return (ndimage.distance_transform_edt(~mask) <= r) & ~mask


def compare(site, foot, twins, first_date, as_of, outline=None):
    """Alert change minus twin change for every usable optical date since the first alert."""
    pre = usable(site.dates, site.known, as_of, before=first_date)
    post = [k for k in usable(site.dates, site.known, as_of) if site.dates[k] >= first_date]
    base_v, base_b = baseline(site, pre)
    patches = [(shifted(foot, t["dy"], t["dx"]), t["disturbed_day"]) for t in twins]
    base_outline = outline if outline is not None else foot
    around = nearby_ring(base_outline) & (base_v >= T["forest_ndvi"]) & (base_b >= T["forest_nbr"])
    out = []
    for k in post:
        day = day_number(site.dates[k])
        dv, db = site.ndvi[k] - base_v, site.nbr[k] - base_b
        seen = np.isfinite(dv) & np.isfinite(db)
        row = {"date": site.dates[k], "known_at": site.known[k], "clear": round(float(seen[foot].mean()), 3)}
        live = [p for p, until in patches if p is not None and until > day and seen[p].mean() >= T["min_clear"]]
        row["twins"] = len(live)
        if row["clear"] >= T["min_clear"] and len(live) >= T["min_twins"]:
            tv = np.array([np.median(dv[p & seen]) for p in live])
            tb = np.array([np.median(db[p & seen]) for p in live])
            mv, mb = np.median(tv), np.median(tb)
            lost = seen & (dv - mv < -T["pixel_ndvi_drop"]) & (db - mb < -T["pixel_nbr_drop"])
            spread = lambda v, m: max(1.4826 * float(np.median(np.abs(v - m))), T["min_spread"])
            av, ab = np.median(dv[foot & seen]), np.median(db[foot & seen])
            row.update(change=float(av), twin_change=float(mv), gap=float(av - mv), z=float((av - mv) / spread(tv, mv)),
                       nbr_gap=float(ab - mb), nbr_z=float((ab - mb) / spread(tb, mb)),
                       lost_share=float(lost[foot & seen].mean()), lost_ha=float(lost[foot].sum() * .04), nearby_lost_ha=float((lost & around).sum() * .04),
                       twin_lost_share=float(np.median([lost[p & seen].mean() for p in live])))
            row = {a: round(b, 3) if isinstance(b, float) else b for a, b in row.items()}
        out.append(row)
    return out


def radar_weight(mask):
    """Share of each 30 m radar cell covered by a 20 m footprint."""
    fine = mask.repeat(2, 0).repeat(2, 1)
    h, w = fine.shape[0] // 3, fine.shape[1] // 3
    return fine.reshape(h, 3, w, 3).mean((1, 3), dtype="float32")


def radar_series(cube, mask):
    """Footprint brightness in dB per date; missing where shadow or layover hides too much."""
    w = radar_weight(mask)
    rows, cols = np.nonzero(w)
    w, part = w[rows, cols], cube[:, rows, cols]
    seen = np.isfinite(part) * w
    with np.errstate(all="ignore"):
        db = 10 * np.log10((np.nan_to_num(part) * w).sum(1) / seen.sum(1))
    return np.where(seen.sum(1) >= T["min_clear"] * w.sum(), db, np.nan)


def compare_radar(site, foot, twins, first_date, as_of):
    """Per orbit track: the last three passes against the pre-alert passes, minus the same for twins."""
    out, day = [], day_number(as_of)
    live = [t for t in twins if t["disturbed_day"] > day]
    for track, r in site.radar.items():
        pre = usable(r["dates"], r["known"], as_of, before=first_date)
        post_all = [k for k in usable(r["dates"], r["known"], as_of) if r["dates"][k] >= first_date]
        post = post_all[-R["passes"]:]
        row = {
            "track": track,
            "before": len(pre),
            "after": len(post),
            "total_after": len(post_all),
            "last_date": r["dates"][post_all[-1]] if post_all else None,
            "last_known_at": r["known"][post_all[-1]] if post_all else None,
            "window_dates": [r["dates"][k] for k in post],
            "window_known_at": [r["known"][k] for k in post],
        }
        if len(pre) >= R["min_before"] and len(post) == R["passes"] and len(live) >= T["min_twins"]:
            def change(mask):
                s = radar_series(r["vh"], mask)
                return np.nan if np.isfinite(s[pre]).sum() < R["min_before"] else np.mean(s[post]) - np.nanmean(s[pre])
            own = change(foot)
            tw = np.array([change(shifted(foot, t["dy"], t["dx"])) for t in live])
            tw = tw[np.isfinite(tw)]
            if np.isfinite(own) and len(tw) >= T["min_twins"]:
                mid = np.median(tw)
                spread = max(1.4826 * float(np.median(np.abs(tw - mid))), R["min_spread_db"])
                row.update(change_db=round(float(own), 2), twin_change_db=round(float(mid), 2), gap_db=round(float(own - mid), 2),
                           z=round(float((own - mid) / spread), 1), twins=len(tw))
        row["usable"] = "gap_db" in row
        row["supports_loss"] = bool(radar_flag(row))
        row["status"] = "supports_loss" if row["supports_loss"] else ("no_change" if row["usable"] else "not_enough")
        out.append(row)
    return out


def optical_flag(r):
    return "gap" in r and r["twins"] >= T["min_twins"] and r["lost_share"] >= C["lost_share"] and \
        r["lost_share"] - r["twin_lost_share"] >= C["lost_share"] and min(r["z"], r["nbr_z"]) <= -C["z"]


def radar_flag(r):
    return "gap_db" in r and r["gap_db"] <= -C["radar_db"] and r["z"] <= -C["radar_z"]


def fire_check(fires, first_loss, first_date, as_of):
    """Fire is context, never a reason to dismiss: clearings are often burned after cutting."""
    near = sorted(d for d in fires if d <= as_of and day_number(d) >= day_number(first_date) - C["fire_days_before"])
    if not near:
        return {"status": "none_seen", "count": 0}
    timing = "unknown" if first_loss is None else "after_loss" if near[0] > first_loss else "before_or_with_loss"
    return {"status": "nearby", "count": len(near), "first": near[0], "last": near[-1], "timing": timing}


def assess(site, foot, first_date, as_of, fires=(), twins=None):
    """Everything that could be said at the end of `as_of`, with a reading and the checks behind it."""
    pre = usable(site.dates, site.known, as_of, before=first_date)
    seen_before = np.isfinite(baseline(site, pre)[0])[foot].mean() if len(pre) and foot.any() else 0
    forest = forest_part(site, foot, first_date)
    share = float(forest.sum() / max(1, foot.sum()))
    if twins is None:
        twins = select_twins(site, forest, first_date) if forest.sum() >= C["min_cells"] else []
    rows = compare(site, forest, twins, first_date, as_of, foot) if forest.any() else []
    views = [r for r in rows if r["clear"] >= T["min_clear"]]
    judged = [r for r in rows if "gap" in r and r["twins"] >= T["min_twins"]]
    flags = [optical_flag(r) for r in judged]
    radar = compare_radar(site, forest, twins, first_date, as_of) if forest.any() else []
    r_ok = [r for r in radar if "gap_db" in r]
    r_supporting = [r for r in r_ok if radar_flag(r)]
    r_flag = bool(r_supporting)
    # Two flagged views out of three in a row settle it, even if crops or weeds green up later.
    settled = any(sum(flags[k:k + 3]) >= 2 for k in range(len(flags)))
    latest = bool(flags) and flags[-1]
    first_loss = next((r["date"] for r, f in zip(judged, flags) if f), None)
    last = judged[-1] if judged else None
    on_day = next((r for r in rows if r["date"] == first_date), None)
    wet = float((site.layers["water_occ"][foot] > 0).mean()) if foot.any() else 0.

    checks = {
        "cloud": {"status": "enough_views" if len(judged) >= 2 else "one_view" if judged else "no_view",
                  "clear_views": len(views), "images": len(rows), "last_clear": views[-1]["date"] if views else None,
                  "alert_day_clear": on_day["clear"] if on_day else None},
        "season": {"status": "not_enough" if last is None else "local_change" if flags[-1] else
                   "shared_change" if last["twin_change"] <= -C["season_drop"] else "no_change",
                   "change": last and last["change"], "twin_change": last and last["twin_change"]},
        "radar": {
            "status": "not_enough" if not r_ok else "supports_loss" if r_flag else "no_change",
            "supporting_tracks": [r["track"] for r in r_supporting],
            "latest_supporting_date": max((r["last_date"] for r in r_supporting if r.get("last_date")), default=None),
            "latest_usable_date": max((r["last_date"] for r in r_ok if r.get("last_date")), default=None),
            "tracks": radar,
        },
        "river": {"status": "unknown" if seen_before < .5 else "not_forest_before" if share < C["forest_share"] else
                  "part_forest" if share < .8 else "forest_before", "forest_share": round(share, 2),
                  "past_water_share": round(wet, 2), "water_m": round(float(site.layers["water_m"][foot].min())) if foot.any() else None},
        "nearby": {"status": "not_enough" if last is None else "loss_beside_alert" if last["nearby_lost_ha"] >= C["nearby_ha"]
                   else "none_seen", "lost_ha": last and last["nearby_lost_ha"], "within_m": T["nearby_cells"] * 20},
        "fire": fire_check(fires, first_loss, first_date, as_of),
    }
    if seen_before < .5 or foot.sum() < C["min_cells"]:
        reading = "not_enough_evidence"
    elif share < C["forest_share"]:
        reading = "not_forest_before"
    elif forest.sum() < C["min_cells"]:
        reading = "not_enough_evidence"
    elif settled or (any(flags) and r_flag):
        reading = "loss_supported"
    elif latest or r_flag:
        reading = "possible_loss"
    elif len(judged) >= 2:
        reading = "shared_change" if checks["season"]["status"] == "shared_change" else "no_loss_seen"
    else:
        reading = "not_enough_evidence"
    return {"as_of": as_of, "reading": reading, "twins_used": last["twins"] if last else 0,
            "twins_total": len(twins),
            "confidence": "low" if len(twins) < T["min_twins"] or len(judged) < 2 else "normal",
            "outline_ha": round(float(foot.sum()) * .04, 2),
            "forest_ha": round(float(forest.sum()) * .04, 2), "lost_ha": last["lost_ha"] if last else None,
            "first_loss_seen": first_loss, "checks": checks, "optical": rows, "twins": [{k: v for k, v in t.items() if k != "disturbed_day"} for t in twins]}


R, C = CFG["engine"]["radar"], CFG["engine"]["cutoffs"]
