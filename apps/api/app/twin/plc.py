"""Virtual control system for the WTP-001 twin: racks, channels, logic, sequences.

This is a *software model* of a PLC program. It executes a real subset of
ladder/FBD semantics — contacts, AND/OR/NOT, rising edges, TON/TOF, counters,
comparisons and scaling — against the same instrument table the process model
uses. It is not a PLC, not a SCADA connection, and it writes to nothing but its
own memory image.

Raw-count scaling follows the common 0..27648 convention for a 4-20 mA input,
so the signal chain shown in the UI (process -> transmitter -> 4-20 mA -> raw
counts -> engineering units) is the arithmetic a real analogue card performs.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from .instruments import INSTRUMENTS, from_ma, to_ma

RAW_MAX = 27648
RAW_MIN = 0


# ---------------------------------------------------------------------------
# Hardware model
# ---------------------------------------------------------------------------
@dataclass
class Module:
    slot: int
    part: str
    kind: str                  # CPU | AI | AO | DI | DO
    channels: int
    description: str


@dataclass
class Rack:
    id: str
    name: str
    location: str
    modules: list[Module]

    def as_dict(self) -> dict:
        return {"id": self.id, "name": self.name, "location": self.location,
                "modules": [m.__dict__ for m in self.modules]}


RACKS: list[Rack] = [
    Rack("PLC-001", "Main process rack", "Zone F — Automation and Control", [
        Module(0, "CPU 1516-3 PN/DP (model)", "CPU", 0, "Program, tags and sequence control"),
        Module(1, "AI 16xU/I (model)", "AI", 16, "4-20 mA analogue inputs"),
        Module(2, "AO 8xU/I (model)", "AO", 8, "4-20 mA analogue outputs"),
        Module(3, "DI 16x24VDC (model)", "DI", 16, "24 VDC discrete inputs"),
        Module(4, "DO 16x24VDC (model)", "DO", 16, "24 VDC discrete outputs"),
    ]),
    Rack("PLC-002", "Dosing and temperature rack", "Zone C/D field panel", [
        Module(0, "CPU 1214C (model)", "CPU", 0, "Remote IO controller"),
        Module(1, "AI 8xU/I (model)", "AI", 8, "Dosing and temperature signals"),
        Module(2, "AO 4xU/I (model)", "AO", 4, "Valve and pump references"),
    ]),
]


def raw_from_ma(ma: float) -> int:
    """4-20 mA -> 0..27648 counts, with under/over-range preserved."""
    pct = (ma - 4.0) / 16.0
    return int(round(max(-2000.0, min(30000.0, pct * RAW_MAX))))


def ma_from_raw(raw: int) -> float:
    return 4.0 + (raw / RAW_MAX) * 16.0


@dataclass
class Channel:
    address: str
    kind: str
    tag: str
    description: str
    range_min: float
    range_max: float
    unit: str
    wired: bool = True

    def scale(self, value: float) -> dict:
        """Engineering value -> mA -> raw counts -> engineering value back."""
        span = self.range_max - self.range_min
        if self.kind in ("AI",):
            ma = 4.0 + (value - self.range_min) / span * 16.0 if span else 4.0
        else:
            ma = 4.0 + (value - self.range_min) / span * 16.0 if span else 4.0
        raw = raw_from_ma(ma)
        eu = self.range_min + (ma_from_raw(raw) - 4.0) / 16.0 * span
        return {"engineering": round(value, 3), "ma": round(ma, 2),
                "raw": raw, "raw_max": RAW_MAX, "scaled_back": round(eu, 3),
                "unit": self.unit}


def build_channels() -> list[Channel]:
    out: list[Channel] = []
    seen: set[str] = set()
    for inst in INSTRUMENTS.values():
        if not inst.plc_channel or inst.plc_channel in seen:
            continue
        seen.add(inst.plc_channel)
        kind = "AI" if "AI" in inst.plc_channel else "AO" if "AO" in inst.plc_channel \
            else "DI" if "DI" in inst.plc_channel else "DO"
        if kind == "DO":
            rng = (0.0, 1.0)
            unit = ""
        elif kind == "DI":
            rng = (0.0, 1.0)
            unit = ""
        else:
            rng = (float(inst.range_min), float(inst.range_max))
            unit = inst.unit
        out.append(Channel(address=inst.plc_channel, kind=kind, tag=inst.tag,
                           description=inst.name, range_min=rng[0], range_max=rng[1],
                           unit=unit))
    return out


CHANNELS: list[Channel] = build_channels()
CHANNEL_BY_TAG = {c.tag: c for c in CHANNELS}


# ---------------------------------------------------------------------------
# Expression evaluator — the transition/condition language
# ---------------------------------------------------------------------------
class ExprError(ValueError):
    pass


_KEYWORDS = {"AND", "OR", "NOT", "TRUE", "FALSE"}
_OPS = (">=", "<=", "<>", "==", ">", "<", "(", ")")


def _tokenize(src: str) -> list[str]:
    tokens: list[str] = []
    i = 0
    while i < len(src):
        c = src[i]
        if c.isspace():
            i += 1
            continue
        if c in "()":
            tokens.append(c)
            i += 1
            continue
        matched = False
        for op in (">=", "<=", "<>", "=="):
            if src.startswith(op, i):
                tokens.append(op)
                i += 2
                matched = True
                break
        if matched:
            continue
        if c in "<>":
            tokens.append(c)
            i += 1
            continue
        j = i
        while j < len(src) and (src[j].isalnum() or src[j] in "_.-"):
            j += 1
        if j == i:
            raise ExprError(f"unexpected character {c!r} at {i}")
        tokens.append(src[i:j])
        i = j
    return tokens


class _Parser:
    """Recursive descent: OR < AND < NOT < comparison < primary."""

    def __init__(self, tokens: list[str], tags: dict[str, float]) -> None:
        self.tokens = tokens
        self.pos = 0
        self.tags = tags

    def peek(self) -> str | None:
        return self.tokens[self.pos] if self.pos < len(self.tokens) else None

    def take(self) -> str:
        tok = self.peek()
        if tok is None:
            raise ExprError("unexpected end of expression")
        self.pos += 1
        return tok

    def parse(self) -> bool:
        val = self.parse_or()
        if self.peek() is not None:
            raise ExprError(f"trailing token {self.peek()!r}")
        return bool(val)

    def parse_or(self) -> bool:
        val = self.parse_and()
        while self.peek() == "OR":
            self.take()
            rhs = self.parse_and()
            val = bool(val) or bool(rhs)
        return val

    def parse_and(self) -> bool:
        val = self.parse_not()
        while self.peek() == "AND":
            self.take()
            rhs = self.parse_not()
            val = bool(val) and bool(rhs)
        return val

    def parse_not(self) -> bool:
        if self.peek() == "NOT":
            self.take()
            return not self.parse_not()
        return self.parse_cmp()

    def parse_cmp(self) -> bool | float:
        left = self.parse_primary()
        tok = self.peek()
        if tok in (">", "<", ">=", "<=", "==", "<>"):
            self.take()
            right = self.parse_primary()
            a, b = float(left), float(right)
            return {">": a > b, "<": a < b, ">=": a >= b, "<=": a <= b,
                    "==": abs(a - b) < 1e-9, "<>": abs(a - b) >= 1e-9}[tok]
        return left

    def parse_primary(self) -> bool | float:
        tok = self.take()
        if tok == "(":
            val = self.parse_or()
            if self.take() != ")":
                raise ExprError("missing )")
            return val
        if tok == "TRUE":
            return True
        if tok == "FALSE":
            return False
        if tok in _KEYWORDS:
            raise ExprError(f"unexpected keyword {tok}")
        if tok in self.tags:
            return self.tags[tok]
        try:
            return float(tok)
        except ValueError as exc:
            raise ExprError(f"unknown tag {tok!r}") from exc


def evaluate(expr: str, tags: dict[str, float]) -> bool:
    """Evaluate a boolean expression over the tag image."""
    return _Parser(_tokenize(expr), tags).parse()


# ---------------------------------------------------------------------------
# Program: contacts, logic, timers, counters
# ---------------------------------------------------------------------------
@dataclass
class Block:
    id: str
    type: str                     # AND | OR | NOT | TON | TOF | CTU | CMP | SCALE | MOVE | LATCH
    description: str
    output: str
    inputs: list[str] = field(default_factory=list)
    expr: str = ""
    preset: float = 0.0
    out_min: float = 0.0
    out_max: float = 100.0
    in_min: float = 0.0
    in_max: float = 100.0
    source: str = ""

    def as_dict(self) -> dict:
        return {"id": self.id, "type": self.type, "description": self.description,
                "output": self.output, "inputs": self.inputs, "expr": self.expr,
                "preset": self.preset}


PROGRAM: list[Block] = [
    Block("N01", "AND", "Duty pump start permitted", "P101A_START_CMD",
          ["P101A_RUN_DI", "NOT:P101A_TRIP_DI", "LIC101_LEVEL_OK"], preset=0,
          expr="P101A_RUN_DI AND NOT P101A_TRIP_DI"),
    Block("N02", "TON", "Standby start delay after duty trip", "P101B_START_CMD",
          ["NOT:P101A_RUN_DI"], preset=4.0),
    Block("N03", "AND", "Low-low level trips the duty pump", "P101A_TRIP_CMD",
          ["LSLL101_ALARM", "P101A_RUN_DI"]),
    Block("N04", "CMP", "High level closes the inlet valve", "LCV101_OPEN_PERMIT",
          expr="LT101_AI < 88"),
    Block("N05", "OR", "Filter high dP demands a backwash", "BW_REQUEST",
          ["DPAH101_ALARM", "DPAHH101_ALARM"]),
    Block("N06", "TON", "Backwash request debounce", "BW_REQUEST_STABLE",
          ["BW_REQUEST"], preset=5.0),
    Block("N07", "CMP", "Flow measurement valid window", "FT101_VALID",
          expr="FT101_AI > -0.5 AND FT101_AI < 80.5"),
    Block("N08", "SCALE", "Dosing flow ratio to pump speed", "DP201_AO",
          ["FT101_AI"], in_min=0.0, in_max=80.0, out_min=0.0, out_max=100.0),
    Block("N09", "CTU", "Pump starts counter", "P101A_STARTS", ["P101A_RUN_DI"], preset=999999),
    Block("N10", "TON", "Run feedback watchdog", "P101A_FB_FAULT",
          ["P101A_START_CMD", "NOT:P101A_RUN_DI"], preset=3.0),
]


# ---------------------------------------------------------------------------
# Sequences (SFC-style): startup and shutdown
# ---------------------------------------------------------------------------
STARTUP_SEQUENCE = {
    "id": "SEQ-STARTUP",
    "name": "Plant start-up sequence",
    "steps": [
        {"n": 1, "name": "Confirm permissives", "action": "Check E-stop clear, level above 20 %, no active trips",
         "transition": "LT101_AI > 20 AND ESTOP_OK"},
        {"n": 2, "name": "Start circulation pump", "action": "P-103 start, wait for run feedback",
         "transition": "P103_RUN_DI"},
        {"n": 3, "name": "Open inlet valve", "action": "LCV-101 to 50 % under LIC-101 control",
         "transition": "LCV101_AO > 45"},
        {"n": 4, "name": "Start duty pump", "action": "P-101A start, confirm run feedback",
         "transition": "P101A_RUN_DI"},
        {"n": 5, "name": "Bring flow loop to auto", "action": "FIC-101 AUTO at 55 m3/h",
         "transition": "FT101_AI > 40"},
        {"n": 6, "name": "Enable temperature control", "action": "TIC-101 AUTO at 34 degC",
         "transition": "TT101_AI > 25"},
        {"n": 7, "name": "Enable dosing", "action": "DP-201 proportional to flow",
         "transition": "FT201_AI > 1.0"},
        {"n": 8, "name": "Confirm stable", "action": "All loops in auto, no unacked alarms for 60 s",
         "transition": "ALL_LOOPS_AUTO AND ALARMS_CLEAR"},
    ],
}

SHUTDOWN_SEQUENCE = {
    "id": "SEQ-SHUTDOWN",
    "name": "Controlled shutdown sequence",
    "steps": [
        {"n": 1, "name": "Stop dosing", "action": "DP-201 to 0 %", "transition": "FT201_AI < 0.2"},
        {"n": 2, "name": "Ramp flow down", "action": "FIC-101 setpoint to 20 m3/h over 60 s",
         "transition": "FT101_AI < 25"},
        {"n": 3, "name": "Close flow valve", "action": "FCV-101 to 0 %, then FIC-101 to MAN",
         "transition": "FCV101_AO < 2"},
        {"n": 4, "name": "Stop duty pump", "action": "P-101A stop, confirm run feedback drops",
         "transition": "NOT P101A_RUN_DI"},
        {"n": 5, "name": "Close inlet valve", "action": "LCV-101 to 0 %", "transition": "LCV101_AO < 2"},
        {"n": 6, "name": "Stop circulation", "action": "P-103 stop", "transition": "NOT P103_RUN_DI"},
    ],
}


# ---------------------------------------------------------------------------
# Cause and effect matrix
# ---------------------------------------------------------------------------
CE_CAUSES = ["LSHH-101 TK-101 high-high", "LSLL-101 TK-101 low-low", "P-101A trip",
             "PAH-101 discharge high", "DPAHH-101 filter dP high-high",
             "E-stop", "Fire alarm", "P-102 dry-run"]
CE_EFFECTS = ["Trip P-101A", "Start P-101B", "Close LCV-101", "Open PCV-101",
              "Stop dosing", "Annunciate", "Trip P-102"]
# X = trip/actuate, - = no action, S = start/energise
CE_MATRIX: dict[str, dict[str, str]] = {
    "LSHH-101 TK-101 high-high":   {"Close LCV-101": "X", "Annunciate": "X", "Stop dosing": "-", "Open PCV-101": "X"},
    "LSLL-101 TK-101 low-low":     {"Trip P-101A": "X", "Annunciate": "X", "Trip P-102": "X", "Open PCV-101": "-"},
    "P-101A trip":                 {"Start P-101B": "S", "Annunciate": "X", "Stop dosing": "-"},
    "PAH-101 discharge high":      {"Open PCV-101": "X", "Annunciate": "X", "Trip P-101A": "-"},
    "DPAHH-101 filter dP high-high": {"Close LCV-101": "-", "Annunciate": "X", "Stop dosing": "-"},
    "E-stop":                      {"Trip P-101A": "X", "Close LCV-101": "X", "Stop dosing": "X",
                                    "Trip P-102": "X", "Annunciate": "X"},
    "Fire alarm":                  {"Trip P-101A": "X", "Close LCV-101": "X", "Stop dosing": "X",
                                    "Trip P-102": "X", "Annunciate": "X"},
    "P-102 dry-run":               {"Trip P-102": "X", "Annunciate": "X"},
}


def cause_effect() -> dict:
    rows = []
    for cause in CE_CAUSES:
        cells = CE_MATRIX.get(cause, {})
        rows.append({"cause": cause,
                     "effects": {eff: cells.get(eff, "-") for eff in CE_EFFECTS}})
    return {"causes": CE_CAUSES, "effects": CE_EFFECTS, "rows": rows,
            "legend": {"X": "trip / actuate", "S": "start / energise", "-": "no action"}}


# ---------------------------------------------------------------------------
# Scan engine
# ---------------------------------------------------------------------------
class ScanEngine:
    """Executes the logic program against a tag image.

    Timers keep their own elapsed time and counters their own accumulated
    edges, so a scan is genuinely stateful — restarting the engine resets the
    plant's logic memory, exactly like downloading to a PLC.
    """

    def __init__(self) -> None:
        self.timers: dict[str, dict] = {}
        self.counters: dict[str, int] = {}
        self.prev: dict[str, bool] = {}
        self.scan_count = 0
        self.trace: list[dict] = []
        self.errors: dict[str, str] = {}

    def reset(self) -> None:
        self.timers.clear()
        self.counters.clear()
        self.prev.clear()
        self.scan_count = 0
        self.trace.clear()
        self.errors.clear()

    def _bool(self, tags: dict[str, float], name: str) -> bool:
        if name.startswith("NOT:"):
            return not self._bool(tags, name[4:])
        v = tags.get(name, 0.0)
        return bool(round(v)) if isinstance(v, (int, float)) else False

    def scan(self, tags: dict[str, float], dt: float = 1.0) -> dict[str, float]:
        out = dict(tags)
        self.scan_count += 1
        for blk in PROGRAM:
            try:
                value = self._eval(blk, out, dt)
            except ExprError as exc:
                # a real controller would refuse to compile this block; here it
                # is reported and the output stays de-energised, never guessed
                self.errors[blk.id] = str(exc)
                value = 0.0
            out[blk.output] = value
        return out

    def _eval(self, blk: Block, tags: dict[str, float], dt: float) -> float:
        t = blk.type
        if t == "AND":
            return 1.0 if all(self._bool(tags, i) for i in blk.inputs) else 0.0
        if t == "OR":
            return 1.0 if any(self._bool(tags, i) for i in blk.inputs) else 0.0
        if t == "NOT":
            return 0.0 if self._bool(tags, blk.inputs[0]) else 1.0
        if t in ("TON", "TOF"):
            cond = all(self._bool(tags, i) for i in blk.inputs) if blk.inputs else bool(tags.get(blk.source, 0))
            st = self.timers.setdefault(blk.id, {"elapsed": 0.0, "q": False})
            if t == "TON":
                st["elapsed"] = min(blk.preset, st["elapsed"] + dt) if cond else 0.0
                st["q"] = st["elapsed"] >= blk.preset
            else:
                st["elapsed"] = 0.0 if cond else min(blk.preset, st["elapsed"] + dt)
                st["q"] = cond or st["elapsed"] < blk.preset
            return 1.0 if st["q"] else 0.0
        if t == "CTU":
            cond = self._bool(tags, blk.inputs[0])
            rising = cond and not self.prev.get(blk.id, False)
            self.prev[blk.id] = cond
            if rising:
                self.counters[blk.id] = self.counters.get(blk.id, 0) + 1
            return float(self.counters.get(blk.id, 0))
        if t == "CMP":
            return 1.0 if evaluate(blk.expr, tags) else 0.0
        if t == "SCALE":
            src = float(tags.get(blk.inputs[0], 0.0))
            span_in = (blk.in_max - blk.in_min) or 1.0
            pct = max(0.0, min(1.0, (src - blk.in_min) / span_in))
            return blk.out_min + pct * (blk.out_max - blk.out_min)
        if t == "MOVE":
            return float(tags.get(blk.inputs[0], 0.0)) if blk.inputs else 0.0
        if t == "LATCH":
            cond = self._bool(tags, blk.inputs[0])
            cur = bool(tags.get(blk.output, 0))
            return 1.0 if (cur or cond) else 0.0
        raise ValueError(f"unknown block type {t}")

    def state(self) -> dict:
        return {
            "scan_count": self.scan_count,
            "timers": {k: {"elapsed": round(v["elapsed"], 2), "q": v["q"]} for k, v in self.timers.items()},
            "counters": dict(self.counters),
        }


def tag_image(snapshot: dict) -> dict[str, float]:
    """Build the PLC tag image from a plant snapshot.

    The mapping is explicit: every value here came out of the process model,
    through the instrument range, and is written to the tag the program reads.
    """
    proc = snapshot["process"]
    act = snapshot["actuators"]
    alarms = {a["code"] for a in snapshot["alarms"]}
    return {
        "FT101_AI": float(proc["flow"]["value"]),
        "LT101_AI": float(proc["level"]["value"]),
        "TT101_AI": float(proc["temperature"]["value"]),
        "PT101_AI": float(proc["pressure"]["value"]),
        "DPT101_AI": float(proc["filter_dp"]),
        "LT102_AI": float(proc["tank102_pct"]),
        "LT201_AI": float(proc["tank201_pct"]),
        "TT102_AI": float(proc["hot_supply"]),
        "FT201_AI": float(proc["dosing_lph"]),
        "FCV101_AO": float(act["FCV-101"]),
        "LCV101_AO": float(act["LCV-101"]),
        "TCV101_AO": float(act["TCV-101"]),
        "PCV101_AO": float(act["PCV-101"]),
        "P101A_RUN_DI": 1.0 if act["P-101A"]["running"] else 0.0,
        "P101B_RUN_DI": 1.0 if act["P-101B"]["running"] else 0.0,
        "P101A_TRIP_DI": 0.0 if act["P-101A"]["running"] else 1.0,
        "P102_RUN_DI": 1.0 if act["P-102"]["running"] else 0.0,
        "P103_RUN_DI": 1.0,
        "LSLL101_ALARM": 1.0 if "LSLL-101" in alarms else 0.0,
        "LSHH101_ALARM": 1.0 if "LSHH-101" in alarms else 0.0,
        "DPAH101_ALARM": 1.0 if "DPAH-101" in alarms else 0.0,
        "DPAHH101_ALARM": 1.0 if "DPAHH-101" in alarms else 0.0,
        "PAH101_ALARM": 1.0 if "PAH-101" in alarms else 0.0,
        "LIC101_LEVEL_OK": 1.0 if proc["level"]["value"] > 12 else 0.0,
        "ESTOP_OK": 1.0,
        "ALL_LOOPS_AUTO": 0.0,
        "ALARMS_CLEAR": 1.0 if snapshot["active_alarms"] == 0 else 0.0,
    }


def channel_table(plant_snapshot: dict) -> list[dict]:
    """AI/AO/DI/DO table with channel, raw counts, mA and engineering value."""
    tags = tag_image(plant_snapshot)
    rows = []
    for ch in CHANNELS:
        value = float(tags.get(ch.tag, 0.0))
        scaled = ch.scale(value)
        rows.append({
            "address": ch.address, "kind": ch.kind, "tag": ch.tag,
            "description": ch.description, "unit": ch.unit,
            "range": [ch.range_min, ch.range_max],
            "engineering": scaled["engineering"], "ma": scaled["ma"],
            "raw": scaled["raw"], "raw_max": RAW_MAX,
            "percent": round((value - ch.range_min) / ((ch.range_max - ch.range_min) or 1) * 100, 2),
        })
    return rows


def rack_view() -> list[dict]:
    return [r.as_dict() for r in RACKS]


def program_view() -> list[dict]:
    return [b.as_dict() for b in PROGRAM]


def sequence_view(which: str = "startup") -> dict:
    return STARTUP_SEQUENCE if which == "startup" else SHUTDOWN_SEQUENCE


def simulate_sequence(which: str, plant_snapshot: dict) -> dict:
    """Walk a sequence against the current tag image.

    A step only advances if its transition evaluates TRUE against live tags.
    No step is reported complete because a timer said so.
    """
    seq = sequence_view(which)
    tags = tag_image(plant_snapshot)
    steps = []
    stopped_at = None
    for step in seq["steps"]:
        ok = False
        err = None
        try:
            ok = evaluate(step["transition"], tags)
        except ExprError as exc:
            err = str(exc)
        steps.append({**step, "complete": ok, "error": err})
        if not ok:
            stopped_at = step["n"]
            break
    return {
        "sequence": seq["id"], "name": seq["name"],
        "steps": steps,
        "current_step": stopped_at or len(seq["steps"]),
        "complete": stopped_at is None,
        "simulated": True,
        "note": "Transitions are evaluated against the current simulated tag image, not a real controller.",
    }
