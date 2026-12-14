"""Backend tests: tag rules, extraction on synthetic PDFs, simulator, agents."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

API_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_ROOT))

from app.document_engine import sample_pid
from app.document_engine.extractor import process_document
from app.document_engine.tag_rules import classify_tag, find_tags, normalize_tag
from app.simulation.engine import run_scenario


def test_tag_classification():
    assert classify_tag("PT-101")[0] == "instrument"
    assert classify_tag("PT-101")[1] == "Pressure Transmitter"
    assert classify_tag("FCV-101")[2] == "101"
    assert classify_tag("TK-101")[0] == "equipment"
    assert classify_tag("FLT-101")[1] == "Filter Vessel"


def test_find_and_normalize():
    text = "LOOP PT-101 AND FT-102 AND TK-101"
    assert find_tags(text) == ["PT-101", "FT-102", "TK-101"]
    assert normalize_tag("pt - 101") == "PT-101"
    assert normalize_tag("nonsense") is None


@pytest.fixture(scope="module")
def drawings(tmp_path_factory):
    base = tmp_path_factory.mktemp("drawings")
    return sample_pid.generate_all(base)


def test_rev_a_extraction_has_tags(drawings):
    result = process_document(drawings["rev_a"])
    tags = {e.tag for e in result.extractions}
    assert "PT-101" in tags
    assert "TK-101" in tags
    assert "FCV-101" in tags
    assert result.page_count == 4
    assert all(e.x1 > e.x0 for e in result.extractions)


def test_rev_b_has_changes(drawings):
    a = {e.tag for e in process_document(drawings["rev_a"]).extractions}
    b = {e.tag for e in process_document(drawings["rev_b"]).extractions}
    assert "AIT-101" in b  # added
    assert "NRV-201" in a and "NRV-201" not in b  # removed


def test_simulation_scenarios():
    normal = run_scenario("normal", steps=10)
    assert normal["simulated"] is True
    assert normal["final"]["flow_raw_m3h"] > 0
    trip = run_scenario("pump_trip", steps=50)
    assert trip["final"]["flow_raw_m3h"] == 0
    assert any(a["code"] == "P101_TRIP" for a in trip["alarms"])
    clog = run_scenario("filter_clogging", steps=50)
    assert clog["final"]["filter_dp_bar"] > 0.2
    drift = run_scenario("transmitter_drift", steps=50)
    assert abs(drift["final"]["pt101_reading_bar"] - drift["final"]["pressure_raw_bar"]) > 0.01
