"""Retry the failed parts recorded by the three December labelling workers."""
import importlib
import time
from concurrent.futures import ThreadPoolExecutor
from functools import cache

import numpy as np

from common import AOI, CACHE, CFG

st = importlib.import_module("50_stacks")


def jobs():
    for k in (1, 2, 3):
        errors = []
        for line in (CACHE / f"resume_{k}.log").read_text().splitlines():
            if "gave up on " in line:
                errors.append(line.split("gave up on ")[1].split()[0])
            if line.startswith("LAB-") and " optical " in line:
                yield line.split()[0], errors
                errors = []


@cache
def scenes(year):
    cat = st.Client.open(CFG["pc_stac"])
    window = st.E["prior_window" if year == "2024" else "s2_window"]
    return [i for i in cat.search(collections=["sentinel-2-l2a"], bbox=AOI["bbox"],
                                  datetime="/".join(window)).items()
            if "_T19" in i.id and i.properties["eo:cloud_cover"] <= st.E["max_scene_cloud"]]


def optical(z, site, dates, pool):
    for year in sorted({d[:4] for d in dates}):
        prior = year == "2024"
        items = [i for i in scenes(year) if i.id.split("_")[2][:8] in dates]
        if not dates_for_year(dates, year) <= {i.id.split("_")[2][:8] for i in items}:
            raise ValueError("catalogue missing date")
        result = st.sentinel2(site, items, pool, strict=True)
        if result is None:
            continue
        ds, known, ids, chips, masks = result
        if prior:
            fields = {"prior_ndvi": st.season_reference(ds, chips, masks)["prior_ndvi"]}
            key = "prior_dates"
        else:
            fields = dict(s2=chips, s2_mask=masks, s2_known=known, s2_scenes=ids)
            key = "s2_dates"
        old = z[key].tolist()
        merged = sorted(set(ds) | set(old))
        for name, fresh in fields.items():
            z[name] = np.asarray([fresh[ds.index(d)] if d in ds else z[name][old.index(d)] for d in merged])
        z[key] = np.array(merged)
        if prior:
            v = z["prior_ndvi"].astype("float32")
            z["season_prior"] = (np.nanmedian(v[[d[5:] >= "09-01" for d in merged]], 0)
                                 - np.nanmedian(v[[d[5:] <= "07-31" for d in merged]], 0))
        print(site["id"], year, "restored dates", sorted(set(ds)-set(old)), flush=True)


def dates_for_year(dates, year):
    return {d for d in dates if d.startswith(year)}


def repair(site, errors, pool):
    path = CACHE / "stacks" / (site["id"] + ".npz")
    with np.load(path) as src:
        z = dict(src)
    dates = {e.split("_")[2][:8] for e in errors if e.startswith("S2")}
    optical(z, site, dates, pool)
    tracks = {e.split("_T")[1][:3] for e in errors if e.startswith("OPERA")}
    if tracks:
        cat = [g for g in st.radar_catalogue() if g["track"] in tracks]
        for t, r in st.Radar(strict=True).stacks(site, cat, pool).items():
            key = "vh_" + t
            if not set(z.get(key+"_dates", [])).issubset(r["dates"]):
                raise ValueError("radar coverage regression")
            z.update({key:r["vh"], key+"_dates":r["dates"], key+"_known":r["known"]})
    tmp = path.with_suffix(".repair.npz")
    np.savez_compressed(tmp, **z)
    with np.load(tmp) as check:
        for name in z:
            np.testing.assert_array_equal(z[name], check[name])
    backup = path.with_suffix(".before-repair")
    if not backup.exists():
        backup.hardlink_to(path)
    tmp.replace(path)


def main():
    sites = {s["id"]:s for s in st.windows() if s["kind"] == "label"}
    done = set()
    with ThreadPoolExecutor(3) as pool:
        while done != set(sites):
            for sid, errors in jobs():
                if sid in done:
                    continue
                try:
                    if errors:
                        print(sid, "retrying", len(errors), "reads", flush=True)
                        repair(sites[sid], errors, pool)
                    done.add(sid)
                    print(sid, "checked", flush=True)
                except Exception as exc:
                    print(sid, "will retry", type(exc).__name__, flush=True)
            if done != set(sites):
                time.sleep(60)


if __name__ == "__main__":
    main()
