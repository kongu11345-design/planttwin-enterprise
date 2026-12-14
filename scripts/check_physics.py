"""Headless acceptance check for the four-variable process model.

Runs every scenario for 180 simulated seconds and prints the operating point,
so a regression in the physics shows up as a number that moved, not as a
screenshot that looked fine.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "apps" / "api"))

from app.twin.process import Plant, SCENARIOS, investigate  # noqa: E402


def run(scenario: str, seconds: int = 180) -> Plant:
    p = Plant(project_id=1, scenario=scenario)
    p.step(n=seconds, speed=1.0)
    return p


def main() -> int:
    print(f"{'scenario':<18}{'flow':>8}{'lvl%':>7}{'T C':>7}{'P bar':>7}{'fcv':>6}{'tcv':>6}{'dP':>6}{'alarms':>7}")
    print("-" * 72)
    failures = []
    for sid in SCENARIOS:
        p = run(sid)
        s = p.s
        lvl = s.tk101_m / 8.0 * 100
        print(f"{sid:<18}{s.q_process:>8.1f}{lvl:>7.1f}{s.t_outlet:>7.1f}"
              f"{s.p_discharge:>7.2f}{s.fcv_pos:>6.1f}{s.tcv_pos:>6.1f}"
              f"{s.filter_dp:>6.2f}{len(p.run.alarm_keys):>7}")

    # normal operation must hold its operating point
    n = run("normal", 600).s
    if not (40 <= n.q_process <= 70):
        failures.append(f"normal flow out of band: {n.q_process:.1f}")
    if not (30 <= n.t_outlet <= 45):
        failures.append(f"normal temperature out of band: {n.t_outlet:.1f}")
    if not (3.0 <= n.p_discharge <= 7.5):
        failures.append(f"normal pressure out of band: {n.p_discharge:.2f}")
    lvl = n.tk101_m / 8.0 * 100
    if not (30 <= lvl <= 80):
        failures.append(f"normal level out of band: {lvl:.1f}")
    if n.pump_health < 0.99:
        failures.append("normal scenario decayed pump health")

    # FCV stuck must saturate the flow controller
    f = run("fcv_stuck", 120)
    if f.s.fcv_pos > 32:
        failures.append(f"fcv_stuck did not freeze the valve: {f.s.fcv_pos:.1f}")
    if f.s.q_process > 45:
        failures.append(f"fcv_stuck did not reduce flow: {f.s.q_process:.1f}")

    # pump trip must drop flow then recover on standby
    pt = Plant(project_id=1, scenario="pump_trip")
    pt.step(n=14)
    pt.step(n=3)
    if pt.s.q_pump > 5:
        failures.append("pump_trip: flow did not collapse")
    pt.step(n=120)
    if not pt.s.pump_b_running:
        failures.append("pump_trip: standby pump never started")

    # pt drift must not be accompanied by a real pressure rise
    d = run("pt_drift", 150)
    measured = d._read_pressure()
    if measured - d.s.p_discharge < 0.3:
        failures.append("pt_drift: no measurement offset")
    if d.s.p_discharge > 7.0:
        failures.append("pt_drift: real pressure rose, model is wrong")

    # lt stuck freezes the reading and raises the frozen-output alarm
    l = run("lt_stuck", 150)
    if "lt_frozen" not in l.run.counters:
        failures.append("lt_stuck: reading was not frozen")
    if not any(a["code"] == "SIG-102" for a in [x.as_dict() for x in l.run.alarms]):
        failures.append("lt_stuck: no frozen-output alarm")

    # cooling loss must pull the outlet temperature down
    c = run("cooling_loss", 240)
    if c.s.t_outlet > 34:
        failures.append(f"cooling_loss: temperature did not fall ({c.s.t_outlet:.1f})")

    inv = investigate(c)
    if not inv["candidates"]:
        failures.append("investigation returned no candidates")

    print()
    if failures:
        for f_ in failures:
            print(f"FAIL  {f_}")
        return 1
    print("PHYSICS OK â€” all scenario assertions passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
