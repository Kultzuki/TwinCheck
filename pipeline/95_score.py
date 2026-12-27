"""Join frozen predictions to reviewer consensus only after completing all cases."""
import argparse
from collections import Counter
from datetime import date
from pathlib import Path
from statistics import median
import importlib
import json

from common import ROOT, write_json

bench = importlib.import_module("90_benchmark")
OUT, METHODS = bench.OUT, bench.METHODS
NAMES = dict(basic="Basic NDVI", twins="Spatial twins", full="TwinCheck", matched="Matched pixels without subtraction")
ADDED = {f"CASE-{i:02}":"LOSS" for i in (2,12,14,23,42,50,52,62,66)}
ADDED["CASE-40"] = "NOT FOREST"


def load(out_dir=OUT, verify_freeze=True):
    out_dir = Path(out_dir)
    if verify_freeze:
        bench.freeze(out_dir)
    a,b = json.loads((OUT.parent / "agreement.json").read_text())["answers"]
    rows = []
    for i in range(1,81):
        case = f"CASE-{i:02}"
        r = json.loads((out_dir / (case+".json")).read_text())
        assert case == r["case"]
        x,y = a[case]["answer"],b[case]["answer"]
        if r["group"] == "control":
            assert x == y == "NO LOSS"
            source, label = "control",x
        elif x == y and x != "CANNOT TELL":
            source, label = "blind",x
        elif case in ADDED:
            source, label = "follow-up",ADDED[case]
        else:
            source, label = "unresolved",None
        first = date.fromisoformat(r["first"])
        at = {}
        for s in r["steps"]:
            assert all(not s[k] or r["first"] <= s[k] <= s["day"] for k in ("basic_date","twin_date"))
            at[(date.fromisoformat(s["day"])-first).days] = s
        assert list(at) == sorted(at) and r["steps"][-1]["day"] == bench.END
        at["end"] = r["steps"][-1]
        assert all(d in at for d in (7,14,30))
        delay = {m:next((d for d,s in at.items() if s[m]=="loss"),None) for m in METHODS}
        rows.append(dict(case=case, group=r["group"], source=source, label=label, at=at, delay=delay))
    assert Counter(r["source"] for r in rows)==dict(blind=54,control=10,unresolved=6,**{"follow-up":10})
    return rows


def ratio(n,d):
    return n/d if d else None


def score(rows,m,day="end"):
    assert all(r["label"] for r in rows)
    c = Counter((r["label"]=="LOSS",r["at"][day][m]) for r in rows)
    tp,fn,wp,fp,tn,wn = (c[b,p] for b in (True,False) for p in ("loss","negative","wait"))
    n = len(rows)
    decided = tp+fn+fp+tn
    assert decided+wp+wn==n
    return dict(n=n,tp=tp,fp=fp,tn=tn,fn=fn,wait_loss=wp,wait_other=wn,
        coverage=ratio(decided,n),accuracy=ratio(tp+tn,decided),precision=ratio(tp,tp+fp),
        recall=ratio(tp,tp+fn),f1=ratio(2*tp,2*tp+fp+fn),
        caught=ratio(tp,tp+fn+wp),correct=ratio(tp+tn,n))


def pct(v):
    return "—" if v is None else f"{v:.1%}"


def table(rows, methods=METHODS):
    lines = ["| Method | Hits | False alarms | Correct negatives | Missed | Wait (loss / other) | Coverage | Accuracy | Precision | Recall | F1 | Correct / all |",
             "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|"]
    for m in methods:
        s = score(rows,m)
        vals = [NAMES[m],s["tp"],s["fp"],s["tn"],s["fn"],f'{s["wait_loss"]} / {s["wait_other"]}']
        vals += [pct(s[k]) for k in ("coverage","accuracy","precision","recall","f1","correct")]
        lines.append("| "+" | ".join(map(str,vals))+" |")
    return lines


def main():
    parser = argparse.ArgumentParser(description="Score frozen or versioned Phase 3C benchmark predictions.")
    parser.add_argument("--output-dir", type=Path, default=OUT,
                        help="Benchmark predictions directory to score.")
    parser.add_argument("--report", type=Path, default=ROOT / "docs/PHASE3_RESULTS.md",
                        help="Markdown report output path.")
    parser.add_argument("--skip-freeze", action="store_true",
                        help="Score an archived benchmark directory without checking current source hashes.")
    args = parser.parse_args()
    rows = load(args.output_dir, verify_freeze=not args.skip_freeze)
    summary = {}
    lines = ["# Phase 3C · 80 reviewed areas", "", "See [the frozen scoring plan](PHASE3_PROTOCOL.md). Each case is scored once per checkpoint. A hit means supported loss against a human loss label. Nonforest and no loss both count as negative. A miss is a negative decision on a loss case. Waiting cases are split by the reference answer.",
             "", "Accuracy, precision, recall and F1 use decided cases only. Coverage shows the share decided. Correct / all counts waiting cases in the denominator. A dash means the rate is undefined. All final results use October 31, 2025.", ""]
    for source,title in [("blind","Independent agreement"),("expanded","Including later visual review"),("control","Hidden controls")]:
        group = [r for r in rows if r["source"] in (("blind","follow-up") if source=="expanded" else (source,))]
        common = [r for r in group if all(r["at"]["end"][m]!="wait" for m in METHODS)]
        summary[source] = {}
        lines += [f"## {title} ({len(group)})","",*table(group),""]
        if source=="control":
            summary[source] = {m:score(group,m) for m in METHODS}
            continue
        lines += [f"### Same cases decided by all three ({len(common)})","",*table(common),"",
                  "### Checkpoints against eventual human labels","",
                  "Early negatives may precede actual clearing. Each entry is hits / false alarms / misses / waiting, followed by coverage.","",
                  "| Since alert | Basic NDVI | Spatial twins | TwinCheck |","|---|---|---|---|"]
        for day in (7,14,30,"end"):
            stats = {m:score(group,m,day) for m in METHODS}
            summary[source][day] = stats
            lines.append(f"| {day} | "+" | ".join(f'{s["tp"]} / {s["fp"]} / {s["fn"]} / {s["wait_loss"]+s["wait_other"]} ({pct(s["coverage"])})' for s in stats.values())+" |")
        positives = [r for r in group if r["label"]=="LOSS"]
        lines += ["","### First positive since alert","", "Medians exclude undetected cases. A reversal here means the final reading was no longer positive.",""]
        for m in METHODS:
            delays = [r["delay"][m] for r in positives if r["delay"][m] is not None]
            rev = sum(r["delay"][m] is not None and r["at"]["end"][m]!="loss" for r in positives)
            lines.append(f"- {NAMES[m]} detected {len(delays)}/{len(positives)} at least once. Median {median(delays) if delays else '—'} days. Reversals {rev}.")
        both = [r for r in positives if all(r["delay"][m] is not None for m in METHODS)]
        if both:
            lines += ["",f"Among the {len(both)} losses detected by all three, median days in table order were " + ", ".join(str(median(r["delay"][m] for r in both)) for m in METHODS)+"."]
        for g in ("low","mixed","high"):
            sub = [r for r in group if r["group"]==g]
            lines += ["",f"### {g.title()} provider confidence ({len(sub)})","",*table(sub)]
        lines += ["","### Effect of subtracting nearby forest change","", "Both rows use identical engine gates, dates and forest pixels. Only the subtraction changes.","",*table(group,("matched","twins")),""]
    lines += ["## Case ledger","", "The six unresolved cases are shown without a correctness score. Days are first positive since alert in method order. The original reviewer files are private.","",
              "| Case | Sample | Reference | Basic | Twins | Full reading | Days |","|---|---|---|---|---|---|---|"]
    for r in rows:
        e=r["at"]["end"]
        delay=" / ".join(str(x) if x is not None else "—" for x in r["delay"].values())
        lines.append(f'| {r["case"]} | {r["source"]} | {r["label"] or "—"} | {e["basic"]} | {e["twins"]} | {e["reading"]} | {delay} |')
    write_json(args.output_dir / "scores.json", summary)
    args.report.write_text("\n".join(lines) + "\n")


if __name__=="__main__":
    main()
