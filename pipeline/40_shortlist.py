#!/usr/bin/env python3
"""
40_shortlist.py — combine visual labels with a numeric check and freeze the case shortlist.

Labels come from data/curation.json. Each story has a simple rule the measurements must satisfy, so
a mislabelled case fails here. The rules are for case selection only, not for the product.

Output: data/shortlist.json, docs/CASES.md
"""
from __future__ import annotations

import json
import os
import sys
from statistics import median

from common import CFG, DATA, ROOT, write_json

CLEAR = .9
LOSS, SMALL = -.2, .06


def measure(e):
    """Measure pre-alert vs post-alert NDVI change strictly across separate periods.

    Never reuses the same image for both periods and never crashes when post-alert clear
    views are absent; missing evidence is explicitly reported so incomplete candidates are held.
    """
    ok = [r for r in e["series"] if r["clear"] >= CLEAR and r["ndvi"] is not None and r["ring_ndvi"] is not None]
    before = [r for r in ok if r["date"] < e["first_date"]]
    during = [r for r in ok if r["date"] >= e["first_date"]]
    after = [r for r in ok if r["date"] > e["last_date"]][-3:] or during[-2:]
    first_rows = [r for r in e["series"] if r["date"] >= e["first_date"]]

    missing = []
    if not before:
        missing.append("pre_alert_clear")
    if not during or not after:
        missing.append("post_alert_clear")
    if not first_rows:
        missing.append("post_alert_observation")

    med = lambda rows, k: median(r[k] for r in rows)
    first = first_rows[0] if first_rows else None
    if missing:
        return {
            "complete": False,
            "missing": missing,
            "ndvi_before": med(before, "ndvi") if before else None,
            "ndvi_after": med(after, "ndvi") if after else None,
            "change": None,
            "change_vs_surroundings": None,
            "lowest": min(during, key=lambda r: r["ndvi"])["ndvi"] if during else None,
            "ring_change_at_lowest": None,
            "gap_at_lowest": None,
            "nbr_after": med(after, "nbr") if after else None,
            "first_look_date": first["date"] if first else None,
            "first_look_blocked": round(1 - first["clear"], 3) if first else None,
            "clear_dates": [r["date"] for r in ok],
        }

    low = min(during, key=lambda r: r["ndvi"])
    return {
        "complete": True,
        "missing": [],
        "ndvi_before": med(before, "ndvi"),
        "ndvi_after": med(after, "ndvi"),
        "change": med(after, "ndvi") - med(before, "ndvi"),
        "change_vs_surroundings": (med(after, "ndvi") - ring_median(after)) - (med(before, "ndvi") - ring_median(before)),
        "lowest": low["ndvi"],
        "ring_change_at_lowest": low["ring_ndvi"] - med(before, "ring_ndvi"),
        "gap_at_lowest": (low["ndvi"] - low["ring_ndvi"]) - (med(before, "ndvi") - med(before, "ring_ndvi")),
        "nbr_after": med(after, "nbr"),
        "first_look_date": first["date"],
        "first_look_blocked": round(1 - first["clear"], 3),
        "clear_dates": [r["date"] for r in ok],
    }


def ring_median(rows):
    return median(r["ring_ndvi"] for r in rows)


def _eval_rule(key, m):
    if not m.get("complete", True):
        return False
    return RULES[key](m)


RULES = {
    "clearing_escalate": lambda m: m["change_vs_surroundings"] < LOSS,
    "cleared_then_burned": lambda m: m["change_vs_surroundings"] < LOSS and m["nbr_after"] < 0,
    "withdrawn_but_real": lambda m: m["change_vs_surroundings"] < LOSS,
    "cloud_hold": lambda m: m["first_look_blocked"] > .5 and m["change_vs_surroundings"] < LOSS,
    "seasonal": lambda m: m["ring_change_at_lowest"] < -.03 and m["change_vs_surroundings"] > LOSS / 2,
    "image_error_cloud": lambda m: m["first_look_blocked"] > .5 and abs(m["change_vs_surroundings"]) < SMALL,
    "image_error_radar": lambda m: abs(m["change_vs_surroundings"]) < SMALL,
    "river": lambda m: m["ndvi_before"] < .3,
    "unclear": lambda m: LOSS < m["change_vs_surroundings"] < -SMALL,
}


def _atomic_write_text(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text)
    os.replace(tmp, path)


def main():
    cur = json.loads((DATA / "curation.json").read_text())
    stories, cases, failed = {}, [], []
    for key, s in cur["stories"].items():
        passed = []
        for role in ("demo", "backup"):
            for cid in s[role]:
                e = json.loads((DATA / "evidence" / f"{cid}.json").read_text())
                m = measure(e)
                good = _eval_rule(key, m)
                (passed if good else failed).append(cid)
                m_out = {k: round(v, 3) if isinstance(v, float) else v for k, v in m.items()}
                if m_out.get("complete", True):
                    print(f"{'ok  ' if good else 'FAIL'} {key:20} {role:6} {cid} change {m_out['change']:+.2f} vs surroundings "
                          f"{m_out['change_vs_surroundings']:+.2f} ring@low {m_out['ring_change_at_lowest']:+.2f} nbr {m_out['nbr_after']:+.2f} blocked {m_out['first_look_blocked']}")
                else:
                    print(f"HOLD {key:20} {role:6} {cid} incomplete evidence missing={m_out['missing']}")
                if good:
                    cases.append({"id": cid, "story": key, "role": role, "note": cur["notes"].get(cid),
                                  **{k: e[k] for k in ("lon", "lat", "area_ha", "first_date", "last_date", "withdrawn_frac",
                                                       "high_conf_frac", "protected", "fire", "terrain")}, "measured": m_out})
        stories[key] = {"title": s["title"], "required": s["required"],
                        "cases": [c for c in s["demo"] if c in passed], "backups": [c for c in s["backup"] if c in passed]}

    missing = [k for k, s in stories.items() if s["required"] and not s["cases"]]
    if missing:
        sys.exit(f"no valid demo case for: {missing}")

    audit = {k: len(v) for k, v in cur["withdrawn_audit"].items()}
    shortlist_payload = {
        "alert_versions": {k: CFG["alerts"][k] for k in ("version_as_seen", "version_current")},
        "label_source": cur["reviewer"], "stories": stories, "withdrawn_audit_counts": audit, "cases": cases}

    demo = [c for c in cases if c["role"] == "demo"]
    lines = ["# Demo cases", "", "Generated by `pipeline/40_shortlist.py`. Labels are an AI visual review plus a numeric check, "
             "**not ground truth**. People labelling for Phase 3 must not read this file first.", "",
             "Change is the greenness (NDVI) change at the alert minus the change in surrounding forest.", ""]
    for c in demo:
        park = ", ".join(c["protected"]) or "outside mapped protected areas"
        lines += [f"## {c['id']} — {stories[c['story']]['title']}", "", c["note"], "",
                  f"{c['area_ha']} ha · alerts {c['first_date']} to {c['last_date']} · {c['withdrawn_frac']:.0%} withdrawn · "
                  f"change {c['measured']['change_vs_surroundings']:+.2f} · {park} · {c['lat']}, {c['lon']}", "",
                  f"![{c['id']}](../data/evidence/sheets/{c['id']}.jpg)", ""]
    lines += ["## Backups", ""] + [f"- **{s['title']}:** {', '.join(s['backups']) or 'none'}" for s in stories.values()]

    shortlist_path = DATA / "shortlist.json"
    cases_md_path = ROOT / "docs" / "CASES.md"
    shortlist_text = json.dumps(shortlist_payload, indent=1, ensure_ascii=False, default=float)
    cases_md_text = "\n".join(lines) + "\n"
    _atomic_write_text(shortlist_path, shortlist_text)
    _atomic_write_text(cases_md_path, cases_md_text)
    print(f"\n{len(cases)} cases ({len(demo)} demo), {len(failed)} rejected: {failed}\nwithdrawn audit: {audit}")


if __name__ == "__main__":
    main()
