import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import engine
from common import day_number

N = 300
DATES = ["2025-07-01", "2025-07-11", "2025-07-21", "2025-08-10", "2025-08-20"]


def scene():
    rng = np.random.default_rng(1)
    ndvi = .85 + rng.normal(0, .01, (5, N, N)).astype("float32")
    nbr = .65 + rng.normal(0, .01, (5, N, N)).astype("float32")
    flat = lambda v, t="float32": np.full((N, N), v, t)
    layers = {"season_prior": flat(-.02), "treecover": flat(95, "uint8"), "dem": flat(300), "slope": flat(3),
              "lossyear": flat(0, "uint8"), "water_occ": flat(0, "uint8"), "water_m": flat(9999), "road_m": flat(9999),
              "alert_old": flat(False, bool), "alert_unknown": flat(False, bool),
              "alert_day": flat(engine.NO_ALERT, "uint16"), "alert_high_day": flat(engine.NO_ALERT, "uint16")}
    foot = np.zeros((N, N), bool)
    foot[148:153, 148:154] = True
    return engine.Site(DATES, [d + "T18:00:00Z" for d in DATES], ndvi, nbr, layers), foot


def run(site, foot, as_of="2025-08-31"):
    twins = engine.select_twins(site, foot, "2025-08-05")
    return twins, engine.compare(site, foot, twins, "2025-08-05", as_of)


def test_twins_are_spread_out_and_within_range():
    site, foot = scene()
    twins, _ = run(site, foot)
    assert len(twins) == 12
    assert len({t["sector"] for t in twins}) >= 6
    assert all(300 < t["distance_m"] <= 5000 for t in twins)


def test_twins_avoid_past_loss():
    site, foot = scene()
    site.layers["lossyear"][:, :140] = 20
    assert all(148 + t["dx"] >= 139 for t in run(site, foot)[0])


def test_clearing_stands_out_but_shared_browning_does_not():
    site, foot = scene()
    site.ndvi[3:] -= .2
    site.nbr[3:] -= .2
    row = run(site, foot)[1][-1]
    assert row["change"] == pytest.approx(-.2, abs=.02) and abs(row["gap"]) < .02 and row["lost_share"] == 0
    site.ndvi[4][foot] -= .4
    site.nbr[4][foot] -= .4
    row = run(site, foot)[1][-1]
    assert row["gap"] < -.35 and row["lost_share"] == 1 and row["twin_lost_share"] == 0


def test_image_is_ignored_until_it_was_produced():
    site, foot = scene()
    site.known[3] = "2025-08-25T00:00:00Z"
    assert [r["date"] for r in run(site, foot, "2025-08-24")[1]] == ["2025-08-20"]
    assert len(run(site, foot, "2025-08-25")[1]) == 2


def test_cloud_gives_no_comparison():
    site, foot = scene()
    site.ndvi[4][foot] = np.nan
    row = run(site, foot)[1][-1]
    assert row["clear"] == 0 and "gap" not in row


def test_only_high_confidence_alerts_remove_a_twin():
    site, foot = scene()
    twins, _ = run(site, foot)
    p = engine.shifted(foot, twins[0]["dy"], twins[0]["dx"])
    site.layers["alert_day"][p] = day_number("2025-08-08")
    assert run(site, foot)[1][-1]["twins"] == 12
    site.layers["alert_high_day"][p] = day_number("2025-08-15")
    rows = run(site, foot)[1]
    assert [r["twins"] for r in rows] == [12, 11]


def test_future_images_do_not_change_twins():
    site, foot = scene()
    before = run(site, foot)[0]
    site.ndvi[3:] = .1
    assert run(site, foot)[0] == before


def assess(site, foot, as_of="2025-08-31", **kw):
    return engine.assess(site, foot, "2025-08-05", as_of, **kw)


def test_reading_follows_the_evidence():
    site, foot = scene()
    assert assess(site, foot)["reading"] == "no_loss_seen"
    for a in (site.ndvi, site.nbr):
        a[3][foot] -= .4
    assert assess(site, foot, "2025-08-10")["reading"] == "possible_loss"
    for a in (site.ndvi, site.nbr):
        a[4][foot] -= .4
    assert assess(site, foot)["reading"] == "loss_supported"


def test_more_cloud_never_becomes_evidence():
    site, foot = scene()
    site.ndvi[3:] = site.nbr[3:] = np.nan
    result = assess(site, foot)
    assert result["reading"] == "not_enough_evidence" and result["checks"]["cloud"]["status"] == "no_view"


def test_bare_ground_is_not_called_forest_loss():
    site, foot = scene()
    site.ndvi[:, foot] = .1
    assert assess(site, foot)["reading"] == "not_forest_before"


def test_radar_drop_is_judged_against_twins_and_production_time():
    site, foot = scene()
    dates = [f"2025-{m:02d}-{d:02d}" for m, d in ((5, 1), (5, 13), (6, 1), (6, 13), (7, 1), (7, 13), (8, 8), (8, 14), (8, 20))]
    vh = np.full((9, 200, 200), .05, "float32")
    w = engine.radar_weight(foot) > 0
    vh[6:] *= .8
    site.radar = {"149": {"vh": vh, "dates": dates, "known": [d + "T20:00:00Z" for d in dates]}}
    assert assess(site, foot)["checks"]["radar"]["status"] == "no_change"
    vh[6:, w] *= .5
    assert assess(site, foot)["checks"]["radar"]["status"] == "supports_loss"
    site.radar["149"]["known"][8] = "2025-09-27T09:00:00Z"
    assert assess(site, foot)["checks"]["radar"]["status"] == "not_enough"


def test_fire_after_loss_is_reported_as_context_only():
    site, foot = scene()
    result = assess(site, foot, fires=["2025-08-15"])
    assert result["checks"]["fire"]["status"] == "nearby" and result["reading"] == "no_loss_seen"


def test_clearing_beside_the_outline_is_reported_without_changing_the_reading():
    site, foot = scene()
    for a in (site.ndvi, site.nbr):
        a[3:, 148:153, 155:158] -= .4
    result = assess(site, foot)
    assert result["reading"] == "no_loss_seen"
    assert result["checks"]["nearby"] == {"status": "loss_beside_alert", "lost_ha": .6, "within_m": 100}


def test_one_bad_image_is_dropped_once_a_clean_view_follows():
    site, foot = scene()
    for a in (site.ndvi, site.nbr):
        a[3][foot] -= .4
    assert assess(site, foot, "2025-08-10")["reading"] == "possible_loss"
    assert assess(site, foot)["reading"] == "no_loss_seen"


def test_later_fire_retires_a_twin_without_leaking_its_date():
    site, foot = scene()
    t = run(site, foot)[0][0]
    patch = engine.shifted(foot, t["dy"], t["dx"])
    site.layers["fire_day"] = np.full(foot.shape, engine.NO_ALERT, "uint16")
    site.layers["fire_day"][patch] = day_number("2025-08-14")
    early = assess(site, foot, "2025-08-10")
    assert all("disturbed_day" not in twin for twin in early["twins"])
    assert [r["twins"] for r in assess(site, foot)["optical"]] == [12, 11]


def test_partial_cloud_does_not_expand_loss_to_hidden_cells():
    site, foot = scene()
    for cube in (site.ndvi, site.nbr):
        cube[3:, foot] -= .5
        cube[4, 148, 148:154] = np.nan
    result = assess(site, foot)
    assert result["forest_ha"] == 1.2
    assert result["lost_ha"] == .96


def test_four_twins_cannot_support_a_loss_or_area_estimate():
    site, foot = scene()
    for cube in (site.ndvi, site.nbr):
        cube[3:, foot] -= .5
    result = assess(site, foot, twins=run(site, foot)[0][:4])
    assert result["confidence"] == "low"
    assert result["reading"] == "not_enough_evidence"
    assert result["lost_ha"] is None


def test_no_data_tree_cover_cannot_supply_twins():
    site, foot = scene()
    site.layers["treecover"][:] = 255
    assert not run(site, foot)[0]


def test_future_acquisition_and_missing_production_are_skipped():
    assert engine.usable(["2025-09-12", "2025-08-02"], ["2025-08-01", ""], "2025-08-20") == []


def test_masked_radar_cells_are_not_treated_as_zero_brightness():
    _, foot = scene()
    vh = np.full((2, 200, 200), .1, "float32")
    vh[1, engine.radar_weight(foot) > 0] = np.nan
    db = engine.radar_series(vh, foot)
    assert db[0] == pytest.approx(-10)
    assert np.isnan(db[1])
