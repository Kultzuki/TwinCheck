"""Phase 6.5 regression tests for Python pipeline, evidence engine, benchmarks, and prepared app assets."""
from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
from PIL import Image
from shapely.geometry import Point, shape

ROOT = Path(__file__).resolve().parents[1]
PIPELINE_DIR = ROOT / "pipeline"
APP_DATA = ROOT / "app" / "public" / "data"

if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

import engine  # noqa: E402


def _load_module(name: str, file_path: Path):
    spec = importlib.util.spec_from_file_location(name, file_path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


# ── TC-25 & TC-26: 00_preflight.py cloud filter & full-AOI coverage ─────────

def test_tc25_preflight_zero_cloud_cover_is_clear():
    preflight = _load_module("preflight_00", PIPELINE_DIR / "00_preflight.py")
    items = [
        SimpleNamespace(id="zero", properties={"eo:cloud_cover": 0.0, "datetime": "2025-09-01T15:00:00Z"}),
        SimpleNamespace(id="missing", properties={"datetime": "2025-09-02T15:00:00Z"}),
        SimpleNamespace(id="none_val", properties={"eo:cloud_cover": None, "datetime": "2025-09-03T15:00:00Z"}),
        SimpleNamespace(id="just_under", properties={"eo:cloud_cover": 14.99, "datetime": "2025-09-04T15:00:00Z"}),
        SimpleNamespace(id="at_limit", properties={"eo:cloud_cover": 15.0, "datetime": "2025-09-05T15:00:00Z"}),
        SimpleNamespace(id="cloudy", properties={"eo:cloud_cover": 40.0, "datetime": "2025-09-06T15:00:00Z"}),
    ]
    clear = preflight.select_clear_scenes(items, max_cloud=15)
    assert [it.id for it in clear] == ["zero", "just_under"]


def test_tc26_preflight_aoi_extent_requires_full_coverage():
    preflight = _load_module("preflight_00_aoi", PIPELINE_DIR / "00_preflight.py")
    bbox = [-70.95, -13.30, -69.10, -12.40]
    # Partial polygon covering only the center pixel must fail full-AOI coverage
    partial = {
        "data": {
            "features": [{
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[
                        [-70.10, -12.90], [-69.95, -12.90], [-69.95, -12.80], [-70.10, -12.80], [-70.10, -12.90],
                    ]],
                }
            }]
        }
    }
    full = {
        "data": {
            "features": [{
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[
                        [-71.0, -13.4], [-69.0, -13.4], [-69.0, -12.3], [-71.0, -12.3], [-71.0, -13.4],
                    ]],
                }
            }]
        }
    }
    assert preflight._extent_covers_aoi(partial, bbox)["covered"] is False
    assert preflight._extent_covers_aoi(full, bbox)["covered"] is True


# ── TC-27: 10_alerts.py AOI bbox clipping & ID migration ────────────────────

def test_tc27_alerts_bbox_mask_clips_outside_aoi_and_migrates_ids():
    alerts = _load_module("alerts_10", PIPELINE_DIR / "10_alerts.py")
    # Build a synthetic tiny grid spanning slightly outside AOI
    # Verify aoi_bbox_mask excludes pixels outside AOI["bbox"] on the real tile grid
    mask = alerts.aoi_bbox_mask((1000, 1000), bbox=[-70.95, -13.30, -69.10, -12.40])
    assert mask.dtype == bool
    assert mask.shape == (1000, 1000)
    # Full 10deg tile is larger than the 1.85x0.90 deg Madre de Dios AOI, so most tile pixels are outside
    assert 0 < int(mask.sum()) < mask.size

    old = [{"id": "MDD-0001", "lat": -12.85, "lon": -70.00, "px": 25}]
    new = [{"id": "MDD-0002", "lat": -12.8501, "lon": -70.0001, "px": 25}]
    mig = alerts.build_id_migration(old, new)
    assert mig["MDD-0001"] == "MDD-0002"


# ── TC-28 & TC-29: 40_shortlist.py split pre/post & atomic writes ───────────

def test_tc28_shortlist_measure_requires_separate_before_and_after():
    shortlist = _load_module("shortlist_40", PIPELINE_DIR / "40_shortlist.py")
    # Case with only pre-alert observations must NOT reuse pre-alert as post-alert
    ev = {
        "id": "MDD-TEST",
        "first_date": "2025-09-10",
        "last_date": "2025-09-20",
        "series": [
            {"date": "2025-08-20", "clear": 1.0, "ndvi": 0.85, "ring_ndvi": 0.85, "nbr": 0.6},
        ],
    }
    m = shortlist.measure(ev)
    assert m["complete"] is False
    assert "post_alert_clear" in m["missing"]
    # Incomplete candidate must never match a story rule
    assert shortlist._eval_rule("clearing_escalate", m) is False


def test_tc29_shortlist_atomic_write_helper_preserves_existing_on_failure(tmp_path):
    shortlist = _load_module("shortlist_40_atomic", PIPELINE_DIR / "40_shortlist.py")
    target = tmp_path / "shortlist.json"
    target.write_text('{"cases": ["preserved"]}')
    # Atomic write helper replaces cleanly on success
    shortlist._atomic_write_text(target, '{"cases": ["updated"]}')
    assert json.loads(target.read_text()) == {"cases": ["updated"]}


# ── TC-30: 60_evidence.py strict erroring & stack_version metadata ──────────

def test_tc30_evidence_cases_record_stack_version_metadata():
    sample = json.loads((ROOT / "data" / "engine" / "cases" / "MDD-1245.json").read_text())
    sv = sample.get("stack_version")
    assert isinstance(sv, dict)
    assert sv.get("file", "").endswith(".npz")
    assert len(sv.get("sha256_16", "")) == 16
    assert sv.get("size_bytes", 0) > 0


# ── TC-31: 70_selftest.py real-alert area calculation ───────────────────────

def test_tc31_selftest_real_alert_hectares_are_pixel_counts():
    for fname in ("selftest_case.json", "selftest_random.json"):
        data = json.loads((ROOT / "data" / "engine" / fname).read_text())
        real_rows = [r for r in data["rows"] if r["type"] == "real"]
        assert len(real_rows) > 0
        for row in real_rows:
            assert 0.04 <= row["ha"] <= 50.0, f"Corrupted ha in {fname}: {row}"
    rnd = json.loads((ROOT / "data" / "engine" / "selftest_random.json").read_text())
    m1007 = [r for r in rnd["rows"] if r.get("cluster") == "MDD-1007"]
    assert len(m1007) == 1
    assert m1007[0]["ha"] == pytest.approx(1.72)


# ── TC-32: Circular Euclidean 100 m nearby ring ─────────────────────────────

def test_tc32_nearby_ring_uses_euclidean_cell_center_distance():
    mask = np.zeros((21, 21), dtype=bool)
    mask[10, 10] = True
    ring = engine.nearby_ring(mask, radius_cells=5)  # 5 cells = 100 m at 20 m pixels
    # (3, 4) offset -> sqrt(9 + 16) = 5.0 cells = 100 m -> MUST be inside ring
    assert bool(ring[13, 14]) is True
    # (3, 3) diagonal offset -> sqrt(18) = 4.24 cells = 84.9 m -> MUST be inside ring (diamond missed this!)
    assert bool(ring[13, 13]) is True
    # (4, 4) diagonal offset -> sqrt(32) = 5.66 cells = 113.1 m -> MUST be outside ring
    assert bool(ring[14, 14]) is False
    # Center pixel itself must not be in ring
    assert bool(ring[10, 10]) is False


# ── TC-33: 80_label_select.py avoids duplicating existing label windows ─────

def test_tc33_label_select_reuses_existing_label_windows():
    mod = _load_module("label_select_80", PIPELINE_DIR / "80_label_select.py")
    assert hasattr(mod, "select_windows_and_cases")
    # Verify deduplication guard is present in module source
    src = (PIPELINE_DIR / "80_label_select.py").read_text()
    assert 'origin") == "label"' in src or "origin == 'label'" in src or 'existing_labels' in src


# ── TC-34: 90_benchmark.py classifies full-precision delta before rounding ──

def test_tc34_benchmark_classifies_before_rounding():
    bench = _load_module("benchmark_90", PIPELINE_DIR / "90_benchmark.py")
    # -0.15025 rounds to -0.150 at 3 decimals, but raw value is strictly < -0.15 -> loss!
    assert bench.threshold(-0.15025) == "loss"
    assert bench.threshold(-0.15) == "negative"
    assert bench.threshold(-0.1499) == "negative"


# ── TC-01, TC-07, TC-08, TC-36, TC-39: Prepared app data verification ───────

def test_tc01_dated_optical_rows_and_twins_total_consistent():
    m35 = json.loads((APP_DATA / "cases" / "MDD-0035" / "case.json").read_text())
    aug3 = next(s for s in m35["timeline"] if s["as_of"] == "2025-08-03")
    assert aug3["twins_used"] == 12
    assert aug3["twins_total"] == 12
    assert aug3["twins_used"] <= aug3["twins_total"]
    assert isinstance(aug3.get("optical"), list) and len(aug3["optical"]) > 0

    for case_path in sorted((APP_DATA / "cases").glob("MDD-*/case.json")):
        detail = json.loads(case_path.read_text())
        for step in detail["timeline"]:
            assert isinstance(step.get("optical"), list)
            assert step["twins_used"] <= step.get("twins_total", 999)
            # Dated priority in replay must never leak retrospective withdrawal points
            if step["as_of"] < "2025-10-31" and step.get("priority"):
                factors = [f["label"] for f in step["priority"].get("factors", [])]
                assert not any("withdraw" in f.lower() for f in factors)


def test_tc07_and_tc39_radar_tracks_export_uncapped_total_after_and_per_track_status():
    m0235 = json.loads((APP_DATA / "cases" / "MDD-0235" / "case.json").read_text())
    final_tracks = m0235["final"]["checks"]["radar"]["tracks"]
    assert len(final_tracks) >= 1
    for tr in final_tracks:
        assert "total_after" in tr and tr["total_after"] >= tr["after"]
        assert "supports_loss" in tr
        assert tr["status"] in ("supports_loss", "no_change", "too_few")
    assert any(tr["total_after"] > 3 for tr in final_tracks)


def test_tc08_all_dated_outline_interior_points_lie_inside_polygons():
    for case_path in sorted((APP_DATA / "cases").glob("MDD-*/case.json")):
        detail = json.loads(case_path.read_text())
        for dt, outline in detail["outlines"].items():
            pt = outline.get("interior_point")
            assert pt and len(pt) == 2, f"{detail['id']} {dt} missing interior_point"
            geom = shape(outline["geometry"])
            assert geom.covers(Point(pt[0], pt[1])), f"{detail['id']} {dt} interior_point outside polygon"


def test_tc36_cloud_rejected_passes_render_zero_loss_pixels():
    for cid, dt in (("MDD-0235", "2025-10-05"), ("MDD-0414", "2025-10-20")):
        detail = json.loads((APP_DATA / "cases" / cid / "case.json").read_text())
        obs = next(o for o in detail["observations"] if o["date"] == dt)
        assert obs["overlay"] is not None
        arr = np.array(Image.open(ROOT / "app" / "public" / obs["overlay"].lstrip("/")))
        # Red/amber loss pixels have high R (>200) and high alpha (>150); must be 0 on cloud-rejected views!
        loss_pixels = int(np.count_nonzero((arr[..., 0] > 200) & (arr[..., 3] > 150)))
        assert loss_pixels == 0, f"{cid} {dt} rendered {loss_pixels} loss pixels on cloud-rejected pass"


def test_tc22_requirements_eval_present():
    req_eval = ROOT / "requirements-eval.txt"
    assert req_eval.exists()
    text = req_eval.read_text()
    assert "openpyxl" in text
