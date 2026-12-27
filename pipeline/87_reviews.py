"""Audit the two private reviewer returns. Requires openpyxl for read-only XLSX import."""
import csv
import json
import sys
from collections import Counter
from pathlib import Path

try:
    import openpyxl
except ImportError:
    sys.exit(
        "Missing optional evaluation dependency 'openpyxl'.\n"
        "Install private evaluation dependencies with:\n"
        "  uv pip install --python .venv/bin/python -r requirements-eval.txt"
    )

root = Path(__file__).resolve().parents[1] / "data" / "labels"
folder = root / "reviews"
for req in (root / "key.json", folder / "answers_labeller_1.xlsx", folder / "answers_labeller_2_completed.csv"):
    if not req.exists():
        sys.exit(
            f"Missing private reviewer input: {req}\n"
            "87_reviews.py is part of the private evaluation workflow (see README.md)."
        )
key = {c["case"]: c for c in json.loads((root / "key.json").read_text())["cases"]}
assert len(key) == 80
choices = ["LOSS", "NO LOSS", "NOT FOREST", "CANNOT TELL"]


def load(rows):
    header, *data = rows
    assert list(header) == ["case", "answer", "sure", "first_date_seen", "reason", "note"]
    result = {}
    for row in data:
        if not any(row):
            continue
        case, answer, sure, date, reason, note = [str(x or "").strip() for x in row]
        assert case in key and case not in result, case
        assert answer in choices and sure.lower() in ("low", "medium", "high"), row
        result[case] = dict(answer=answer, sure=sure.lower(), date=date[:10], reason=reason.lower(), note=note)
    assert result.keys() == key.keys()
    return result


a = load(openpyxl.load_workbook(folder / "answers_labeller_1.xlsx", read_only=True, data_only=True).active.values)
with (folder / "answers_labeller_2_completed.csv").open(encoding="utf-8-sig", newline="") as f:
    b = load(csv.reader(f))
issues = []
for i, r in enumerate([a, b], 1):
    print(i, Counter(v['sure'] for v in r.values()), Counter(v['reason'] for v in r.values()))
    for c, v in r.items():
        d = v["date"]
        if (v["answer"] == "LOSS" and (d not in key[c]["dates_shown"] or d < key[c]["first_date"])) or (v["answer"] != "LOSS" and d):
            issues.append((i,c,d,key[c]["first_date"],key[c]["dates_shown"]))
print("date checks",issues)
pairs = {c:(a[c]["answer"], b[c]["answer"]) for c in key}
summary = {}
for group in ("all", "alerts", "low", "mixed", "high", "control"):
    selected = [c for c,v in key.items() if group in ("all",v["group"]) or (group=="alerts" and v["cluster"])]
    counts = Counter(pairs[c] for c in selected)
    n = len(selected)
    m = [[counts[x,y] for y in choices] for x in choices]
    same = sum(counts[x,x] for x in choices)
    expected = sum(sum(m[i])*sum(row[i] for row in m) for i in range(4))/n
    uncertain = sum("CANNOT TELL" in pairs[c] for c in selected)
    opposite = [c for c in selected if set(pairs[c])=={"LOSS","NO LOSS"}]
    loss = [c for c in selected if pairs[c]==("LOSS","LOSS")]
    summary[group] = dict(n=n, matrix=m, exact=same, kappa=round((same-expected)/(n-expected),3) if n!=expected else None,
        uncertain=uncertain, agreed_decisive=same-counts["CANNOT TELL","CANNOT TELL"], opposite=opposite,
        matching_loss_dates=sum(a[c]["date"]==b[c]["date"] for c in loss))
    print(group, summary[group])
(folder / "agreement.json").write_text(json.dumps(dict(categories=choices,groups=summary,date_checks=issues,answers=[a,b]),indent=2))
