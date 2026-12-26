import importlib
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
bench = importlib.import_module("90_benchmark")
report = importlib.import_module("95_score")


def test_waiting_is_neither_negative_nor_correct():
    rows = [dict(label=l, at={"end":{"full":p}}) for l,p in (
        ("LOSS","loss"),("LOSS","negative"),("LOSS","wait"),("NO LOSS","wait"),
        ("NOT FOREST","negative"),("NO LOSS","loss"))]
    s = report.score(rows,"full")
    assert s["coverage"] == pytest.approx(4/6)
    assert s["accuracy"] == s["precision"] == s["recall"] == s["f1"] == .5
    assert s["correct"] == s["caught"] == pytest.approx(1/3)
    assert s["wait_loss"] == s["wait_other"] == 1


def test_no_positive_reference():
    s = report.score([dict(label="NO LOSS",at={"end":{"basic":"negative"}})],"basic")
    assert s["recall"] is None and s["precision"] is None and s["accuracy"]==1


def test_unresolved_cannot_enter_score():
    with pytest.raises(AssertionError):
        report.score([{"label":None}], "basic")


def test_loss_threshold_is_strict_and_wait_is_explicit():
    assert bench.threshold(-.15) == "negative"
    assert bench.threshold(-.151) == "loss"
    assert bench.threshold(None) == "wait"


def test_twin_subtraction_and_full_wait():
    result = dict(reading="possible_loss",optical=[dict(change=-.2,gap=-.04)],
                  checks=dict(radar=dict(status="no_change"),river=dict(status="forest_before")))
    s = bench.classify(result)
    assert s["twins"]=="negative" and s["matched"]=="loss" and s["full"]=="wait"
