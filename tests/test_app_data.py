"""Automated verification of offline application assets, CRS alignment, anti-leakage, and privacy."""
from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
APP_DATA = ROOT / "app" / "public" / "data"


def geom_bbox(geom: dict) -> tuple[float, float, float, float]:
    xs, ys = [], []

    def walk(coords):
        if isinstance(coords[0], (int, float)):
            xs.append(coords[0])
            ys.append(coords[1])
        else:
            for c in coords:
                walk(c)

    walk(geom["coordinates"])
    return min(xs), min(ys), max(xs), max(ys)


def haversine_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


@pytest.fixture(scope="module")
def manifest():
    path = APP_DATA / "cases_manifest.json"
    assert path.exists(), "Run scripts/prepare_app_data.py first"
    return json.loads(path.read_text())


def test_all_29_shortlist_cases_present(manifest):
    shortlist = json.loads((ROOT / "data" / "shortlist.json").read_text())["cases"]
    expected_ids = {c["id"] for c in shortlist}
    actual_ids = {c["id"] for c in manifest["cases"]}
    assert len(actual_ids) == 29
    assert actual_ids == expected_ids


def test_regional_context_assets_exist():
    ctx = APP_DATA / "context"
    for name in ("mdd_basemap.webp", "mdd_basemap.json", "parks.geojson", "rivers.geojson", "roads.geojson"):
        p = ctx / name
        assert p.exists() and p.stat().st_size > 100, f"Missing or empty context file {name}"
    parks = json.loads((ctx / "parks.geojson").read_text())
    names = {f["properties"]["name"] for f in parks["features"]}
    assert "Reserva Nacional Tambopata" in names
    assert "Reserva Comunal Amarakaeri" in names


def test_crs_alignment_and_asset_integrity(manifest):
    for summary in manifest["cases"]:
        cid = summary["id"]
        detail = json.loads((APP_DATA / "cases" / cid / "case.json").read_text())

        # Chip image bounds must strictly enclose every dated alert outline polygon
        cw, cs, ce, cn = detail["bounds"]["chip_bbox"]
        ww, ws, we, wn = detail["bounds"]["wide_bbox"]
        assert ww < cw < ce < we
        assert ws < cs < cn < wn

        assert detail["outlines"], f"{cid} missing outlines"
        for iso, outline in detail["outlines"].items():
            ow, os_, oe, on = geom_bbox(outline["geometry"])
            assert cw <= ow <= oe <= ce, f"{cid} outline {iso} outside chip longitude bounds"
            assert cs <= os_ <= on <= cn, f"{cid} outline {iso} outside chip latitude bounds"
            # Centroid of outline should be close to reported case lat/lon
            mid_lon, mid_lat = (ow + oe) / 2, (os_ + on) / 2
            dist = haversine_m(mid_lon, mid_lat, detail["lon"], detail["lat"])
            assert dist < 500, f"{cid} outline centroid {dist:.0f}m from case lon/lat"

        # Twins must sit inside the wide 11.5km window and within 250m..5500m of alert
        for twin in detail["twins"]:
            tw, ts, te, tn = geom_bbox(twin["geometry"])
            assert ww <= tw <= te <= we, f"{cid} twin {twin['id']} outside wide bounds"
            assert ws <= ts <= tn <= wn, f"{cid} twin {twin['id']} outside wide bounds"
            dist = haversine_m(twin["lon"], twin["lat"], detail["lon"], detail["lat"])
            assert 200 <= dist <= 5600, f"{cid} twin {twin['id']} unexpected distance {dist:.0f}m"
            assert (ROOT / "app" / "public" / twin["pre_image"].lstrip("/")).exists()
            assert (ROOT / "app" / "public" / twin["post_image"].lstrip("/")).exists()

        # Every observation image, thumb, and overlay referenced must exist
        assert len(detail["observations"]) >= 5
        for obs in detail["observations"]:
            assert (ROOT / "app" / "public" / obs["image"].lstrip("/")).exists()
            assert (ROOT / "app" / "public" / obs["thumb"].lstrip("/")).exists()
            if obs["overlay"]:
                assert (ROOT / "app" / "public" / obs["overlay"].lstrip("/")).exists()


def test_strict_no_future_evidence_leakage(manifest):
    for summary in manifest["cases"]:
        cid = summary["id"]
        detail = json.loads((APP_DATA / "cases" / cid / "case.json").read_text())
        steps = detail["timeline"]
        assert steps[0]["as_of"] == detail["first_date"]
        assert steps[-1]["as_of"] == "2025-10-31"
        for step in steps:
            as_of = step["as_of"]
            assert step["outline_date"] <= as_of
            assert "withdrawn_frac" not in step
            assert "curation_note" not in step
            checks = step["checks"]
            for d in [
                step.get("first_loss_seen"),
                checks["cloud"].get("last_clear"),
                checks["fire"].get("last"),
                *(t.get("last_date") for t in checks["radar"]["tracks"]),
            ]:
                if d:
                    assert d <= as_of, f"{cid}: future date {d} leaked into as_of {as_of}"
            lo = step.get("last_optical")
            if lo:
                assert lo["date"] <= as_of
                assert lo["known_at"][:10] <= as_of


def test_headline_mdd1245_timeline_fidelity():
    detail = json.loads((APP_DATA / "cases" / "MDD-1245" / "case.json").read_text())
    by_date = {s["as_of"]: s for s in detail["timeline"]}
    assert by_date["2025-09-01"]["reading"] == "not_enough_evidence"
    assert by_date["2025-09-02"]["reading"] == "possible_loss"
    assert by_date["2025-09-10"]["reading"] == "loss_supported"
    assert detail["final"]["lost_ha"] == pytest.approx(0.52)
    # Phase 6.5 (TC-32): circular Euclidean 100 m nearby ring includes diagonal cells (1.40 ha)
    assert detail["final"]["checks"]["nearby"]["lost_ha"] == pytest.approx(1.40)
    assert len(detail["twins"]) == 12


def test_priority_rubric_consistency(manifest):
    for c in manifest["cases"]:
        p = c["priority"]
        expected = min(100, sum(f["points"] for f in p["factors"]))
        assert p["score"] == expected
        assert p["tier"] in ("Urgent", "High", "Standard", "Low")


def test_validation_bundle_accuracy_and_privacy():
    val = json.loads((APP_DATA / "validation.json").read_text())
    assert val["phase2_heldout"]["controls_total"] == 480
    assert val["phase2_heldout"]["controls_flagged"] == 2
    assert val["phase3_agreement"]["total_cases"] == 80
    assert val["phase3_agreement"]["cohens_kappa_all"] == pytest.approx(0.691)
    assert val["phase3_scores"]["blind"]["end"]["full"]["f1"] == pytest.approx(0.9)
    assert val["phase3_scores"]["blind"]["end"]["basic"]["accuracy"] == pytest.approx(43 / 54)
    assert len(val["ledger"]) == 80

    # Ensure zero private label/reviewer files are copied into public/
    public_files = [p.name for p in APP_DATA.rglob("*")]
    for forbidden in ("selection.json", "key.json", "agreement.json", "originals.sha256"):
        assert forbidden not in public_files
