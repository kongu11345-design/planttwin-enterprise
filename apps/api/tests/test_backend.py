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


def test_live_scan_all_instruments():
    from app.twin import live
    from app.twin.instruments import INSTRUMENTS, SIGNAL_DI, SIGNAL_DO, SIGNAL_LOCAL

    project_id = 424242
    a = live.read_live(project_id)
    b = live.read_live(project_id)
    rows = b["instruments"]
    assert b["instrument_count"] == len(INSTRUMENTS) == 34
    assert {r["tag"] for r in rows} == set(INSTRUMENTS)
    assert b["scan"] == a["scan"] + 1
    prev = {r["tag"]: r for r in a["instruments"]}
    discrete = {t for t, i in INSTRUMENTS.items() if i.signal in (SIGNAL_DI, SIGNAL_DO)}
    for r in rows:
        inst = INSTRUMENTS[r["tag"]]
        assert r["quality"] not in ("over_range", "under_range"), r
        assert inst.range_min <= r["value"] <= inst.range_max, r
        if inst.signal == SIGNAL_LOCAL:
            assert r["ma"] is None
        elif r["tag"] not in discrete:
            assert r["ma"] is not None
            assert r["value"] != prev[r["tag"]]["value"], f"{r['tag']} did not change on a 1 Hz scan"
        else:
            assert r["value_text"] in ("RUN", "STOP")
            assert r["raw"] in (0, 1)
    meter = next(r for r in rows if r["tag"] == "DP-201")
    assert meter["value_text"].endswith("%") and meter["ma"] is not None
    valve = next(r for r in rows if r["tag"] == "PCV-101")
    assert 0.0 <= valve["value"] <= 100.0


def test_paused_run_does_not_freeze_live():
    from app.twin import live, registry
    from app.twin.process import Plant

    paused = Plant(project_id=777, scenario="normal")
    paused.run.running = False
    registry.remember(paused)
    try:
        a = live.read_live(777)
        assert a["source"] == "ambient"
        paused.run.running = True
        registry.touch(paused.run.run_id)
        b = live.read_live(777)
        assert b["source"] == "simulator"
        # loop PV is the controller's noisy measurement -> changes every scan
        assert b["loops"]["FIC-101"]["pv"] == next(
            r["value"] for r in b["instruments"] if r["tag"] == "FIC-101")
    finally:
        registry.forget(paused.run.run_id)


def test_mongo_record_simulation_run_upserts_by_run_id():
    from app import mongo

    calls = []

    class Coll:
        def create_index(self, *args, **kwargs):
            return "ok"

        def update_one(self, flt, upd, upsert=False):
            calls.append((flt, upd, upsert))

    class DB:
        simulation_runs = Coll()
        live_scans = Coll()

    class FakeClient:
        def __getitem__(self, name):
            return DB()

    assert mongo.record_simulation_run(7, {"run_id": "SIM-A", "label": "x"}, client=FakeClient()) is True
    flt, upd, upsert = calls[0]
    assert flt == {"project_id": 7, "run_id": "SIM-A"}
    assert upd["$set"]["project_id"] == 7 and upd["$set"]["run_id"] == "SIM-A"
    assert "updated_at" in upd["$set"]
    assert upsert is True
    # no run_id -> refused before touching the collection
    assert mongo.record_simulation_run(7, {"label": "no id"}, client=FakeClient()) is False


def test_topology_live_run_lookup():
    import pytest as _pytest
    from app.routers.twin import _live_snapshot
    from app.twin import registry
    from app.twin.process import Plant

    plant = Plant(project_id=808, scenario="normal")
    registry.remember(plant)
    try:
        snap = _live_snapshot(plant.run.run_id)
        assert snap["run_id"] == plant.run.run_id
        with _pytest.raises(Exception) as err:
            _live_snapshot("SIM-DOES-NOT-EXIST")
        assert getattr(err.value, "status_code", None) == 404
    finally:
        registry.forget(plant.run.run_id)


def test_mongo_sidecar_off_by_default(monkeypatch):
    # A local apps/api/.env may legitimately configure MONGODB_URI; the
    # "off by default" contract is about blank config, so blank it here.
    from app import mongo
    from app.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "mongodb_uri", "")
    monkeypatch.setattr(settings, "mongodb_telemetry_enabled", False)

    state = mongo.status()
    assert state["state"] == "not_configured"
    assert state["configured"] is False
    assert state["telemetry_enabled"] is False
    assert mongo.record_live_scan(1, {"scan": 1}) is False
    assert mongo.record_simulation_run(1, {"run_id": "SIM-X"}) is False
    assert mongo.ping() is False


def test_distribution_pressure_inside_transmitter_range():
    from app.twin.process import Plant

    plant = Plant(project_id=1, scenario="normal")
    for _ in range(60):
        plant.step(1, 1.0)
    assert 0.0 <= plant.s.p_distribution <= 10.0


def test_sensor_health_audit():
    from app.twin import sensor_health

    report = sensor_health.audit({"PT-101": [{"code": "AUD-DUP-PT-101"}]})
    assert report["simulated"] is True
    assert report["summary"]["total"] == 21
    assert report["summary"]["total"] == sum(report["summary"][k] for k in
                                             ("replace", "recalibrate", "plan_replacement", "ok"))
    # ranking: replace first, descending error ratio inside a status band
    assert [i["status"] for i in report["items"][:1]] == ["replace"]
    ratios = [i["error_ratio"] for i in report["items"] if i["status"] == "replace"]
    assert ratios == sorted(ratios, reverse=True)
    replace_tags = {i["tag"] for i in report["items"] if i["status"] == "replace"}
    assert replace_tags == {"PT-101", "PT-102", "LT-102"}
    plan = {i["tag"] for i in report["items"] if i["status"] == "plan_replacement"}
    assert plan == {"DPT-101"}
    # record issues attached to the matching tag only
    pt101 = next(i for i in report["items"] if i["tag"] == "PT-101")
    assert pt101["record_issues"] == [{"code": "AUD-DUP-PT-101"}]
    assert report["summary"]["with_record_issues"] == 1
    # deterministic vintage
    assert pt101["simulated_install_year"] == 2020
    assert pt101["age_years"] == report["audit_year"] - 2020
