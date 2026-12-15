"""Live smoke test against the FastAPI app with a fresh temp database.

v3 extends the v2 pass over the document/register/agent surface with the twin
surface: instruments, PLC, loops, commissioning, calibration and the live
simulation registry. Every v3 block asserts, so a regression fails the script
instead of printing a line nobody reads.
"""
import os
import sys
import tempfile
from pathlib import Path

API_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(API_ROOT))

tmp = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{tmp/'test.db'}"
os.environ["UPLOAD_DIR"] = str(tmp / "uploads")
os.environ["REPORT_DIR"] = str(tmp / "reports")

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402

failures: list[str] = []


def check(name: str, cond: bool, detail: str = "") -> None:
    if cond:
        print(f"  ok   {name}" + (f"  ({detail})" if detail else ""))
    else:
        print(f"  FAIL {name}" + (f"  ({detail})" if detail else ""))
        failures.append(name)


def get(client, path):
    r = client.get(path)
    if r.status_code != 200:
        raise SystemExit(f"GET {path} -> {r.status_code} {r.text[:200]}")
    return r.json()


def post(client, path, payload=None):
    r = client.post(path, json=payload) if payload is not None else client.post(path)
    if r.status_code != 200:
        raise SystemExit(f"POST {path} -> {r.status_code} {r.text[:200]}")
    return r.json()


with TestClient(app) as client:
    print("== v2 surface ==")
    h = client.get("/api/health").json()
    check("health", h["status"] == "ok" and h["version"] == "3.0.0", f"v{h['version']}")
    projects = get(client, "/api/projects")
    pid = projects[0]["id"]
    dash = get(client, f"/api/projects/{pid}/dashboard")
    m = dash["metrics"]
    check("dashboard metrics", m["extracted_tags"] >= 38 and m["equipment_records"] == 41,
          f"{m['extracted_tags']} tags / {m['equipment_records']} equipment")
    drawings = get(client, f"/api/projects/{pid}/drawings")
    rev_a = next(d for d in drawings if d["revision"] == "A")
    exts = get(client, f"/api/drawings/{rev_a['id']}/extractions")
    check("extraction", len(exts) > 20, f"{len(exts)} extractions")
    tags = get(client, f"/api/projects/{pid}/tags")
    check("tag register", len(tags) >= 38, f"{len(tags)} tags")
    findings = get(client, f"/api/projects/{pid}/findings")
    check("findings", len(findings) >= 5, f"{len(findings)} findings")
    runs = get(client, f"/api/projects/{pid}/agents/runs")
    check("agent workflow", len(runs) == 1 and len(runs[0]["steps"] or []) >= 7,
          f"{len(runs)} run, {len(runs[0]['steps'] or [])} steps")
    thread = get(client, f"/api/thread/{pid}/PT-101")
    check("digital thread", len(thread["nodes"]) >= 4, f"{len(thread['nodes'])} nodes")
    for kind in ("pdf", "xlsx", "pptx"):
        r = client.post(f"/api/projects/{pid}/reports/{kind}")
        check(f"report {kind}", r.status_code == 200 and r.json().get("bytes", 0) > 2000,
              str(r.json().get("bytes")))

    print("== twin: instruments and library ==")
    inst = get(client, f"/api/projects/{pid}/twin/instruments")
    check("instruments", len(inst["instruments"]) >= 30, f"{len(inst['instruments'])} instruments")
    one = get(client, f"/api/projects/{pid}/twin/instruments/PT-101")
    check("instrument detail", one["tag"] == "PT-101" and len(one["signal_chain"]) >= 5,
          f"{len(one['signal_chain'])} chain stages")
    lib = get(client, f"/api/projects/{pid}/twin/library")
    check("library 22 types", lib["count"] == 22, f"{lib['count']} types")
    check("library rule text", bool(lib["rule"]))

    print("== twin: plc ==")
    plc = get(client, f"/api/projects/{pid}/twin/plc?scenario=normal")
    check("racks", len(plc["racks"]) >= 2, f"{len(plc['racks'])} racks")
    check("io channels", len(plc["channels"]) >= 25, f"{len(plc['channels'])} channels")
    check("logic program", len(plc["program"]) >= 8, f"{len(plc['program'])} blocks")
    check("no expression errors", plc["errors"] == {}, str(plc["errors"]))
    ai = [c for c in plc["channels"] if c["kind"] == "AI"]
    check("AI raw scaling", all(0 <= c["raw"] <= 27648 for c in ai), f"{len(ai)} AI channels")
    seq = get(client, f"/api/projects/{pid}/twin/plc/sequences?scenario=normal")
    check("startup sequence", len(seq["startup"]["steps"]) >= 6,
          f"{len(seq['startup']['steps'])} steps")
    ce = get(client, f"/api/projects/{pid}/twin/cause-effect")
    check("cause-effect matrix", len(ce["rows"]) >= 6 and len(ce["effects"]) >= 4,
          f"{len(ce['rows'])}x{len(ce['effects'])}")
    check("every cause has an effect",
          all(any(v for v in r["effects"].values()) for r in ce["rows"]))

    print("== twin: loops ==")
    loops = get(client, f"/api/projects/{pid}/twin/loops")
    check("four loops", len(loops["loops"]) == 4, ", ".join(l["tag"] for l in loops["loops"]))
    res = post(client, f"/api/projects/{pid}/twin/loops/simulate",
               {"loop": "FIC-101", "tuning": {"kp": 1.6, "ki": 0.18, "kd": 0}, "seconds": 180})
    check("step response", len(res["trace"]["pv"]) > 50 and res["metrics"]["overshoot_pct"] < 20,
          f"overshoot {res['metrics']['overshoot_pct']:.1f} %")
    cmp_ = post(client, f"/api/projects/{pid}/twin/loops/compare",
                {"loop": "FIC-101", "seconds": 180,
                 "a": {"kp": 0.9, "ki": 0.08, "kd": 0}, "b": {"kp": 3.2, "ki": 0.5, "kd": 0}})
    check("A/B compare", cmp_["a"]["metrics"]["settling_time_s"] != cmp_["b"]["metrics"]["settling_time_s"])
    what = post(client, f"/api/projects/{pid}/twin/what-if",
                {"scenario": "normal", "seconds": 180, "setpoints": {"FIC-101": 62.0}})
    check("what-if computes a delta", abs(what["delta"]["flow_m3h"]) > 0.5,
          f"dflow {what['delta']['flow_m3h']:+.2f} m3/h")

    print("== twin: alarms and investigation ==")
    al = get(client, f"/api/projects/{pid}/twin/alarms?scenario=fcv_stuck&seconds=180")
    check("alarm run", al["first_out"] is not None and len(al["alarms"]) >= 1,
          f"{len(al['alarms'])} alarms, first {al['first_out']['code'] if al['first_out'] else '-'}")
    check("first-out is earliest", al["first_out"]["t"] <= min(a["t"] for a in al["alarms"]) + 1e-6)

    print("== twin: commissioning ==")
    wf = get(client, f"/api/projects/{pid}/twin/commissioning/workflow")
    check("13-step workflow", len(wf["steps"]) == 13, f"{len(wf['steps'])} steps")
    acc = get(client, f"/api/projects/{pid}/twin/commissioning/acceptance")
    check("acceptance executes", acc["total"] >= 12, f"{acc['passed']}/{acc['total']} {acc['result']}")
    check("acceptance passes", acc["result"] == "PASS")
    acc2 = post(client, f"/api/projects/{pid}/twin/commissioning/acceptance")
    check("acceptance re-runs", acc2["result"] == "PASS", f"{acc2['passed']}/{acc2['total']}")
    lc = get(client, f"/api/projects/{pid}/twin/commissioning/loop-check?tag=FT-101")
    check("loop check 10 faults", len(lc["cases"]) == 10, f"{len(lc['cases'])} cases")
    st = get(client, f"/api/projects/{pid}/twin/commissioning/stroke?tag=FCV-101")
    check("valve stroke", len(st["rows"]) >= 10, f"{len(st['rows'])} rows, {st['result']}")
    pm = get(client, f"/api/projects/{pid}/twin/commissioning/pump?tag=P-101A")
    check("pump commissioning", len(pm["results"]) >= 4, f"{len(pm['results'])} checks")
    punch = get(client, f"/api/projects/{pid}/twin/commissioning/punch")
    check("punch list", "derived" in punch and "stored" in punch,
          f"{len(punch['derived'])} derived")

    print("== twin: calibration, maintenance, training ==")
    cal = get(client, f"/api/projects/{pid}/twin/calibration/PT-101?phase=as-found")
    check("calibration 5 points", len(cal["rows"]) == 5, f"{len(cal['rows'])} points, {cal['result']}")
    rec = post(client, f"/api/projects/{pid}/twin/calibration/PT-101?phase=as-left")
    check("calibration record", bool(rec.get("certificate")), str(rec.get("certificate")))
    sh = get(client, f"/api/projects/{pid}/twin/sensor-health")
    check("sensor health audit", sh["summary"]["total"] == 21
          and sh["summary"]["replace"] >= 1 and sh["simulated"] is True,
          f"{sh['summary']['replace']} replace, {sh['summary']['recalibrate']} recalibrate")
    check("sensor health ranking", sh["items"][0]["status"] == "replace"
          and sh["items"][0]["error_ratio"] >= sh["items"][1]["error_ratio"],
          f"{sh['items'][0]['tag']} first at {sh['items'][0]['error_ratio']}x")
    check("sensor health record issues", any(i["record_issues"] for i in sh["items"]),
          f"{sh['summary']['with_record_issues']} tags with findings")
    wo = get(client, f"/api/projects/{pid}/twin/work-orders")
    check("work orders seeded", len(wo) >= 3, f"{len(wo)} orders")
    new = post(client, f"/api/projects/{pid}/twin/work-orders",
               {"title": "smoke order", "equipment_tag": "FCV-101", "priority": "routine"})
    check("work order create", bool(new.get("id")))
    tr = get(client, f"/api/projects/{pid}/twin/training")
    check("training 7 levels", len(tr) == 7, f"{len(tr)} levels")
    health = get(client, f"/api/projects/{pid}/twin/health")
    check("twin health", 0 <= health["overall_pct"] <= 100 and health["counts"]["instruments"] >= 30,
          f"{health['overall_pct']} %")

    print("== live simulation ==")
    sc = get(client, f"/api/projects/{pid}/sim/scenarios")
    check("15 scenarios", sc["count"] == 15, f"{sc['count']} scenarios")
    s = post(client, f"/api/projects/{pid}/sim/start", {"scenario": "normal", "dt_seconds": 1.0})
    run_id = s["run_id"]
    check("run id", run_id.startswith("SIM-"), run_id)
    check("primed at operating point", 50 < s["process"]["flow"]["value"] < 60,
          f"{s['process']['flow']['value']:.1f} m3/h")
    s = post(client, f"/api/projects/{pid}/sim/{run_id}/step", {"steps": 30, "speed": 1.0})
    check("step advances time", s["t"] >= 29, f"t={s['t']:.0f}s")
    s = post(client, f"/api/projects/{pid}/sim/{run_id}/setpoint", {"loop": "FIC-101", "value": 60.0})
    check("setpoint applied", abs(s["loops"]["FIC-101"]["sp"] - 60.0) < 1e-6)
    s = post(client, f"/api/projects/{pid}/sim/{run_id}/mode", {"loop": "FIC-101", "mode": "manual", "output": 45})
    check("manual mode", s["loops"]["FIC-101"]["auto"] is False)
    s = post(client, f"/api/projects/{pid}/sim/{run_id}/mode", {"loop": "FIC-101", "mode": "auto"})
    check("auto mode", s["loops"]["FIC-101"]["auto"] is True)
    s = post(client, f"/api/projects/{pid}/sim/{run_id}/pause")
    check("pause", s["running"] is False)
    s = post(client, f"/api/projects/{pid}/sim/{run_id}/resume")
    check("resume", s["running"] is True)
    inv = post(client, f"/api/projects/{pid}/sim/{run_id}/investigate")
    check("investigation", len(inv["candidates"]) >= 1 and inv["scenario"] == "normal",
          f"{len(inv['candidates'])} candidates")
    s = post(client, f"/api/projects/{pid}/sim/{run_id}/reset")
    check("reset", s["t"] == 0 and s["alarms"] == [], f"t={s['t']}")

    # fault path: stuck valve must raise an alarm and be acknowledged
    f = post(client, f"/api/projects/{pid}/sim/start", {"scenario": "fcv_stuck", "dt_seconds": 1.0})
    frun = f["run_id"]
    for _ in range(3):
        fs = post(client, f"/api/projects/{pid}/sim/{frun}/step", {"steps": 45, "speed": 1.0})
    check("fault raises alarm", len(fs["alarms"]) >= 1, f"{len(fs['alarms'])} alarms")
    check("fault develops DEV-", any(a["code"].startswith("DEV-") for a in fs["alarms"]),
          ", ".join(sorted({a["code"] for a in fs["alarms"]})))
    first = fs["alarms"][0]
    acked = post(client, f"/api/projects/{pid}/sim/{frun}/alarms/ack",
                 {"code": first["code"], "tag": first["tag"]})
    check("alarm ack", any(a["acked"] and a["code"] == first["code"] for a in acked["alarms"]))
    inv2 = post(client, f"/api/projects/{pid}/sim/{frun}/investigate")
    check("fault investigation traces scenario", inv2["scenario"] == "fcv_stuck",
          inv2["candidates"][0]["cause"][:48])
    listed = get(client, f"/api/projects/{pid}/sim/runs")
    check("run registry", any(r["run_id"] == frun for r in listed["runs"]), f"{len(listed['runs'])} runs")

    print("== legacy endpoints still alive ==")
    legacy = post(client, f"/api/projects/{pid}/simulate", {"scenario": "pump_trip", "steps": 40})
    check("legacy simulate", "alarms" in legacy, f"{len(legacy['alarms'])} alarms")
    sims = get(client, f"/api/projects/{pid}/simulations")
    check("legacy simulations list", isinstance(sims, list) and len(sims) >= 1, f"{len(sims)} rows")
    ops = get(client, "/api/ops/metrics")
    check("ops metrics", "data" in ops)
    cat = get(client, "/api/catalog")
    check("catalog", len(cat) >= 16, f"{len(cat)} products")

print()
if failures:
    print(f"SMOKE FAILED — {len(failures)} failing checks: {failures}")
    sys.exit(1)
print("SMOKE OK — all checks passed")
