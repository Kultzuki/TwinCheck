"""Check the blind review pack against current imagery and package only reviewer files."""
import csv
import hashlib
import importlib
import json
import zipfile
from collections import defaultdict

import numpy as np
from PIL import Image
from common import DATA

pack = importlib.import_module("85_label_pack")
root = DATA / "labels"


def main():
    rows = json.loads((root / "key.json").read_text())["cases"]
    selected = json.loads((root / "selection.json").read_text())["cases"]
    ids = [f"CASE-{i:02}" for i in range(1, 81)]
    assert [r["case"] for r in rows] == ids
    assert sorted(r["cluster"] for r in rows if r["cluster"]) == sorted(r["cluster"] for r in selected)
    assert sum(r["group"] == "control" for r in rows) == 10
    groups = defaultdict(list)
    for row in rows:
        groups[row["site"]].append(row)
    hashes = set()
    pictures = []
    for sid, members in groups.items():
        site = pack.load(sid)
        for r in members:
            foot = np.zeros(site.ndvi.shape[1:], bool)
            foot[tuple(np.array(r["cells"]).T)] = True
            before, after = pack.choose_dates(site, foot, r["first_date"])
            assert r["dates_shown"] == [site.dates[k] for k in before + after], r["case"]
            path = pack.OUT / "pictures" / (r["case"] + ".jpg")
            with Image.open(path) as im:
                im.load()
                assert im.size == (1308, 1428)
            hashes.add(hashlib.sha256(path.read_bytes()).digest())
            pictures.append(path)
    assert len(hashes) == 80
    for who in (1, 2):
        sheet = pack.OUT / f"answers_labeller_{who}.csv"
        with sheet.open() as f:
            assert list(csv.reader(f)) == [pack.COLUMNS] + [[i] + [""]*5 for i in ids]
        dest = root / f"TwinCheck_reviewer_{who}.zip"
        with zipfile.ZipFile(dest, "w") as z:
            for p in [pack.OUT / "START_HERE.md", sheet, *sorted(pictures)]:
                z.writestr(str(p.relative_to(pack.OUT)), p.read_bytes())
        with zipfile.ZipFile(dest) as z:
            assert len(z.namelist()) == 82 and z.testzip() is None
    print("Verified 80 unique sheets, dates, blank answers and both reviewer archives.")


if __name__ == "__main__":
    main()
