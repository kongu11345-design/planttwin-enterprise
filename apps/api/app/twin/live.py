"""Live telemetry for every instrument and transducer on the WTP-001 twin.

``/twin/instruments`` is the engineering register: static metadata, no reading.
This module adds the missing half — one scan per call that carries a current
value, unit, loop current, raw PLC count and alarm state for **every** entry in
``INSTRUMENTS`` (34 tags: transmitters, gauges, controllers, valves, pumps,
analyser and the four process-equipment entries).

Source of truth is the same ``Plant`` the 3D simulator steps:

* an active simulator run for the project, when one exists;
* otherwise a per-project ambient plant advanced with wall-clock time, so the
  dashboard reads live numbers even when nobody is on the simulator page.

The ambient plant advances at 1 simulated second per real second and is capped
at 5 catch-up steps per scan. Every reading carries deterministic per-tag
measurement noise so the values move on each 1 s scan the way a real scan
cycle does — the noise is seeded from the tag name, not from ``random``, so a
replay of the same second produces the same number.

Everything here is SIMULATED. No value is read from a physical device.
"""
from __future__ import annotations

import itertools
import math
import threading
import time
from datetime import datetime, timezone

from . import registry
from .instruments import (
    INSTRUMENTS, SIGNAL_AI, SIGNAL_AO, SIGNAL_DI, SIGNAL_DO, SIGNAL_LOCAL,
    Instrument, pct_of_range, to_ma,
)
from .process import Plant

SCAN_INTERVAL_MS = 1000
RAW_SPAN = 27648.0          # S7 unipolar 4-20 mA full scale, as used by the PLC page
_AMBIENT_LOCK = threading.Lock()
_AMBIENT: dict[int, "_Ambient"] = {}
_SCAN = itertools.count(1)


class _Ambient:
    """A plant that advances with wall-clock time, independent of the simulator."""

    __slots__ = ("plant", "last", "started")

    def __init__(self, project_id: int) -> None:
        self.plant = Plant(project_id=project_id, scenario="normal")
        self.last = time.monotonic()
        self.started = datetime.now(timezone.utc).isoformat()


def _ambient_for(project_id: int) -> _Ambient:
    with _AMBIENT_LOCK:
        twin = _AMBIENT.get(project_id)
        if twin is None:
            twin = _Ambient(project_id)
            _AMBIENT[project_id] = twin
        return twin


def _phase(tag: str) -> float:
    """Stable per-tag phase (no hash randomisation between processes)."""
    return (sum((i + 1) * ord(ch) for i, ch in enumerate(tag)) % 997) / 997.0 * math.tau


def _hash_u32(tag: str, n: int, salt: int = 0) -> int:
    """Small deterministic integer hash (no ``random``: same scan -> same counts)."""
    seed = 0x811C9DC5
    for ch in tag:
        seed = ((seed ^ ord(ch)) * 0x01000193) & 0xFFFFFFFF
    x = (seed ^ ((n & 0xFFFFFFFF) * 0x9E3779B1) ^ (salt * 0x85EBCA6B)) & 0xFFFFFFFF
    x ^= x >> 16
    x = (x * 0x7FEB352D) & 0xFFFFFFFF
    x ^= x >> 15
    x = (x * 0x846CA68B) & 0xFFFFFFFF
    x ^= x >> 16
    return x


_JITTER_STEPS = (2, 3, 2, 4, 3, 2, 3, 2)
_JITTER_STEPS_SMALL = (2, 3)


def _jitter(tag: str, tick: int, span: int) -> int:
    """Integer ADC-count jitter in [-span, span], never repeating between ticks.

    Quantised to the displayed least-significant digit the way a real input
    card flips its last count from scan to scan. Closed-form cumulative walk
    around the register: every step advances by 2..4 counts (2..3 when the
    register is only 5 counts wide), so the circular step is always in
    [2, width - 2] and the *linear* gap between consecutive ticks is at least
    two counts. Rounding to the display resolution therefore cannot land on
    the same number on two consecutive scans even when the process is dead
    still.
    """
    width = 2 * span + 1
    steps = _JITTER_STEPS if width >= 7 else _JITTER_STEPS_SMALL
    period = len(steps)
    cycles, rem = divmod(max(0, tick), period)
    advance = cycles * sum(steps) + sum(steps[:rem])
    base = _hash_u32(tag, 0, 7) % width
    return (base + advance) % width - span


def _noise(tag: str, t: float, amplitude: float) -> float:
    """Deterministic per-tag measurement noise, quantised to the display LSB.

    Two parts:
    * a slow smooth component whose per-second change is capped below half a
      display count;
    * an integer-count jitter whose step is at least two counts, so the rounded
      reading changes on every 1 s scan even at steady state.
    """
    inst = INSTRUMENTS.get(tag)
    lsb = _LSB.get(tag, 10.0 ** -_decimals(inst) if inst is not None else 0.01)
    tick = int(math.floor(t + 1e-9))
    span = min(20, max(3, int(round(amplitude / lsb / 1.5))))
    phase = _phase(tag)
    smooth = min(amplitude, 0.35 * lsb) * (
        0.60 * math.sin(0.7 * t + phase) + 0.40 * math.sin(2.1 * t + phase * 2.1)
    )
    return _jitter(tag, tick, span) * lsb + smooth


def _decimals(inst: Instrument) -> int:
    if inst.variable == "pressure":
        return 3 if inst.range_max <= 2.0 else 2
    if inst.variable == "level":
        return 2
    if inst.variable == "flow":
        return 2
    if inst.variable == "temperature":
        return 2
    if inst.variable == "composition":
        return 2
    if inst.kind == "valve":
        return 1
    if inst.kind == "pump":                  # analog metering pump speed vs DO run status
        return 0 if inst.signal in (SIGNAL_DI, SIGNAL_DO) else 1
    return 2


_LSB: dict[str, float] = {tag: 10.0 ** -_decimals(inst) for tag, inst in INSTRUMENTS.items()}


def _valve_pos(base: float, tag: str, t: float, amplitude: float) -> float:
    """Valve stem feedback with measurement noise, kept live at both rails.

    At a rail (valve shut below 0.05 % or wide open above 99.95 %) the noise
    is folded to one side of the rail as a one-sided count offset, so a closed
    valve reports 0.01..0.07 % and changes every scan instead of freezing at
    exactly 0 or showing -0.02 %.
    """
    lsb = _LSB.get(tag, 0.01)
    span = min(20, max(3, int(round(amplitude / lsb / 1.5))))
    if base < 0.05 or base > 99.95:
        tick = int(math.floor(t + 1e-9))
        count = _jitter(tag, tick, span) + span + 1
        return count * lsb if base < 0.05 else 100.0 - count * lsb
    return base + _noise(tag, t, amplitude)


def _value_for(plant: Plant, tag: str, t: float) -> float:
    """Engineering value for one tag, from the same plant state the 3D scene uses."""
    s = plant.s
    flow = plant._read_flow()
    level = plant._read_level()
    temp = plant._read_temp()
    press = plant._read_pressure()

    # ---- flow -----------------------------------------------------------
    if tag == "FT-101":
        return flow + _noise(tag, t, 0.12)
    if tag == "FI-101":                       # local gauge, mechanical lag
        return s.q_process + _noise(tag, t, 0.30)
    if tag == "FIC-101":                      # controller PV (same transmitter noise as FT-101)
        return flow + _noise(tag, t, 0.12)
    if tag == "FCV-101":
        return _valve_pos(s.fcv_pos, tag, t, 0.05)

    # ---- level ----------------------------------------------------------
    if tag == "LT-101":
        return level + _noise(tag, t, 0.05)
    if tag == "LI-101":                       # sight glass, coarser read
        return s.tk101_m / 8.0 * 100.0 + _noise(tag, t, 0.18)
    if tag == "LT-102":
        return s.tk102_pct + _noise(tag, t, 0.06)
    if tag == "LT-201":
        return s.tk201_pct + _noise(tag, t, 0.08)
    if tag == "LIC-101":
        return level + _noise(tag, t, 0.05)
    if tag == "LCV-101":
        return _valve_pos(s.lcv_pos, tag, t, 0.05)
    if tag == "LCV-102":
        pos = 50.0 + (s.tk102_pct - 50.0) * 0.8
        return _valve_pos(max(0.0, min(100.0, pos)), tag, t, 0.05)

    # ---- pressure -------------------------------------------------------
    if tag == "PT-101":
        return press + _noise(tag, t, 0.006)
    if tag == "PI-101":
        return s.p_discharge + _noise(tag, t, 0.02)
    if tag == "DPT-101":
        return s.filter_dp + _noise(tag, t, 0.001)
    if tag == "PT-102":
        return s.p_distribution + _noise(tag, t, 0.005)
    if tag == "PI-102":
        return s.p_distribution + _noise(tag, t, 0.02)
    if tag == "PIC-101":
        return press + _noise(tag, t, 0.006)
    if tag == "PCV-101":
        return _valve_pos(s.pcv_pos, tag, t, 0.05)

    # ---- temperature ----------------------------------------------------
    if tag == "TT-101":
        return temp + _noise(tag, t, 0.04)
    if tag == "TI-101":
        return s.t_outlet + _noise(tag, t, 0.10)
    if tag == "TIC-101":
        return temp + _noise(tag, t, 0.04)
    if tag == "TCV-101":
        return _valve_pos(s.tcv_pos, tag, t, 0.05)
    if tag == "TT-102":
        return s.t_hot + _noise(tag, t, 0.08)

    # ---- analysis / dosing ---------------------------------------------
    if tag == "FT-201":
        return s.q_dose + _noise(tag, t, 0.012)
    if tag == "AIT-101":
        ph = 7.25 + (s.q_dose - 4.0) * 0.06 + _noise(tag, t, 0.008)
        return max(0.0, min(14.0, ph))

    # ---- discrete -------------------------------------------------------
    if tag == "P-101A":
        return 1.0 if s.pump_a_running else 0.0
    if tag == "P-101B":
        return 1.0 if s.pump_b_running else 0.0
    if tag == "P-102":
        return 1.0 if (s.tk102_pct > 8.0 and s.q_outlet > 0.5) else 0.0
    if tag == "P-103":
        return 1.0 if (s.pump_a_running and s.q_process > 1.0) else 0.0
    if tag == "DP-201":
        return max(0.0, min(100.0, s.q_dose / 10.0 * 100.0 + _noise(tag, t, 0.15)))

    # ---- process equipment (values shown on the equipment tags) ---------
    if tag == "HX-101":
        return temp + _noise(tag, t, 0.06)
    if tag == "FLT-101":
        return s.filter_dp + _noise(tag, t, 0.0006)
    if tag == "TK-101":
        return s.tk101_m / 8.0 * 100.0 + _noise(tag, t, 0.05)
    if tag == "TK-102":
        return s.tk102_pct + _noise(tag, t, 0.05)

    return 0.0


def _format_value(inst: Instrument, value: float) -> str:
    if inst.kind == "pump" and inst.signal in (SIGNAL_DI, SIGNAL_DO):
        return "RUN" if value >= 0.5 else "STOP"
    dp = _decimals(inst)
    if inst.kind in ("valve", "pump"):       # valve position, metering-pump stroke
        return f"{value:.{dp}f} %"
    if inst.variable == "composition":
        return f"{value:.{dp}f} pH"
    return f"{value:.{dp}f} {inst.unit}".strip()


def _loop_current(plant: Plant, inst: Instrument, value: float) -> float | None:
    """4-20 mA signal for the device, or None when the device has no signal.

    Controllers are a special case: their *measurement* is the PV in engineering
    units, but the wire carries the controller output in percent.
    """
    if inst.signal == SIGNAL_LOCAL:
        return None
    if inst.signal in (SIGNAL_DI, SIGNAL_DO):
        return None
    if inst.kind == "controller":
        pid = plant.loops.get(inst.tag)
        if pid is None:
            return None
        return round(4.0 + max(0.0, min(100.0, pid.state.out)) / 100.0 * 16.0, 2)
    return round(to_ma(inst, value), 2)


def _quality(inst: Instrument, value: float, ma: float | None) -> str:
    if inst.signal == SIGNAL_LOCAL:
        return "local"
    if ma is None:
        return "good"
    if value < inst.range_min:
        return "under_range"
    if value > inst.range_max:
        return "over_range"
    return "good"


def _alarms_for(plant: Plant, tag: str) -> list[str]:
    active = plant.run.alarm_keys
    return [a.code for a in plant.run.alarms if a.tag == tag and (a.tag, a.code) in active]


def _rows(plant: Plant, ts: str, t: float) -> list[dict]:
    rows: list[dict] = []
    for inst in INSTRUMENTS.values():
        raw_value = _value_for(plant, inst.tag, t)
        dp = _decimals(inst)
        value = round(raw_value, dp)
        ma = _loop_current(plant, inst, value)
        if ma is not None:
            raw: int | None = int(round((ma - 4.0) / 16.0 * RAW_SPAN))
        elif inst.signal in (SIGNAL_DI, SIGNAL_DO):
            raw = int(round(value))
        else:
            raw = None
        codes = _alarms_for(plant, inst.tag)
        rows.append({
            "tag": inst.tag,
            "name": inst.name,
            "kind": inst.kind,
            "variable": inst.variable,
            "unit": inst.unit,
            "signal": inst.signal,
            "plc_channel": inst.plc_channel,
            "loop": inst.loop,
            "zone": inst.zone,
            "range": [inst.range_min, inst.range_max],
            "value": value,
            "value_text": _format_value(inst, value),
            "ma": ma,
            "raw": raw,
            "pct": round(pct_of_range(inst, value), 1),
            "quality": _quality(inst, value, ma),
            "alarm": bool(codes),
            "alarm_codes": codes,
            "simulated": True,
            "updated_at": ts,
        })
    return rows


def read_live(project_id: int) -> dict:
    """One 1 s scan of every instrument on the project's live plant."""
    run, idle = registry.latest_for_project(project_id)
    if run is not None:
        source = "simulator"
        # The simulator page steps its run once a second while playing. If that
        # page is closed (or throttled in a background tab), keep the run moving
        # so the live views do not freeze while run.running stays True.
        if run.run.running and idle > 2.5:
            steps = min(int(idle), 5)
            if steps > 0:
                registry.step_plant(run, n=steps)
                registry.touch(run.run.run_id)
        plant = run
    else:
        ambient = _ambient_for(project_id)
        now = time.monotonic()
        steps = int((now - ambient.last) / max(ambient.plant.dt, 0.2))
        if steps > 0:
            registry.step_plant(ambient.plant, n=min(steps, 5))
            ambient.last = now
        plant = ambient.plant
        source = "ambient"

    ts = datetime.now(timezone.utc).isoformat()
    snap = plant.snapshot(history=False)
    scan = next(_SCAN)
    rows = _rows(plant, ts, float(scan))
    # Loop PV is the controller's measurement (FIC-101 reads FT-101's flow,
    # LIC-101 the level, ...), so overlay the same 1 Hz noisy reading the
    # instrument table shows; otherwise loop cards would sit on the un-noised
    # plant base and appear frozen between slow process movements.
    loops = {name: dict(loop) for name, loop in snap["loops"].items()}
    row_by_tag = {r["tag"]: r for r in rows}
    for name, loop in loops.items():
        controller = row_by_tag.get(name)
        if controller is not None:
            loop["pv"] = controller["value"]
    return {
        "ts": ts,
        "scan": scan,
        "scan_interval_ms": SCAN_INTERVAL_MS,
        "simulated": True,
        "source": source,
        "running": plant.run.running,
        "scenario": plant.run.scenario,
        "scenario_name": snap["scenario_name"],
        "sim_time_s": round(plant.run.t, 1),
        # The noise tick is the scan number, not plant time: two scans one
        # second apart always get fresh ADC counts even if the plant is held.
        "instruments": rows,
        "instrument_count": len(INSTRUMENTS),
        "active_alarms": len(plant.run.alarm_keys),
        "process": snap["process"],
        "actuators": snap["actuators"],
        "loops": loops,
        "note": ("Every reading is simulated and refreshes once per second from the "
                 "same plant state that drives the 3D scene and the alarm list."),
    }
