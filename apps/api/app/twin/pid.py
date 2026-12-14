"""Discrete PID controller used by the WTP-001 twin.

Why a hand-written controller instead of a library: the twin has to expose the
internals the operator tunes — P/I/D terms, integral accumulator, output
clamps, the anti-windup state — so the PID lab can plot each contribution and
the A/B comparison can explain a difference in behaviour by pointing at a
number, not at a vibe.

Form: positional, derivative on measurement (no setpoint kick), trapezoidal
integration, back-calculation anti-windup, bumpless MAN/AUTO transfer.

All values are SIMULATED. No controller output is written to any real device.
"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class PIDConfig:
    kp: float = 1.0
    ki: float = 0.1          # 1/s
    kd: float = 0.0          # s
    out_min: float = 0.0
    out_max: float = 100.0
    direct: bool = True      # True: output rises when PV > SP
    sample_s: float = 0.5
    derivative_filter: float = 0.1   # 0..1, lower = smoother
    track_time_s: float = 8.0        # back-calculation tracking time constant


@dataclass
class PIDState:
    integral: float = 0.0
    prev_pv: float | None = None
    prev_out: float | None = None
    last_error: float = 0.0
    p_term: float = 0.0
    i_term: float = 0.0
    d_term: float = 0.0
    d_filtered: float = 0.0
    out: float = 0.0
    saturated: bool = False
    windup_corrections: int = 0


class PID:
    """One control loop. Step it once per scan; read `.state` for the terms.

    `direct=True` means the loop is direct-acting: increasing output increases
    the PV (flow valve, inlet valve, hot water valve). `direct=False` is
    reverse-acting (recirculation valve: more open = lower pressure).
    """

    def __init__(self, config: PIDConfig | None = None) -> None:
        self.config = config or PIDConfig()
        self.state = PIDState()
        self.auto: bool = True

    # ---- operator actions -------------------------------------------------
    def set_manual(self, output: float) -> None:
        self.auto = False
        self.state.out = _clamp(output, self.config.out_min, self.config.out_max)

    def set_auto(self) -> None:
        """Bumpless transfer: the integral is pre-loaded so the first auto scan
        reproduces the manual output instead of stepping the valve."""
        if not self.auto:
            self.state.integral = self.state.out
            self.state.prev_pv = None
            self.state.d_filtered = 0.0
            self.auto = True

    def reset(self) -> None:
        self.state = PIDState()

    # ---- scan -------------------------------------------------------------
    def step(self, sp: float, pv: float, dt: float) -> float:
        c, s = self.config, self.state
        error = (sp - pv) if c.direct else (pv - sp)
        s.last_error = error

        p = c.kp * error
        s.p_term = p

        if not self.auto:
            s.i_term = 0.0
            s.d_term = 0.0
            s.prev_pv = pv
            s.saturated = True
            return s.out

        # derivative on measurement only — a setpoint step must not kick the valve
        if s.prev_pv is not None and dt > 0:
            raw = -(pv - s.prev_pv) / dt
            if not c.direct:
                raw = -raw
            a = _clamp(c.derivative_filter, 0.01, 1.0)
            s.d_filtered = (1 - a) * s.d_filtered + a * raw
        s.prev_pv = pv
        s.d_term = c.kd * s.d_filtered

        # integral, plus back-calculation against the clamped output
        s.integral += c.ki * error * dt
        raw_out = s.integral + p + s.d_term

        clamped = _clamp(raw_out, c.out_min, c.out_max)
        s.saturated = abs(clamped - raw_out) > 1e-9
        if s.saturated:
            # bleed the accumulator back toward the achievable output
            excess = raw_out - clamped
            s.integral -= excess * min(1.0, dt / max(c.track_time_s, 1e-6))
            raw_out = clamped
            s.windup_corrections += 1

        s.out = raw_out
        s.i_term = s.integral
        return s.out

    def as_dict(self) -> dict:
        c, s = self.config, self.state
        return {
            "auto": self.auto,
            "terms": {"p": round(s.p_term, 4), "i": round(s.i_term, 4), "d": round(s.d_term, 4)},
            "out": round(s.out, 3),
            "integral": round(s.integral, 3),
            "saturated": s.saturated,
            "windup_corrections": s.windup_corrections,
            "tuning": {"kp": c.kp, "ki": c.ki, "kd": c.kd,
                       "out_min": c.out_min, "out_max": c.out_max,
                       "direct": c.direct},
        }


def _clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else hi if v > hi else v


# ---- response metrics -----------------------------------------------------

def step_metrics(times: list[float], values: list[float], sp: float,
                 pv_start: float, direction: int = 1) -> dict:
    """Rise time, overshoot, settling time and steady-state error for a step.

    `direction` is +1 for a rising step and -1 for a falling one. Values are
    computed from the recorded trace, not asserted: an unsettled loop reports
    settling_time_s = None rather than a flattering number.
    """
    if not times or not values:
        return {"rise_time_s": None, "overshoot_pct": None, "settling_time_s": None,
                "steady_state_error": None, "settled": False}

    span = abs(sp - pv_start) or 1e-9
    t0 = times[0]

    # rise time: 10% -> 90% of the step
    t10 = t90 = None
    for t, v in zip(times, values):
        prog = direction * (v - pv_start) / span
        if t10 is None and prog >= 0.10:
            t10 = t
        if t90 is None and prog >= 0.90:
            t90 = t
            break
    rise = (t90 - t10) if (t10 is not None and t90 is not None) else None

    # overshoot: furthest excursion past setpoint, as % of the step
    peak = max(values, key=lambda v: direction * (v - sp))
    over = direction * (peak - sp) / span * 100.0
    overshoot = max(0.0, over)

    # settling: last time the trace leaves a 2% band around the setpoint
    band = 0.02 * span
    settle = None
    for t, v in zip(times, values):
        if abs(v - sp) > band:
            settle = None
        elif settle is None:
            settle = t
    if settle is not None:
        settle = settle - t0

    sse = values[-1] - sp
    return {
        "rise_time_s": round(rise, 2) if rise is not None else None,
        "overshoot_pct": round(overshoot, 2),
        "settling_time_s": round(settle, 2) if settle is not None else None,
        "steady_state_error": round(sse, 3),
        "settled": settle is not None,
    }
