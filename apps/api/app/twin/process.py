"""Four-variable process model for the WTP-001 digital twin.

Variables that actually interact, in SI-ish units, integrated at a fixed
timestep:

    FLOW      m3/h     pump curve (intersection) system curve, not a scripted sine
    LEVEL     % and m  dV/dt = Qin - Qout, geometry-derived tank area
    TEMP      degC     lumped energy balance across HX-101
    PRESSURE  bar(g)   pump shut-off minus dynamic loss, gauge pressure flagged

Everything the UI shows - needle position, tank liquid height, valve stem,
particle speed - is derived from these four state groups. No screen invents a
number that the model did not produce.

The model is deliberately transparent rather than high-fidelity: constants are
plausible engineering values for a small water treatment plant, documented at
their definition, and adjustable through the scenario layer. It is SIMULATED
and connected to nothing.
"""
from __future__ import annotations

import math
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone

from .instruments import INSTRUMENTS, to_ma
from .pid import PID, PIDConfig

SIM_NOTE = (
    "SIMULATED - first-principles demonstration model of a synthetic plant. "
    "Not connected to any physical plant, PLC or SCADA system. No commands are issued."
)

# ---------------------------------------------------------------------------
# Plant constants. Values are engineering-plausible for a 400 m3/day package
# plant; they are not nameplate data for any purchased equipment.
# ---------------------------------------------------------------------------
TANK_AREA_M2 = 50.0          # TK-101 plan area -> 400 m3 at 8 m
TANK_HEIGHT_M = 8.0
TK102_AREA_M2 = 40.0
TK102_HEIGHT_M = 6.0

# How many historian samples travel back on a live payload. The trend chart
# shows 180; a little headroom lets a slow client keep its window filled.
HISTORY_TAIL = 200

# Historian cadence in simulated seconds. Sampled on a time boundary, not on a
# step count: a count-based rule gave different spacing at 1x, 2x and 5x.
SAMPLE_S = 5.0

PUMP_A_BAR = 8.5             # shut-off head at 100 % speed, bar
PUMP_B = 0.0008              # pump curve curvature, bar/(m3/h)^2
P_STATIC_BAR = 0.5           # static head seen by the pump
R_PIPE = 0.00020             # base pipe resistance
R_VALVE_FULL = 0.00040       # FCV-101 resistance at 100 % open
R_FILTER_CLEAN = 0.00030
R_RECIRC_FULL = 0.020        # recirculation path conductance at 100 % open
PUMP_RATED_M3H = 68.0

HX_VOLUME_M3 = 4.0           # lumped volume of the HX outlet node
UA_MAX_KW_PER_K = 60.0      # effectiveness at TCV 100 % open (model units)
T_PROCESS_IN = 18.0          # filtered water inlet temperature, degC
T_HOT_SUPPLY = 80.0          # hot water loop supply, degC
T_AMBIENT = 22.0

DOSE_RATED_LPH = 4.0
DOSE_TARGET_PPM = 2.0

DT_DEFAULT = 1.0
MAX_STEPS = 20000

LOOP_UNITS = {
    "FIC-101": "m3/h",
    "LIC-101": "%",
    "TIC-101": "degC",
    "PIC-101": "bar",
}


# ---------------------------------------------------------------------------
# Scenario catalogue. Each entry is a fault injection recipe plus the
# engineering response the operator is expected to work through.
# ---------------------------------------------------------------------------
SCENARIOS: dict[str, dict] = {
    "normal": {
        "id": "normal", "name": "Normal operation",
        "summary": "All four loops in AUTO at design conditions. Baseline for every comparison.",
        "inject_at_s": None, "severity": "none",
        "fault": {},
        "expect": ["Level holds near 55 %", "Flow holds near 55 m3/h",
                   "Outlet temperature holds near 34 degC", "Discharge pressure near 5 bar"],
        "checks": ["Confirm all four controllers in AUTO",
                   "Confirm FCV-101 feedback tracks command within 3 %",
                   "Record the baseline before injecting any fault"],
        "investigation": ["Baseline established - no fault injected.",
                          "All PVs inside their normal bands."],
    },
    "fcv_stuck": {
        "id": "fcv_stuck", "name": "FCV-101 stuck at 30 %",
        "summary": "Flow control valve seizes at 30 % open while the controller keeps integrating.",
        "inject_at_s": 20, "severity": "high",
        "fault": {"fcv_stuck_at": 30.0},
        "expect": ["FT-101 falls toward the 30 % valve curve",
                   "FIC-101 output runs to 100 % and saturates (anti-windup visible)",
                   "Discharge pressure rises as the valve closes"],
        "checks": ["Compare FCV-101 command against position feedback",
                   "Take FIC-101 to MAN and confirm the valve does not move",
                   "Check actuator air supply and positioner linkage"],
        "investigation": [
            "PV (FT-101) deviates from SP while CO sits at 100 % - the loop is saturated, not mistuned.",
            "Command 100 % with 30 % feedback isolates the problem downstream of the controller.",
            "Stem seizure or air failure is the leading cause; the controller is a symptom.",
        ],
    },
    "pump_trip": {
        "id": "pump_trip", "name": "P-101A trip",
        "summary": "Duty pump trips on overload; standby P-101B auto-starts after the configured delay.",
        "inject_at_s": 15, "severity": "critical",
        "fault": {"trip_pump_a": True},
        "expect": ["Flow collapses to zero for the standby delay window",
                   "Discharge pressure falls below the low alarm",
                   "P-101B run feedback appears after the delay",
                   "FIC-101 output drives to 100 % during the dip"],
        "checks": ["Confirm P-101A trip feedback, not just loss of flow",
                   "Verify the standby start delay and P-101B run feedback",
                   "Check suction pressure for a cavitation cause"],
        "investigation": [
            "Flow and pressure fall together - a supply-side event, not a valve or transmitter fault.",
            "Trip feedback on P-101A precedes the flow loss; the pump stopped first.",
            "Standby start restores flow after the delay - verify the delay against the cause-and-effect matrix.",
        ],
    },
    "high_level": {
        "id": "high_level", "name": "TK-101 high level",
        "summary": "Inlet valve driven open with the level controller unable to arrest the rise.",
        "inject_at_s": 10, "severity": "high",
        "fault": {"force_inlet_open": True, "lic_sp": 90.0},
        "expect": ["LT-101 climbs past 85 % then 92 %",
                   "High and high-high level alarms in that order",
                   "FIC-101 unchanged - this is a level-side event"],
        "checks": ["Verify LCV-101 actually stroked open",
                   "Take LIC-101 to MAN and close the inlet valve",
                   "Confirm the overflow line is clear before continuing"],
        "investigation": [
            "Level rising with outflow steady - the imbalance is on the inlet side.",
            "LCV-101 command and feedback both high; the controller is doing what it was told.",
            "Setpoint was written high - check for an unexpected SP write before blaming the valve.",
        ],
    },
    "low_level": {
        "id": "low_level", "name": "TK-101 low level",
        "summary": "Inlet isolation closes; the tank drains toward the pump suction limit.",
        "inject_at_s": 10, "severity": "high",
        "fault": {"inlet_blocked": True},
        "expect": ["LT-101 falls steadily toward the low alarm",
                   "LIC-101 output runs to 100 % with no effect (saturated)",
                   "Discharge pressure eventually falls as suction is lost"],
        "checks": ["Confirm the inlet isolation valve position locally",
                   "Check LCV-101 command vs feedback",
                   "Trip the duty pump before the suction runs dry"],
        "investigation": [
            "Level falling with the inlet commanded fully open - supply is missing, not control.",
            "Inlet flow reads zero while the valve reports open: upstream isolation or a blocked line.",
            "Protect the pump: low-low level must trip the duty pump.",
        ],
    },
    "pipe_blocked": {
        "id": "pipe_blocked", "name": "Discharge line partially blocked",
        "summary": "Debris raises the discharge resistance; flow falls while pressure climbs.",
        "inject_at_s": 18, "severity": "medium",
        "fault": {"pipe_resistance_mult": 6.0},
        "expect": ["FT-101 falls for the same valve position",
                   "PT-101 rises",
                   "FIC-101 output climbs trying to recover flow"],
        "checks": ["Walk the discharge line for a closed isolation valve or a strainer",
                   "Compare pressure either side of ST-101",
                   "Do not raise the pump speed to force flow through a blockage"],
        "investigation": [
            "Flow down and pressure up at constant valve position - resistance, not supply.",
            "A closed isolation valve produces exactly this signature; check ST-101 differential.",
            "Raising pump speed would raise pressure without restoring flow.",
        ],
    },
    "pt_drift": {
        "id": "pt_drift", "name": "PT-101 zero drift",
        "summary": "Pressure transmitter drifts upward while the process is unchanged.",
        "inject_at_s": 12, "severity": "medium",
        "fault": {"pt_drift_bar_per_s": 0.03, "pt_drift_max": 1.2},
        "expect": ["PIC-101 opens PCV-101 against a pressure that is not there",
                   "Measured pressure climbs while flow stays steady",
                   "PI-101 (local gauge) disagrees with PT-101"],
        "checks": ["Compare PT-101 against PI-101 at the same tap",
                   "Verify 4 mA at the PLC input with a loop calibrator",
                   "As-found calibration before touching the zero"],
        "investigation": [
            "Measured pressure rising while flow and valve position are steady - a measurement fault.",
            "PI-101 disagrees with PT-101: one of them is wrong and the local gauge is the independent check.",
            "Progressive drift is the signature of a failing sensor, not a process event.",
        ],
    },
    "pressure_rise": {
        "id": "pressure_rise", "name": "Abnormal discharge pressure rise",
        "summary": "Downstream demand collapses; discharge pressure climbs toward the pipe rating.",
        "inject_at_s": 14, "severity": "critical",
        "fault": {"outlet_blocked": True},
        "expect": ["PT-101 climbs past the high alarm",
                   "Flow falls as the system curve steepens",
                   "PIC-101 opens PCV-101 fully - recirculation is the only path left"],
        "checks": ["Confirm the downstream isolation valve position",
                   "Verify PCV-101 stroke and recirculation flow",
                   "Check the pipe rating against the observed pressure before continuing"],
        "investigation": [
            "Pressure up with flow down - a closed downstream path.",
            "PCV-101 at 100 % and pressure still rising: recirculation cannot absorb the whole pump curve.",
            "Stop the pump rather than dead-head it against a closed valve.",
        ],
    },
    "tcv_fail": {
        "id": "tcv_fail", "name": "TCV-101 fails at last position",
        "summary": "Hot water valve freezes; the temperature loop loses its final element.",
        "inject_at_s": 20, "severity": "high",
        "fault": {"tcv_stuck": True, "tcv_stuck_at": 12.0},
        "expect": ["TT-101 stops responding to TIC-101 output",
                   "Outlet temperature drifts toward the inlet temperature or the hot supply depending on the frozen position",
                   "TIC-101 output saturates in the direction of the error"],
        "checks": ["Compare TCV-101 command against position feedback",
                   "Check instrument air pressure at the actuator",
                   "Put TIC-101 in MAN and confirm the valve does not move"],
        "investigation": [
            "Temperature PV stops tracking CO - final element or measurement, not tuning.",
            "TI-101 (local) follows the drift, so this is a real temperature change, not a TT fault.",
            "Command moves, feedback is frozen: actuator or positioner failure.",
        ],
    },
    "cooling_loss": {
        "id": "cooling_loss", "name": "Heating source loss",
        "summary": "Hot water supply temperature decays; the loop cannot recover the setpoint.",
        "inject_at_s": 12, "severity": "high",
        "fault": {"hot_supply_decay": True},
        "expect": ["TT-102 falls from 80 degC",
                   "TT-101 falls despite TCV-101 at 100 %",
                   "TIC-101 output saturates at 100 %"],
        "checks": ["Check the heater/boiler local display",
                   "Compare TT-102 against the hot water header gauge",
                   "Confirm the hot water pump is running"],
        "investigation": [
            "Process temperature falling although the valve is wide open - the source is cold.",
            "TT-102 confirms the hot supply collapse upstream of the control valve.",
            "No amount of valve travel recovers a lost heat source.",
        ],
    },
    "ft_disconnect": {
        "id": "ft_disconnect", "name": "FT-101 signal disconnected",
        "summary": "Flow transmitter cable opens; the PLC sees 3.8 mA, interpreted as zero flow.",
        "inject_at_s": 10, "severity": "high",
        "fault": {"ft_disconnected": True},
        "expect": ["FT-101 reads 0 m3/h while the pump is clearly running",
                   "FIC-101 output runs to 100 % (believing there is no flow)",
                   "Discharge pressure rises with the valve fully open and low flow"],
        "checks": ["Measure the loop current at the PLC terminal",
                   "Check the transmitter terminal block and cable screen",
                   "Verify the PLC input card diagnostics"],
        "investigation": [
            "Zero flow with a running pump and a rising discharge pressure is not a physical state.",
            "3.8 mA at the input is under-range, the signature of an open loop.",
            "The controller is behaving correctly on the measurement it was given.",
        ],
    },
    "filter_dp_rise": {
        "id": "filter_dp_rise", "name": "Filter differential pressure rise",
        "summary": "Solids loading accelerates; the bed approaches blinding.",
        "inject_at_s": 10, "severity": "medium",
        "fault": {"filter_loading_mult": 10.0},
        "expect": ["DPT-101 climbs toward the backwash threshold",
                   "Flow falls for the same FCV position",
                   "FIC-101 output climbs to hold the setpoint"],
        "checks": ["Confirm DPT-101 against local gauges either side of FLT-101",
                   "Backwash and confirm the differential returns to baseline",
                   "Check the backwash valve sequence and duration"],
        "investigation": [
            "Differential pressure rising faster than the loading model predicts.",
            "Flow loss tracks the differential rise - the bed is blinding, not the valve.",
            "Backwash restores the baseline only if the sequence actually ran.",
        ],
    },
    "dosing_low": {
        "id": "dosing_low", "name": "Chemical dosing flow low",
        "summary": "Metering pump loses output; dosing flow falls below the target ratio.",
        "inject_at_s": 15, "severity": "medium",
        "fault": {"dose_output_mult": 0.25},
        "expect": ["FT-201 falls below the flow-proportional target",
                   "TK-201 level falls more slowly than expected",
                   "Treated water quality drifts at the analyser"],
        "checks": ["Verify the metering pump stroke and speed reference",
                   "Check the suction line for air lock",
                   "Draw down a calibrated volume and compare against the totaliser"],
        "investigation": [
            "Dosing flow below the target for the current process flow.",
            "The speed reference is present, so the pump is not being told to slow down.",
            "Air lock or a ruptured diaphragm produces this exact signature.",
        ],
    },
    "lt_stuck": {
        "id": "lt_stuck", "name": "LT-101 frozen reading",
        "summary": "Level transmitter output freezes; the controller believes the tank is steady.",
        "inject_at_s": 12, "severity": "high",
        "fault": {"lt_stuck": True},
        "expect": ["LT-101 holds a constant value while the tank keeps moving",
                   "LIC-101 makes no correction",
                   "LI-101 sight glass disagrees with the transmitter"],
        "checks": ["Read the sight glass against LT-101",
                   "Verify the 4-20 mA output while the level changes",
                   "Check for a blocked stilling well or foam on the surface"],
        "investigation": [
            "A perfectly flat level trace in a live tank is the anomaly, not the level itself.",
            "Sight glass disagrees: the measurement is frozen, the process is not.",
            "Frozen output with a live input points at the transmitter electronics.",
        ],
    },
    "pump_decay": {
        "id": "pump_decay", "name": "Pump efficiency decay",
        "summary": "Wear-ring clearance opens; the same speed delivers less flow and head.",
        "inject_at_s": 8, "severity": "low",
        "fault": {"pump_decay_per_s": 0.004},
        "expect": ["Flow and pressure fall together at constant speed and valve position",
                   "FIC-101 output creeps up to compensate",
                   "Energy per cubic metre rises"],
        "checks": ["Compare the operating point against the commissioning baseline",
                   "Check vibration and seal leakage",
                   "Review the maintenance history for the wear ring"],
        "investigation": [
            "Flow and head both fall at constant speed - the pump curve itself has moved.",
            "A system resistance change would raise pressure; this lowers it.",
            "Progressive decay over hours is mechanical wear, not a control problem.",
        ],
    },
}


# ---------------------------------------------------------------------------
# State
# ---------------------------------------------------------------------------
@dataclass
class Alarm:
    code: str
    tag: str
    severity: str          # critical | warning | info
    message: str
    value: float
    limit: float
    t: float
    acked: bool = False

    def key(self) -> tuple[str, str]:
        return (self.tag, self.code)

    def as_dict(self) -> dict:
        return {"code": self.code, "tag": self.tag, "severity": self.severity,
                "message": self.message, "value": round(self.value, 3),
                "limit": self.limit, "t": round(self.t, 1), "acked": self.acked}


@dataclass
class PlantState:
    t: float = 0.0
    # tanks
    tk101_m: float = 4.4
    tk102_pct: float = 48.0
    tk201_pct: float = 72.0
    # flows, m3/h
    q_inlet: float = 55.0
    q_pump: float = 55.0
    q_process: float = 55.0
    q_recirc: float = 0.0
    q_outlet: float = 55.0
    # chemical dosing is metered in litres per hour, the way a metering pump is
    # rated and the way FT-201 reads — not in m3/h like the process streams
    q_dose: float = 4.0
    # filter
    filter_dp: float = 0.18
    filter_load: float = 0.0
    # pressure, bar(g)
    p_discharge: float = 5.0
    p_distribution: float = 3.6
    # temperature, degC
    t_outlet: float = 34.0
    t_hot: float = 80.0
    # actuators (actual positions after faults)
    fcv_pos: float = 55.0
    lcv_pos: float = 55.0
    tcv_pos: float = 42.0
    pcv_pos: float = 0.0
    pump_speed: float = 100.0
    pump_health: float = 1.0
    pump_a_running: bool = True
    pump_b_running: bool = False

    def as_dict(self) -> dict:
        return {k: round(v, 3) if isinstance(v, float) else v for k, v in self.__dict__.items()}


@dataclass
class Run:
    run_id: str
    project_id: int
    scenario: str
    dt: float
    state: PlantState = field(default_factory=PlantState)
    t: float = 0.0
    running: bool = True
    steps: int = 0
    started_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    alarms: list[Alarm] = field(default_factory=list)
    alarm_keys: set = field(default_factory=set)
    events: list[dict] = field(default_factory=list)
    history: list[dict] = field(default_factory=list)
    fault: dict = field(default_factory=dict)
    fault_active: bool = False
    counters: dict = field(default_factory=dict)

    # controller wiring is built in Plant
    def event(self, kind: str, message: str) -> None:
        self.events.append({"t": round(self.t, 1), "kind": kind, "message": message})


class Plant:
    """Owns the process state, the four controllers and the scenario layer."""

    def __init__(self, project_id: int, scenario: str = "normal",
                 dt: float = DT_DEFAULT) -> None:
        if scenario not in SCENARIOS:
            raise ValueError(f"unknown scenario {scenario!r}")
        self.dt = dt
        self.run = Run(run_id=f"SIM-{uuid.uuid4().hex[:10].upper()}",
                       project_id=project_id, scenario=scenario, dt=dt)
        self.s = self.run.state
        self.run.fault = dict(SCENARIOS[scenario]["fault"])
        self.run.event("start", f"Simulation run {self.run.run_id} started - scenario {scenario}")

        self.loops: dict[str, PID] = {
            "FIC-101": PID(PIDConfig(kp=1.6, ki=0.18, kd=0.0, direct=True)),
            "LIC-101": PID(PIDConfig(kp=3.0, ki=0.12, kd=0.0, direct=True)),
            "TIC-101": PID(PIDConfig(kp=1.8, ki=0.03, kd=0.0, direct=True)),
            "PIC-101": PID(PIDConfig(kp=3.0, ki=0.15, kd=0.0, direct=False)),
        }
        self.sp = {"FIC-101": 55.0, "LIC-101": 55.0, "TIC-101": 34.0, "PIC-101": 6.2}
        # prime the loops so t=0 is already near steady state
        self.s.fcv_pos = 55.0
        self.s.pcv_pos = 0.0
        self._next_sample = SAMPLE_S
        self._prime()

    # -- helpers ------------------------------------------------------------
    def _prime(self) -> None:
        """Settle the loops before t=0 so the operator starts from a steady plant.

        The fault schedule is suppressed here - a scenario must inject at its
        configured time in the live run, not silently during warm-up.
        """
        self._priming = True
        for _ in range(600):
            self._integrate(self.dt, record=False)
        self._priming = False
        # clear everything the warm-up touched
        self.run.t = 0.0
        self.s.t = 0.0
        self.run.steps = 0
        self.run.fault_active = False
        self.run.counters = {}
        self.run.alarm_keys = set()
        self.run.alarms = []
        self.run.history = []
        self._next_sample = SAMPLE_S
        self.run.events = [{"t": 0.0, "kind": "start",
                            "message": f"Simulation run {self.run.run_id} started - "
                                       f"scenario {self.run.scenario}"}]

    def _blocked(self) -> bool:
        return bool(self.run.fault.get("outlet_blocked"))

    def _pump_head(self) -> float:
        return PUMP_A_BAR * (self.s.pump_speed / 100.0) ** 2 * self.s.pump_health

    def _valve_resistance(self, pos: float) -> float:
        return R_VALVE_FULL / max(pos / 100.0, 0.03) ** 2

    def _system_resistance(self, pos: float) -> float:
        r = R_PIPE * float(self.run.fault.get("pipe_resistance_mult", 1.0))
        if self._blocked():
            r *= 12.0
        r += self._valve_resistance(pos)
        r += R_FILTER_CLEAN + self.s.filter_dp * 0.0012
        return r

    # -- one physics step ---------------------------------------------------
    def _integrate(self, dt: float, record: bool = True) -> None:
        s, f = self.s, self.run.fault
        t = self.run.t

        # ---- fault schedule ------------------------------------------------
        inject_at = SCENARIOS[self.run.scenario]["inject_at_s"]
        if (inject_at is not None and not getattr(self, "_priming", False)
                and not self.run.fault_active and t >= inject_at):
            self.run.fault_active = True
            self.run.event("fault", f"Fault injected: {SCENARIOS[self.run.scenario]['name']}")

        # pump trip / standby
        if f.get("trip_pump_a") and self.run.fault_active and s.pump_a_running:
            s.pump_a_running = False
            s.pump_health *= 0.0
            self.run.event("trip", "P-101A trip feedback - duty pump stopped")
            self.run.counters["standby_start_at"] = t + 4.0
        if "standby_start_at" in self.run.counters and not s.pump_b_running:
            if t >= self.run.counters["standby_start_at"]:
                s.pump_b_running = True
                s.pump_health = 0.94
                self.run.event("start", "P-101B standby start - run feedback confirmed")

        if f.get("pump_decay_per_s"):
            s.pump_health = max(0.35, s.pump_health - f["pump_decay_per_s"] * dt)

        # hot supply
        if f.get("hot_supply_decay"):
            s.t_hot = max(30.0, s.t_hot - 0.35 * dt)
        else:
            s.t_hot += (T_HOT_SUPPLY - s.t_hot) * min(1.0, dt / 90.0)

        # ---- control loops -------------------------------------------------
        ft_read = self._read_flow()
        lt_read = self._read_level()
        tt_read = self._read_temp()
        pt_read = self._read_pressure()

        fic = self.loops["FIC-101"].step(self._sp("FIC-101"), ft_read, dt)
        lic = self.loops["LIC-101"].step(self._sp("LIC-101"), lt_read, dt)
        tic = self.loops["TIC-101"].step(self._sp("TIC-101"), tt_read, dt)
        pic = self.loops["PIC-101"].step(self._sp("PIC-101"), pt_read, dt)

        # ---- final elements -------------------------------------------------
        fcv_cmd = fic
        if "fcv_stuck_at" in f and self.run.fault_active:
            if "fcv_frozen" not in self.run.counters:
                self.run.counters["fcv_frozen"] = f["fcv_stuck_at"]
            fcv_cmd = self.run.counters["fcv_frozen"]
        s.fcv_pos += (fcv_cmd - s.fcv_pos) * min(1.0, dt / 1.5)
        s.fcv_pos = _clamp(s.fcv_pos, 0.0, 100.0)

        lcv_cmd = lic
        if f.get("inlet_blocked") and self.run.fault_active:
            lcv_cmd = 0.0
        elif f.get("force_inlet_open") and self.run.fault_active:
            lcv_cmd = 100.0
        s.lcv_pos += (lcv_cmd - s.lcv_pos) * min(1.0, dt / 1.2)

        tcv_cmd = tic
        if f.get("tcv_stuck") and self.run.fault_active:
            if "tcv_frozen" not in self.run.counters:
                self.run.counters["tcv_frozen"] = f.get("tcv_stuck_at", s.tcv_pos)
            tcv_cmd = self.run.counters["tcv_frozen"]
        s.tcv_pos += (tcv_cmd - s.tcv_pos) * min(1.0, dt / 1.5)

        # PCV is direct: pressure above setpoint opens the recirculation path
        s.pcv_pos += (pic - s.pcv_pos) * min(1.0, dt / 1.0)

        # ---- hydraulics: pump curve (intersection) system curve ---------------------------
        head = self._pump_head()
        running = s.pump_a_running or s.pump_b_running
        if not running:
            s.q_pump = max(0.0, s.q_pump - 40.0 * dt)
        else:
            r_sys = self._system_resistance(s.fcv_pos)
            usable = head - P_STATIC_BAR
            q2 = max(0.0, usable) / (PUMP_B + r_sys) if usable > 0 else 0.0
            q_target = math.sqrt(q2)
            s.q_pump += (q_target - s.q_pump) * min(1.0, dt / 2.0)

        # recirculation splits the pump flow; opening it lowers the total resistance
        recirc_share = (s.pcv_pos / 100.0) * 0.45
        s.q_recirc = s.q_pump * recirc_share
        s.q_process = max(0.0, s.q_pump - s.q_recirc)

        # discharge pressure at the header
        p_target = head - PUMP_B * s.q_pump ** 2
        if not running:
            p_target = P_STATIC_BAR
        s.p_discharge += (p_target - s.p_discharge) * min(1.0, dt / 1.5)
        s.p_discharge = max(0.0, s.p_discharge)

        # distribution pressure follows the outlet valve and tank head
        head_tank = (s.tk102_pct / 100.0) * TK102_HEIGHT_M * 0.098
        p_dist = head_tank + 0.0045 * s.q_outlet ** 2 + 1.2
        if self._blocked():
            p_dist += 2.0
        s.p_distribution += (p_dist - s.p_distribution) * min(1.0, dt / 4.0)

        # ---- inlet flow ------------------------------------------------------
        supply_dp = max(0.2, 1.6 - (s.tk101_m / TANK_HEIGHT_M))
        q_in_target = 85.0 * (s.lcv_pos / 100.0) * math.sqrt(supply_dp / 1.6)
        s.q_inlet += (q_in_target - s.q_inlet) * min(1.0, dt / 3.0)

        # ---- tank mass balance ----------------------------------------------
        d_m = (s.q_inlet - s.q_pump) / TANK_AREA_M2 / 3600.0 * dt
        s.tk101_m = _clamp(s.tk101_m + d_m, 0.0, TANK_HEIGHT_M)

        # LSLL-101 dry-run interlock: the tank bottom margin trips the duty pump
        if s.tk101_m / TANK_HEIGHT_M * 100.0 < 8.0 and s.pump_a_running and not s.pump_b_running:
            s.pump_a_running = False
            s.pump_health = 0.0
            self.run.event("trip", "LSLL-101 low-low level — P-101A tripped by dry-run interlock")

        # ---- filter loading --------------------------------------------------
        loading = float(f.get("filter_loading_mult", 1.0)) if self.run.fault_active else 1.0
        s.filter_load += s.q_process * 2.2e-6 * loading * dt
        s.filter_dp = 0.12 + s.filter_load * 0.55
        if s.filter_dp > 1.35:
            s.filter_dp = 1.35

        # ---- outlet and dosing ----------------------------------------------
        # distribution demand is 52 m3/h; LIC-102 trims around a 65 % band by
        # biasing the outlet, which is how a level-trimmed outlet actually behaves
        demand = 52.0 + max(0.0, s.tk102_pct - 65.0) * 1.4 - max(0.0, 45.0 - s.tk102_pct) * 1.4
        q_out_target = max(0.0, min(demand, s.q_process * 1.05))
        if self._blocked():
            q_out_target *= 0.05
        s.q_outlet += (q_out_target - s.q_outlet) * min(1.0, dt / 5.0)

        d_tk102 = (s.q_process - s.q_outlet) / TK102_AREA_M2 / TK102_HEIGHT_M / 3600.0 * 100.0 * dt
        s.tk102_pct = _clamp(s.tk102_pct + d_tk102, 0.0, 100.0)

        dose_mult = float(f.get("dose_output_mult", 1.0)) if self.run.fault_active else 1.0
        s.q_dose = DOSE_RATED_LPH * (s.q_process / 60.0) * (DOSE_TARGET_PPM / 2.0) * dose_mult
        d_tk201 = -(s.q_dose / 1000.0) / 3.0 / 3600.0 * 100.0 * dt
        s.tk201_pct = _clamp(s.tk201_pct + d_tk201, 0.0, 100.0)

        # ---- energy balance on the HX outlet node ----------------------------
        ua = UA_MAX_KW_PER_K * (s.tcv_pos / 100.0)
        # dT/dt = [Q(Tin - Tout) + UA(Thot - Tout)] / V   (per hour)
        dT = (s.q_process * (T_PROCESS_IN - s.t_outlet) + ua * (s.t_hot - s.t_outlet)) \
            / HX_VOLUME_M3 / 3600.0 * dt
        s.t_outlet = _clamp(s.t_outlet + dT, 5.0, 95.0)

        self.run.t = t + dt
        s.t = self.run.t
        self.run.steps += 1

        if record:
            self._check_alarms()

    # -- measurements with fault layer --------------------------------------
    def _sp(self, loop: str) -> float:
        override = self.run.fault.get("lic_sp") if loop == "LIC-101" else None
        if override is not None and self.run.fault_active:
            return override
        return self.sp[loop]

    def _read_flow(self) -> float:
        f = self.run.fault
        if f.get("ft_disconnected") and self.run.fault_active:
            return -3.2       # 3.8 mA maps below zero on a 0-80 range
        return self.s.q_process

    def _read_level(self) -> float:
        true_pct = self.s.tk101_m / TANK_HEIGHT_M * 100.0
        if f_stuck(self.run):
            if "lt_frozen" not in self.run.counters:
                self.run.counters["lt_frozen"] = true_pct
            return self.run.counters["lt_frozen"]
        return true_pct

    def _read_temp(self) -> float:
        return self.s.t_outlet

    def _read_pressure(self) -> float:
        drift = 0.0
        f = self.run.fault
        if f.get("pt_drift_bar_per_s") and self.run.fault_active:
            drift = min(f.get("pt_drift_max", 1.5),
                        f["pt_drift_bar_per_s"] * (self.run.t - SCENARIOS[self.run.scenario]["inject_at_s"]))
        return self.s.p_discharge + drift

    # -- alarms -------------------------------------------------------------
    def _check_alarms(self) -> None:
        s = self.s
        level_pct = s.tk101_m / TANK_HEIGHT_M * 100.0
        defs = [
            ("LSHH-101", "LT-101", "critical", level_pct, 92.0, ">", "TK-101 level high-high - overflow risk"),
            ("LSH-101", "LT-101", "warning", level_pct, 85.0, ">", "TK-101 level high"),
            ("LSLL-101", "LT-101", "critical", level_pct, 8.0, "<", "TK-101 level low-low - pump suction protection"),
            ("LSL-101", "LT-101", "warning", level_pct, 15.0, "<", "TK-101 level low"),
            ("PAH-101", "PT-101", "critical", s.p_discharge, 7.6, ">", "Pump discharge pressure high"),
            ("PAL-101", "PT-101", "warning", s.p_discharge, 1.0, "<", "Pump discharge pressure low"),
            ("DPAH-101", "DPT-101", "warning", s.filter_dp, 1.05, ">", "Filter dP high - backwash required"),
            ("DPAHH-101", "DPT-101", "critical", s.filter_dp, 1.30, ">", "Filter dP high-high - bed blinding"),
            ("TAH-101", "TT-101", "warning", s.t_outlet, 50.0, ">", "HX outlet temperature high"),
            ("TAL-101", "TT-101", "warning", s.t_outlet, 24.0, "<", "HX outlet temperature low"),
            ("FAH-101", "FT-101", "warning", s.q_process, 78.0, ">", "Raw water flow high"),
            ("LAH-201", "LT-201", "warning", s.tk201_pct, 15.0, "<", "Chemical tank level low"),
            ("LAH-102", "LT-102", "warning", s.tk102_pct, 90.0, ">", "Treated water tank level high"),
        ]
        for code, tag, sev, value, limit, op, msg in defs:
            active = value > limit if op == ">" else value < limit
            key = (tag, code)
            if active and key not in self.run.alarm_keys:
                self.run.alarm_keys.add(key)
                self.run.alarms.append(Alarm(code=code, tag=tag, severity=sev, message=msg,
                                             value=value, limit=limit, t=self.run.t))
                self.run.event("alarm", f"{code} {msg} ({value:.2f} vs {limit})")
            elif not active and key in self.run.alarm_keys:
                # 2 % hysteresis band on the way out
                released = value < limit - abs(limit) * 0.02 if op == ">" else value > limit + abs(limit) * 0.02
                if released:
                    self.run.alarm_keys.discard(key)

        # signal faults are alarms in their own right
        if self.run.fault.get("ft_disconnected") and self.run.fault_active:
            self._raise_once("SIG-101", "FT-101", "critical",
                             "FT-101 signal loss - loop current below 4 mA", 3.8, 4.0)
        if f_stuck(self.run) and self.run.fault_active:
            self._raise_once("SIG-102", "LT-101", "warning",
                             "LT-101 output frozen - no change over scan window", 0.0, 0.0)

        # loop deviation: a saturated output with the PV off setpoint is the
        # first evidence that the final element is not doing what it was told
        spans = {"FIC-101": 80.0, "LIC-101": 100.0, "TIC-101": 100.0, "PIC-101": 10.0}
        readings = {"FIC-101": self._read_flow(), "LIC-101": self._read_level(),
                    "TIC-101": self._read_temp(), "PIC-101": self._read_pressure()}
        for name, pid in self.loops.items():
            pv, sp = readings[name], self._sp(name)
            if pid.state.saturated and abs(pv - sp) > spans[name] * 0.08:
                self._raise_once(f"DEV-{name}", name, "warning",
                                 f"{name} output saturated at {pid.state.out:.0f} % with PV off setpoint",
                                 pv, sp)

    def _raise_once(self, code: str, tag: str, sev: str, msg: str, value: float, limit: float) -> None:
        key = (tag, code)
        if key in self.run.alarm_keys:
            return
        self.run.alarm_keys.add(key)
        self.run.alarms.append(Alarm(code=code, tag=tag, severity=sev, message=msg,
                                     value=value, limit=limit, t=self.run.t))
        self.run.event("alarm", f"{code} {msg}")

    # -- public API ---------------------------------------------------------
    def step(self, n: int = 1, speed: float = 1.0) -> dict:
        for _ in range(max(1, n)):
            if not self.run.running:
                break
            self._integrate(self.dt * speed)
            # one historian point per SAMPLE_S of simulated time, at every speed
            if self.run.t + 1e-9 >= self._next_sample:
                self._snapshot()
                while self._next_sample <= self.run.t + 1e-9:
                    self._next_sample += SAMPLE_S
        # The trend chart is fed from this payload, so the step response has to
        # carry the trace. Returning history=False here left the client with an
        # empty series that rendered as a single point at the left edge.
        return self.snapshot(tail=HISTORY_TAIL)

    def pause(self) -> None:
        self.run.running = False
        self.run.event("pause", "Simulation paused")

    def resume(self) -> None:
        self.run.running = True
        self.run.event("resume", "Simulation resumed")

    def reset(self) -> None:
        scenario = self.run.scenario
        project = self.run.project_id
        fresh = Plant(project, scenario, self.dt)
        self.run = fresh.run
        self.s = fresh.s
        self.loops = fresh.loops
        self.sp = fresh.sp
        self._next_sample = fresh._next_sample
        self.run.event("reset", "Simulation reset to initial conditions")

    def set_setpoint(self, loop: str, value: float) -> dict:
        if loop not in self.sp:
            raise KeyError(loop)
        lo, hi = _sp_limits(loop)
        self.sp[loop] = _clamp(value, lo, hi)
        self.run.event("setpoint", f"{loop} setpoint set to {self.sp[loop]:.2f}")
        return self.snapshot(tail=HISTORY_TAIL)

    def set_mode(self, loop: str, mode: str, output: float | None = None) -> dict:
        pid = self.loops[loop]
        if mode == "manual":
            pid.set_manual(output if output is not None else pid.state.out)
            self.run.event("mode", f"{loop} to MAN at {pid.state.out:.1f} %")
        else:
            pid.set_auto()
            self.run.event("mode", f"{loop} to AUTO (bumpless)")
        return self.snapshot(tail=HISTORY_TAIL)

    def _snapshot(self) -> None:
        s = self.s
        self.run.history.append({
            "t": round(self.run.t, 1),
            "flow": round(s.q_process, 2),
            "level": round(s.tk101_m / TANK_HEIGHT_M * 100.0, 2),
            "temp": round(s.t_outlet, 2),
            "pressure": round(s.p_discharge, 2),
            "flow_sp": round(self.sp["FIC-101"], 2),
            "level_sp": round(self._sp("LIC-101"), 2),
            "temp_sp": round(self.sp["TIC-101"], 2),
            "pressure_sp": round(self.sp["PIC-101"], 2),
            "fcv": round(s.fcv_pos, 1),
            "lcv": round(s.lcv_pos, 1),
            "tcv": round(s.tcv_pos, 1),
            "pcv": round(s.pcv_pos, 1),
        })
        if len(self.run.history) > 3000:
            del self.run.history[:1000]

    def snapshot(self, history: bool = True, tail: int = 240) -> dict:
        s = self.s
        return {
            "run_id": self.run.run_id,
            "simulated": True,
            "note": SIM_NOTE,
            "scenario": self.run.scenario,
            "scenario_name": SCENARIOS[self.run.scenario]["name"],
            "t": round(self.run.t, 1),
            "running": self.run.running,
            "fault_active": self.run.fault_active,
            "steps": self.run.steps,
            "process": {
                "flow": {"value": round(s.q_process, 2), "unit": "m3/h", "tag": "FT-101",
                         "range": [0, 80], "ma": round(to_ma(INSTRUMENTS["FT-101"], s.q_process), 2)},
                "level": {"value": round(s.tk101_m / TANK_HEIGHT_M * 100.0, 2), "unit": "%",
                          "metres": round(s.tk101_m, 3), "tag": "LT-101", "range": [0, 100],
                          "ma": round(to_ma(INSTRUMENTS["LT-101"], s.tk101_m / TANK_HEIGHT_M * 100.0), 2)},
                "temperature": {"value": round(s.t_outlet, 2), "unit": "degC", "tag": "TT-101",
                                "range": [0, 100], "ma": round(to_ma(INSTRUMENTS["TT-101"], s.t_outlet), 2)},
                "pressure": {"value": round(s.p_discharge, 2), "unit": "bar(g)", "tag": "PT-101",
                             "range": [0, 10], "ma": round(to_ma(INSTRUMENTS["PT-101"], s.p_discharge), 2),
                             "note": "gauge pressure; absolute = gauge + 1.013 bar"},
                "distribution_pressure": round(s.p_distribution, 2),
                "filter_dp": round(s.filter_dp, 3),
                "tank102_pct": round(s.tk102_pct, 2),
                "tank201_pct": round(s.tk201_pct, 2),
                "hot_supply": round(s.t_hot, 1),
                "dosing_lph": round(s.q_dose, 3),
            },
            "actuators": {
                "FCV-101": round(s.fcv_pos, 1), "LCV-101": round(s.lcv_pos, 1),
                "TCV-101": round(s.tcv_pos, 1), "PCV-101": round(s.pcv_pos, 1),
                "P-101A": {"running": s.pump_a_running, "speed": round(s.pump_speed, 1),
                           "health": round(s.pump_health, 3)},
                "P-101B": {"running": s.pump_b_running},
                "P-102": {"running": True},
            },
            "loops": {name: {"sp": round(self._sp(name), 2), "pv": round(pv, 2),
                             "unit": LOOP_UNITS[name], **pid.as_dict()}
                      for name, pid, pv in (
                          ("FIC-101", self.loops["FIC-101"], self._read_flow()),
                          ("LIC-101", self.loops["LIC-101"], self._read_level()),
                          ("TIC-101", self.loops["TIC-101"], self._read_temp()),
                          ("PIC-101", self.loops["PIC-101"], self._read_pressure()),
                      )},
            "alarms": [a.as_dict() for a in self.run.alarms[-40:]],
            "active_alarms": len(self.run.alarm_keys),
            "events": self.run.events[-40:],
            "history": self.run.history[-tail:] if history else [],
        }


def f_stuck(run: Run) -> bool:
    return bool(run.fault.get("lt_stuck")) and run.fault_active


def _clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else hi if v > hi else v


def _sp_limits(loop: str) -> tuple[float, float]:
    return {
        "FIC-101": (10.0, 78.0),
        "LIC-101": (20.0, 90.0),
        "TIC-101": (20.0, 60.0),
        "PIC-101": (2.0, 7.0),
    }.get(loop, (0.0, 100.0))


# ---------------------------------------------------------------------------
# Investigation: deterministic reasoning over the recorded trace, then an
# optional LLM narrative. The LLM never decides the diagnosis.
# ---------------------------------------------------------------------------
def investigate(plant: Plant) -> dict:
    run = plant.run
    scenario = SCENARIOS[run.scenario]
    alarms = [a.as_dict() for a in run.alarms]
    first_alarm = alarms[0] if alarms else None

    symptoms: list[str] = []
    s = plant.s
    if s.q_process < 5 and (s.pump_a_running or s.pump_b_running):
        symptoms.append("Flow near zero with a running pump")
    if s.p_discharge > 7.0:
        symptoms.append("Discharge pressure above the high alarm limit")
    if s.p_discharge < 1.2:
        symptoms.append("Discharge pressure below the low alarm limit")
    if s.tk101_m / TANK_HEIGHT_M * 100 > 85:
        symptoms.append("Raw water tank level above the high alarm")
    if s.tk101_m / TANK_HEIGHT_M * 100 < 15:
        symptoms.append("Raw water tank level below the low alarm")
    if s.t_outlet > 50:
        symptoms.append("Outlet temperature above the high alarm")
    if s.t_outlet < 24:
        symptoms.append("Outlet temperature below the low alarm")
    if s.filter_dp > 1.05:
        symptoms.append("Filter differential pressure above the backwash threshold")
    if not symptoms:
        symptoms.append("No out-of-band process variable at the time of investigation")

    timeline = [
        {"t": e["t"], "kind": e["kind"], "message": e["message"]}
        for e in run.events
    ]

    return {
        "run_id": run.run_id,
        "scenario": run.scenario,
        "scenario_name": scenario["name"],
        "simulated": True,
        "first_out": first_alarm,
        "symptoms": symptoms,
        "timeline": timeline,
        "candidates": [
            {"cause": c, "confidence": "primary" if i == 0 else "secondary"}
            for i, c in enumerate(scenario["investigation"][:3])
        ],
        "checklist": scenario["checks"],
        "reasoning_mode": "deterministic",
        "note": ("Diagnosis is computed from the model trace and the injected fault, "
                 "not generated by a language model. Every statement above is reproducible "
                 "from the run history."),
    }
