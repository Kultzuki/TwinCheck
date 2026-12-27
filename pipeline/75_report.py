"""Check Phase 2 outputs against frozen inputs and rebuild the human-readable results."""
import hashlib
import json
from collections import Counter

from common import AOI, CFG, DATA, ROOT

OUT = DATA / "engine"
READINGS = ("loss_supported", "possible_loss", "no_loss_seen", "shared_change",
            "not_forest_before", "not_enough_evidence")


def read(path):
    return json.loads(path.read_text())


def verify_test(kind, excluded):
    result = read(OUT / f"selftest_{kind}.json")
    for name, digest in result["sources"].items():
        if hashlib.sha256((ROOT / "pipeline" / name).read_bytes()).hexdigest() != digest:
            frozen = OUT / (name + ".frozen")
            if not frozen.exists() or hashlib.sha256(frozen.read_bytes()).hexdigest() != digest:
                raise ValueError(f"Source changed since {kind} test: {name}")
            print(f"{kind} used archived source {frozen.name}")
    expected = [w["id"] for w in read(OUT / "windows.json") if w["kind"] == kind]
    if result["windows"] != expected:
        raise ValueError("Different window set")
    rows = result["rows"]
    counts = Counter(r["site"] for r in rows if r["type"] == "pretend")
    if set(counts) != set(expected) or any(n != 20 for n in counts.values()):
        raise ValueError(f"Incomplete sample in {kind}: {counts}")
    real = [r["cluster"] for r in rows if r["type"] == "real"]
    if len(real) != len(set(real)) or excluded.intersection(real):
        raise ValueError("Repeated or reserved cluster in self-test")
    excluded.update(real)
    return rows


def table(rows):
    lines = ["| Sample | When | Total | Supported | Possible | No loss seen | Shared change | Previously nonforest | Insufficient |",
             "|---|---|---:|---:|---:|---:|---:|---:|---:|"]
    for group, label in (("pretend", "Forest controls"), ("real", "Provider alerts")):
        for when, day in (("14", "Day 14"), ("30", "Day 30"), ("end", "Oct 31")):
            counts = Counter(r[when]["reading"] for r in rows if r["type"] == group)
            if set(counts).difference(READINGS):
                raise ValueError("Unknown reading")
            values = [label, day, sum(counts.values()), *(counts[k] for k in READINGS)]
            lines.append("| " + " | ".join(map(str, values)) + " |")
    return lines


def main():
    selection_path = DATA / "labels" / "selection.json"
    if not selection_path.exists():
        raise SystemExit(
            f"Missing private blind-label selection file: {selection_path}\n"
            "Phase 2 report verification requires the private label selection to confirm disjointness. "
            "See README.md (Private evaluation workflow)."
        )
    excluded = {p.stem for p in (DATA / "evidence").glob("*.json")}
    reserved = [r["cluster"] for r in read(selection_path)["cases"]]
    if len(set(reserved)) != sum(CFG["labels"]["per_group"].values()) or excluded.intersection(reserved):
        raise ValueError("Check blind sample")
    excluded.update(reserved)
    case = verify_test("case", excluded)
    random = verify_test("random", excluded)
    controls = [r for r in random if r["type"] == "pretend"]
    flagged = [r for r in controls if r["end"]["reading"] in READINGS[:2]]
    supported = sum(r["end"]["reading"] == "loss_supported" for r in flagged)
    details = []
    for row in flagged:
        last = row["end"]
        tracks = ", ".join(f"T{t} {gap:+.2f} dB" for t, gap, z in last["radar"]) or "No usable tracks"
        details.append(f"| {row['site']} | {row['ha']} | {last['reading'].replace('_', ' ')} | "
                       f"{last['optical_flags']} of {last['judged']} | {tracks} |")
    lines = ["# TwinCheck evidence results", "", "## Held-out random areas", "",
             f"By October 31 the engine flagged **{len(flagged)} of {len(controls)} forest controls "
             f"({len(flagged)/len(controls):.2%})** across {len(set(r['site'] for r in controls))} areas. "
             f"Of these, {supported} reached supported loss. The rest were possible loss.", "",
             *table(random), "", "### Controls flagged on October 31", "",
             "| Area | Size (ha) | Reading | Optical views flagged | Radar change relative to twins |",
             "|---|---:|---|---:|---|", *details, "",
             "The two evidence sources can disagree. Keep these cases for review. No thresholds were changed after this test.",
             "", "## Development areas", "", *table(case), "",
             "## What the numbers mean", "",
             "- Controls are simulated alerts over previously green forest with no mapped prior loss or high-confidence alert in the original snapshot. Some may have real changes. Nearby patches share imagery, so these observations are correlated.",
             "- Provider alerts are real clusters with at least 90% high-confidence pixels and less than 10% withdrawal. Agreement with them cannot establish accuracy. Blind reviewers are still needed.",
             "- Each column counts cases at that checkpoint. Day 14 and day 30 use only the outline available then. A possible loss can disappear on a later clear view. Insufficient evidence stays in the denominator.",
             "- The 29 development areas informed the rules. The 24 random areas used the same rules without tuning. The 70 reserved clusters were excluded from the self-tests, although some share surrounding imagery.",
             "- The replay uses the October 1, 2025 alert snapshot. A cell enters after three alert pixels. The first qualifying cell may come later than the original alert. Alert dates approximate publication. Daily confidence histories and historical road maps are unavailable.",
             "- Optical and radar images must be acquired and produced by the review date. Each radar track is evaluated separately. Optical loss area counts visible cells in the latest qualifying comparison. Nearby change is separate.",
             "", "## Shortlist at October 31, 2025", "",
             "These are selected examples. A loss reading does not establish cause or authorisation.", "",
             "| Case | First usable outline | Reading | Forest before (ha) | Visible loss (ha) | Radar |",
             "|---|---|---|---:|---:|---|"]
    for c in read(DATA / "shortlist.json")["cases"]:
        result = read(OUT / "cases" / (c["id"] + ".json"))
        final = result["final"]
        dates = [s["as_of"] for s in result["timeline"]]
        if dates != sorted(set(dates)) or dates[-1] != AOI["window"][1] or dates[0] != result["first_date"]:
            raise ValueError(c["id"])
        for step in result["timeline"]:
            checks = step["checks"]
            known = [step["first_loss_seen"], checks["fire"].get("last"), checks["cloud"]["last_clear"],
                     *(r["last_date"] for r in checks["radar"]["tracks"])]
            if any(d and d > step["as_of"] for d in known):
                raise ValueError("Future evidence")
        area = final["lost_ha"] if final["lost_ha"] is not None else "—"
        lines.append(f"| {c['id']} | {dates[0]} | {final['reading'].replace('_',' ')} | {final['forest_ha']} | "
                     f"{area} | {final['checks']['radar']['status'].replace('_',' ')} |")
    (ROOT / "docs" / "PHASE2.md").write_text("\n".join(lines) + "\n")
    print(lines[4])


if __name__ == "__main__":
    main()
