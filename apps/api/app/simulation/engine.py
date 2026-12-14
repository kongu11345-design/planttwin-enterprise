"""Simplified deterministic process simulator for the WTP-001 reference plant.

This is a *demonstration* model, not a validated industrial process model. It
uses a lumped tank mass balance and configurable illustrative pump/valve
relationships. Every value it emits is labelled SIMULATED in the API and UI.

Mass balance: dV/dt = Q_in - Q_out
Pump:        Q = Q_rated * speed * health,  discharge P rises with system resistance
Valve:       Q through valve ~ Cv * position * sqrt(dP)
Filter:      dP rises with cumulative solids loading
"""
from __future__ import annotations

from dataclasses import dataclass, field

SIM_NOTE = (
    "SIMULATED — simplified lumped-parameter demonstration model. "
    "Not connected to any physical plant, PLC or live equipment. No commands are issued."
)


@dataclass
class SimState:
    t: float = 0.0
    tk101_level_pct: float = 62.0
    tk101_volume_m3: float = 62.0
    tk201_level_pct: float = 48.0
    tk102_level_pct: float = 35.0
    tk102_volume_m3: float = 35.0
    pump_p101a_speed_pct: float = 80.0
    pump_p101a_running: bool = True
    pump_p101b_running: bool = False
    pump_p102_running: bool = True
    fcv101_cmd_pct: float = 55.0
    fcv101_actual_pct: float = 55.0
    fcv102_cmd_pct: float = 50.0
    fcv102_actual_pct: float = 50.0
    flow_raw_m3h: float = 45.0
    flow_filtered_m3h: float = 44.0
    flow_treated_m3h: float = 40.0
    dosing_lph: float = 2.4
    pressure_raw_bar: float = 3.2
    pressure_header_bar: float = 2.8
    filter_dp_bar: float = 0.35
    pt101_reading_bar: float = 3.2
    ft101_reading_m3h: float = 45.0

    alarms: list[dict] = field(default_factory=list)

    def snapshot(self) -> dict:
        return {
            "t": round(self.t, 2),
            "tk101_level_pct": round(self.tk101_level_pct, 2),
            "tk201_level_pct": round(self.tk201_level_pct, 2),
            "tk102_level_pct": round(self.tk102_level_pct, 2),
            "pump_p101a_running": self.pump_p101a_running,
            "pump_p101a_speed_pct": round(self.pump_p101a_speed_pct, 2),
            "pump_p101b_running": self.pump_p101b_running,
            "pump_p102_running": self.pump_p102_running,
            "fcv101_cmd_pct": round(self.fcv101_cmd_pct, 2),
            "fcv101_actual_pct": round(self.fcv101_actual_pct, 2),
            "fcv102_cmd_pct": round(self.fcv102_cmd_pct, 2),
            "fcv102_actual_pct": round(self.fcv102_actual_pct, 2),
            "flow_raw_m3h": round(self.flow_raw_m3h, 2),
            "flow_filtered_m3h": round(self.flow_filtered_m3h, 2),
            "flow_treated_m3h": round(self.flow_treated_m3h, 2),
            "dosing_lph": round(self.dosing_lph, 3),
            "pressure_raw_bar": round(self.pressure_raw_bar, 3),
            "pressure_header_bar": round(self.pressure_header_bar, 3),
            "filter_dp_bar": round(self.filter_dp_bar, 3),
            "pt101_reading_bar": round(self.pt101_reading_bar, 3),
            "ft101_reading_m3h": round(self.ft101_reading_m3h, 2),
            "alarms": list(self.alarms),
        }


class ProcessSimulator:
    def __init__(self) -> None:
        self.s: SimState = SimState()
        self.scenario = "normal"
        self._clog_load = 0.0
        self._drift = 0.0
        self._event_log: list[dict] = []

    def _alarm(self, code: str, message: str, severity: str, equipment: list[str]) -> None:
        if not any(a["code"] == code for a in self.s.alarms):
            self.s.alarms.append({
                "code": code, "message": message, "severity": severity,
                "equipment": equipment, "t": round(self.s.t, 2),
            })
            self._event_log.append({"t": round(self.s.t, 2), "code": code, "message": message})

    def _clear_alarm(self, code: str) -> None:
        self.s.alarms = [a for a in self.s.alarms if a["code"] != code]

    def _hydraulics(self, dt: float) -> None:
        s = self.s
        # Pump flow: rated capacity scaled by speed and running state.
        rated = 60.0  # m3/h at 100%
        if s.pump_p101a_running:
            pump_capacity = rated * (s.pump_p101a_speed_pct / 100.0)
        elif s.pump_p101b_running:
            pump_capacity = rated * 0.85
        else:
            pump_capacity = 0.0

        # Control valve restricts flow: position^0.5 roughly.
        valve_factor = max(0.0, s.fcv101_actual_pct / 100.0) ** 0.5
        demand = pump_capacity * valve_factor
        # Filter fouling reduces throughput slightly.
        fouling_factor = max(0.55, 1.0 - self._clog_load * 0.12)
        s.flow_raw_m3h = max(0.0, demand)
        s.flow_filtered_m3h = max(0.0, s.flow_raw_m3h * fouling_factor)

        # Treated water draw: distribution pump.
        draw = 42.0 if s.pump_p102_running else 0.0
        s.flow_treated_m3h = max(0.0, min(draw * (s.fcv102_actual_pct / 100.0 + 0.4), s.flow_filtered_m3h))

        # Pressures.
        s.pressure_raw_bar = 0.4 + 3.0 * (pump_capacity / max(rated, 1e-6)) if pump_capacity else 0.0
        s.filter_dp_bar = 0.2 + self._clog_load * 0.9
        s.pressure_header_bar = max(0.0, s.pressure_raw_bar - s.filter_dp_bar - 0.15)

        # Dosing proportional to filtered flow (illustrative).
        s.dosing_lph = 0.055 * s.flow_filtered_m3h

        # Instrument readings (raw signal), optionally drifting.
        s.pt101_reading_bar = s.pressure_raw_bar * (1.0 + self._drift)
        s.ft101_reading_m3h = s.flow_raw_m3h * (1.0 + self._drift * 0.5)

        # Tank mass balances (tank areas chosen to make 1% meaningful).
        # TK-101 raw water tank: inlet assumed 48 m3/h make-up, outlet = raw flow.
        tk101_area = 100.0  # % per m3 scaling
        s.tk101_volume_m3 += (48.0 - s.flow_raw_m3h) * dt / 3600.0
        s.tk101_volume_m3 = max(0.0, min(100.0, s.tk101_volume_m3))
        s.tk101_level_pct = s.tk101_volume_m3

        # TK-102 treated water tank: inlet filtered, outlet treated.
        s.tk102_volume_m3 += (s.flow_filtered_m3h - s.flow_treated_m3h) * dt / 3600.0
        s.tk102_volume_m3 = max(0.0, min(100.0, s.tk102_volume_m3))
        s.tk102_level_pct = s.tk102_volume_m3

        # Chemical tank slowly drains.
        s.tk201_level_pct = max(0.0, s.tk201_level_pct - s.dosing_lph * dt / 3600.0 * 0.02)

    def _alarms(self) -> None:
        s = self.s
        if s.tk101_level_pct < 10:
            self._alarm("LT101_LO", "TK-101 raw water level low", "high", ["TK-101", "P-101A"])
        elif s.tk101_level_pct > 95:
            self._alarm("LT101_HI", "TK-101 raw water level high", "medium", ["TK-101"])
        else:
            self._clear_alarm("LT101_LO"); self._clear_alarm("LT101_HI")

        if s.tk102_level_pct < 10:
            self._alarm("LT102_LO", "TK-102 treated water level low", "high", ["TK-102", "P-102"])
        elif s.tk102_level_pct > 95:
            self._alarm("LT102_HI", "TK-102 treated water level high", "medium", ["TK-102"])
        else:
            self._clear_alarm("LT102_LO"); self._clear_alarm("LT102_HI")

        if s.filter_dp_bar > 0.9:
            self._alarm("DPT101_HI", "FLT-101 differential pressure high — backwash required", "high", ["FLT-101", "DPT-101"])
        else:
            self._clear_alarm("DPT101_HI")

        if abs(s.fcv101_cmd_pct - s.fcv101_actual_pct) > 8:
            self._alarm("FCV101_DEV", "FCV-101 commanded vs actual position deviation", "high", ["FCV-101"])
        else:
            self._clear_alarm("FCV101_DEV")

        if not s.pump_p101a_running and not s.pump_p101b_running:
            self._alarm("P101_TRIP", "Both raw water pumps stopped — no forward flow", "critical", ["P-101A", "P-101B", "FT-101"])
        else:
            self._clear_alarm("P101_TRIP")

        if abs(self._drift) > 0.03:
            self._alarm("PT101_DRIFT", "PT-101 reading deviates from reference", "medium", ["PT-101"])
        else:
            self._clear_alarm("PT101_DRIFT")

    def step(self, dt: float = 1.0) -> None:
        self.s.t += dt
        s = self.s

        if self.scenario == "valve_stuck":
            # Commanded position moves, actual stays near 20% (stuck).
            s.fcv101_cmd_pct = 55.0 + 30.0 * (1 if (int(s.t) // 10) % 2 == 0 else -1)
            s.fcv101_actual_pct += (20.0 - s.fcv101_actual_pct) * min(1.0, dt / 25.0)

        elif self.scenario == "transmitter_drift":
            self._drift = min(0.12, self._drift + 0.0012 * dt)
            # Keep process stable while reading drifts.
            s.fcv101_actual_pct += (s.fcv101_cmd_pct - s.fcv101_actual_pct) * min(1.0, dt / 5.0)

        elif self.scenario == "pump_trip":
            if s.t >= 30:
                s.pump_p101a_running = False
                s.pump_p101b_running = False
            else:
                s.fcv101_actual_pct += (s.fcv101_cmd_pct - s.fcv101_actual_pct) * min(1.0, dt / 5.0)

        elif self.scenario == "filter_clogging":
            # Fouling rate chosen so the DPT101_HI alarm (dp > 0.9 bar) fires
            # inside the default 60-step run — a demo scenario that never
            # alarms teaches nothing.
            self._clog_load = min(1.6, self._clog_load + 0.014 * dt)
            s.fcv101_actual_pct += (s.fcv101_cmd_pct - s.fcv101_actual_pct) * min(1.0, dt / 5.0)

        else:  # normal
            s.fcv101_actual_pct += (s.fcv101_cmd_pct - s.fcv101_actual_pct) * min(1.0, dt / 5.0)
            s.fcv102_actual_pct += (s.fcv102_cmd_pct - s.fcv102_actual_pct) * min(1.0, dt / 5.0)

        self._hydraulics(dt)
        self._alarms()

    def run(self, scenario: str = "normal", steps: int = 60, dt: float = 1.0) -> dict:
        self.scenario = scenario
        series = []
        for _ in range(max(1, min(steps, 600))):
            self.step(dt)
            series.append(self.s.snapshot())
        final = self.s.snapshot()

        affected = {
            "normal": ["TK-101", "P-101A", "FLT-101", "TK-102"],
            "valve_stuck": ["FCV-101", "FT-101", "FLT-101"],
            "transmitter_drift": ["PT-101", "PI-101"],
            "pump_trip": ["P-101A", "P-101B", "FT-101", "TK-101"],
            "filter_clogging": ["FLT-101", "DPT-101", "FT-102"],
        }.get(scenario, [])

        return {
            "scenario": scenario,
            "simulated": True,
            "note": SIM_NOTE,
            "series": series,
            "final": final,
            "alarms": final["alarms"],
            "affected_equipment": affected,
            "events": list(self._event_log),
        }


def run_scenario(scenario: str, steps: int = 60, dt: float = 1.0) -> dict:
    return ProcessSimulator().run(scenario, steps, dt)
