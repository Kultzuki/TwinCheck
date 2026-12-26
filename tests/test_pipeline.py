import importlib
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import common

alerts = importlib.import_module("10_alerts")
context = importlib.import_module("20_context")


def test_day_number_round_trip():
    assert common.day_number("2015-01-01") == 1
    assert common.day_iso(common.day_number("2025-09-20")) == "2025-09-20"


def test_tile_round_trip():
    x, y = common.lonlat_to_tile(-69.95, -12.95, 14)
    assert common.tile_to_lonlat(x, y, 14) == pytest.approx((-69.95, -12.95))


def test_cluster_joins_small_gaps_and_reports_withdrawn_share():
    mask = np.zeros((60, 60), bool)
    mask[10:20, 10:20] = mask[10:20, 22:32] = True
    mask[50, 50] = True
    withdrawn = np.zeros_like(mask)
    withdrawn[10:20, 10:20] = True
    days = np.where(mask, common.day_number("2025-08-05"), 0)
    out = alerts.clusters(mask, days, mask, withdrawn, mask, "T")
    assert len(out) == 1
    assert out[0]["withdrawn_frac"] == .5
    assert out[0]["area_ha"] == pytest.approx(200 * alerts.PX_HA, abs=.01)


def test_shadow_falls_on_side_away_from_sun():
    dem = np.zeros((101, 101), "float32")
    dem[:, 50] = 400
    flat = np.zeros_like(dem)
    _, cast, elevation = context.shadow(dem, flat, flat, "2025-08-03")
    # Morning sun is in the north-east, so a north-south ridge shades ground to its west.
    assert 40 < elevation < 60
    assert cast[60, 45] and not cast[60, 55]


def test_aspect_facing_sun_is_brighter():
    slope = np.full((5, 5), np.deg2rad(30))
    dem = np.zeros((5, 5), "float32")
    toward, _, _ = context.shadow(dem, slope, np.full((5, 5), np.deg2rad(45)), "2025-08-03")
    away, _, _ = context.shadow(dem, slope, np.full((5, 5), np.deg2rad(225)), "2025-08-03")
    assert toward.mean() > away.mean()


def test_replay_excludes_revisions_only_visible_in_newer_snapshot(monkeypatch):
    import sites
    original = np.zeros((3, 4), "uint16")
    original[0] = 4000
    pixels = np.array([[0]*4 + [1]*4, list(range(4))*2, [4000]*8, [0]*8])
    monkeypatch.setattr(sites, "original_snapshot", lambda: {"old": (original, None)})
    monkeypatch.setattr(sites, "alert_pixels", lambda: {"origin": [0, 0, 14], "test": pixels})
    monkeypatch.setattr(sites, "tile_to_lonlat", lambda x, y, z: (10, -y*256*20))
    monkeypatch.setattr(sites.context, "TO_UTM", lambda x, y: (x, y))
    assert sites.outline_days("test", (0, 0), 2, original=True).tolist() == [[4000, 0], [0, 0]]
