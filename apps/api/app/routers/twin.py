"""Twin API: instruments, virtual PLC, loop lab, commissioning, calibration."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import (
    AuditLog, CalibrationRecord, CommissioningRun, Equipment, LoopConfig, PunchItem,
    Tag, TrainingProgress, WorkOrder,
)
from ..twin import commissioning, plc
from ..twin.instruments import BY_VARIABLE, INSTRUMENTS, as_dict
from ..twin.library import LIBRARY, LIBRARY_BY_ID, TAG_TO_TYPE
from ..twin.pid import PIDConfig, step_metrics
from ..twin.process import SCENARIOS, Plant, investigate

router = APIRouter(prefix="/api/projects", tags=["twin"])

LOOPS = {
    "FIC-101": {"pv": "FT-101", "final": "FCV-101", "variable": "flow", "unit": "m3/h",
                "sp": 55.0, "limits": [10.0, 78.0],
                "description": "Holds filtration feed flow by throttling FCV-101."},
    "LIC-101": {"pv": "LT-101", "final": "LCV-101", "variable": "level", "unit": "%",
                "sp": 55.0, "limits": [20.0, 90.0],
                "description": "Holds raw water inventory by positioning the inlet valve."},
    "TIC-101": {"pv": "TT-101", "final": "TCV-101", "variable": "temperature", "unit": "degC",
                "sp": 34.0, "limits": [20.0, 60.0],
                "description": "Holds HX-101 outlet temperature by modulating hot water."},
    "PIC-101": {"pv": "PT-101", "final": "PCV-101", "variable": "pressure", "unit": "bar(g)",
                "sp": 6.2, "limits": [2.0, 7.0],
                "description": "Protects the discharge header by opening recirculation."},
}


def _fresh(project_id: int, scenario: str = "normal", warmup: int = 30) -> Plant:
    plant = Plant(project_id=project_id, scenario=scenario)
    plant.step(n=warmup)
    return plant


# ---------------------------------------------------------------------------
# instruments
# ---------------------------------------------------------------------------
@router.get("/{project_id}/twin/instruments")
def instruments(project_id: int):
    out = []
    for inst in INSTRUMENTS.values():
        d = as_dict(inst)
        d["library_type"] = TAG_TO_TYPE.get(inst.tag)
        d["signal_chain"] = _signal_chain(inst)
        out.append(d)
    return {"instruments": out, "count": len(out),
            "variables": {k: len(v) for k, v in BY_VARIABLE.items()}}


@router.get("/{project_id}/twin/instruments/{tag}")
def instrument(project_id: int, tag: str):
    inst = INSTRUMENTS.get(tag)
    if inst is None:
        raise HTTPException(404, f"unknown instrument {tag}")
    d = as_dict(inst)
    d["library_type"] = TAG_TO_TYPE.get(tag)
    d["signal_chain"] = _signal_chain(inst)
    d["library"] = LIBRARY_BY_ID.get(d["library_type"] or "", None)
    return d


def _signal_chain(inst) -> list[dict]:
    if inst.signal.startswith("local"):
        return [
            {"stage": "process", "detail": f"{inst.variable} variable at {inst.location}"},
            {"stage": "sensor", "detail": "mechanical element inside the device"},
            {"stage": "indication", "detail": "local dial only"},
            {"stage": "control system", "detail": "no channel — not visible to the PLC"},
        ]
    kind = "AI" if "AI" in inst.plc_channel else "AO" if "AO" in inst.plc_channel \
        else "DI" if "DI" in inst.plc_channel else "DO"
    return [
        {"stage": "process", "detail": f"{inst.variable} at {inst.location}"},
        {"stage": "sensor", "detail": f"{inst.name} primary element"},
        {"stage": "transmitter", "detail": f"{inst.signal}, range {inst.range_min}-{inst.range_max} {inst.unit}"},
        {"stage": "PLC channel", "detail": f"{inst.plc_channel} ({kind})"},
        {"stage": "control", "detail": f"{inst.controller or 'none'} / {inst.loop or 'monitoring only'}"},
    ]


# ---------------------------------------------------------------------------
# virtual PLC
# ---------------------------------------------------------------------------
@router.get("/{project_id}/twin/plc")
def plc_overview(project_id: int, scenario: str = "normal"):
    plant = _fresh(project_id, scenario)
    snap = plant.snapshot()
    tags = plc.tag_image(snap)
    engine = plc.ScanEngine()
    image = engine.scan(tags, 1.0)
    return {
        "racks": plc.rack_view(),
        "channels": plc.channel_table(snap),
        "program": plc.program_view(),
        "logic_state": {b.output: round(image.get(b.output, 0.0), 3) for b in plc.PROGRAM},
        "scan": engine.state(),
        "errors": engine.errors,
        "simulated": True,
        "note": ("Software model of a PLC program executing a real subset of ladder logic. "
                 "Not a physical controller and not connected to one."),
    }


@router.get("/{project_id}/twin/plc/sequences")
def sequences(project_id: int, scenario: str = "normal", which: str = "startup"):
    plant = _fresh(project_id, scenario)
    snap = plant.snapshot()
    return {
        "startup": plc.simulate_sequence("startup", snap),
        "shutdown": plc.simulate_sequence("shutdown", snap),
        "requested": which,
    }


@router.get("/{project_id}/twin/cause-effect")
def cause_effect(project_id: int):
    return plc.cause_effect()


# ---------------------------------------------------------------------------
# loop lab
# ---------------------------------------------------------------------------
class Tuning(BaseModel):
    kp: float = 1.6
    ki: float = 0.18
    kd: float = 0.0
    out_min: float = 0.0
    out_max: float = 100.0


class LoopSimRequest(BaseModel):
    loop: str = "FIC-101"
    tuning: Tuning = Field(default_factory=Tuning)
    step_to: float | None = None
    seconds: int = Field(default=180, ge=20, le=2400)
    sample_every: int = Field(default=2, ge=1, le=30)


def _run_loop(project_id: int, req: LoopSimRequest, tuning: Tuning | None = None) -> dict:
    if req.loop not in LOOPS:
        raise HTTPException(400, f"unknown loop {req.loop}")
    tune = tuning or req.tuning
    meta = LOOPS[req.loop]
    plant = _fresh(project_id)
    plant.loops[req.loop].config = PIDConfig(
        kp=tune.kp, ki=tune.ki, kd=tune.kd, out_min=tune.out_min, out_max=tune.out_max,
        direct=req.loop != "PIC-101")
    plant.loops[req.loop].state.integral = plant.loops[req.loop].state.out

    pv_start = {"flow": plant.s.q_process, "level": plant.s.tk101_m / 8.0 * 100,
                "temperature": plant.s.t_outlet, "pressure": plant.s.p_discharge}[meta["variable"]]
    step_to = req.step_to if req.step_to is not None else meta["sp"] * 1.08
    lo, hi = meta["limits"]
    step_to = max(lo, min(hi, step_to))
    plant.set_setpoint(req.loop, step_to)

    times, values, outs = [], [], []
    for i in range(req.seconds):
        plant.step(n=1)
        if i % req.sample_every == 0:
            times.append(round(plant.run.t, 1))
            values.append(round({"flow": plant.s.q_process,
                                 "level": plant.s.tk101_m / 8.0 * 100,
                                 "temperature": plant.s.t_outlet,
                                 "pressure": plant.s.p_discharge}[meta["variable"]], 3))
            outs.append(round(plant.loops[req.loop].state.out, 2))
    direction = 1 if step_to >= pv_start else -1
    metrics = step_metrics(times, values, step_to, pv_start, direction)
    return {
        "loop": req.loop, "unit": meta["unit"], "variable": meta["variable"],
        "final_element": meta["final"], "tuning": tune.model_dump(),
        "setpoint": round(step_to, 2), "start_value": round(pv_start, 3),
        "trace": {"t": times, "pv": values, "co": outs, "sp": round(step_to, 2)},
        "metrics": metrics,
        "saturated_scans": plant.loops[req.loop].state.windup_corrections,
        "simulated": True,
    }


@router.post("/{project_id}/twin/loops/simulate")
def loop_simulate(project_id: int, payload: LoopSimRequest):
    return _run_loop(project_id, payload)


class CompareRequest(BaseModel):
    loop: str = "FIC-101"
    a: Tuning = Field(default_factory=lambda: Tuning(kp=0.8, ki=0.08, kd=0.0))
    b: Tuning = Field(default_factory=lambda: Tuning(kp=3.2, ki=0.5, kd=0.0))
    step_to: float | None = None
    seconds: int = Field(default=180, ge=20, le=1800)


@router.post("/{project_id}/twin/loops/compare")
def loop_compare(project_id: int, payload: CompareRequest):
    req = LoopSimRequest(loop=payload.loop, step_to=payload.step_to, seconds=payload.seconds)
    ra = _run_loop(project_id, req, payload.a)
    rb = _run_loop(project_id, req, payload.b)
    verdict = _verdict(ra["metrics"], rb["metrics"])
    return {"a": ra, "b": rb, "verdict": verdict,
            "note": "Both candidates ran against the same model and the same setpoint step."}


def _verdict(a: dict, b: dict) -> list[str]:
    out = []
    for key, label, lower_better in (("overshoot_pct", "overshoot", True),
                                     ("settling_time_s", "settling time", True),
                                     ("rise_time_s", "rise time", True)):
        va, vb = a.get(key), b.get(key)
        if va is None or vb is None:
            out.append(f"{label}: not comparable — one run never settled")
            continue
        better = "A" if (va < vb) == lower_better else "B"
        out.append(f"{label}: A {va} vs B {vb} — {better} is tighter")
    return out


class SaveTuningRequest(BaseModel):
    loop_tag: str
    label: str = "candidate"
    tuning: Tuning = Field(default_factory=Tuning)
    setpoint: float = 0.0
    metrics: dict | None = None


@router.post("/{project_id}/twin/loops/configs")
def save_tuning(project_id: int, payload: SaveTuningRequest, db: Session = Depends(get_db)):
    row = LoopConfig(project_id=project_id, loop_tag=payload.loop_tag, label=payload.label,
                     kp=payload.tuning.kp, ki=payload.tuning.ki, kd=payload.tuning.kd,
                     setpoint=payload.setpoint, out_min=payload.tuning.out_min,
                     out_max=payload.tuning.out_max, metrics=payload.metrics)
    db.add(row)
    db.add(AuditLog(actor="web.operator", action="save_loop_tuning", target=payload.loop_tag,
                    detail={"label": payload.label, "kp": payload.tuning.kp}))
    db.commit()
    return {"id": row.id, "label": row.label}


@router.get("/{project_id}/twin/loops/configs")
def list_tunings(project_id: int, db: Session = Depends(get_db)):
    rows = db.scalars(select(LoopConfig).where(LoopConfig.project_id == project_id)
                      .order_by(LoopConfig.id.desc()).limit(40)).all()
    return [{"id": r.id, "loop_tag": r.loop_tag, "label": r.label, "kp": r.kp, "ki": r.ki,
             "kd": r.kd, "setpoint": r.setpoint, "metrics": r.metrics,
             "created_at": r.created_at.isoformat()} for r in rows]


@router.get("/{project_id}/twin/loops")
def loops(project_id: int):
    return {"loops": [{"tag": k, **v} for k, v in LOOPS.items()],
            "pid_implementation": "positional, derivative on measurement, back-calculation anti-windup"}


# ---------------------------------------------------------------------------
# what-if (deterministic first, explanation second)
# ---------------------------------------------------------------------------
class WhatIfRequest(BaseModel):
    scenario: str = "normal"
    seconds: int = Field(default=300, ge=30, le=3600)
    setpoints: dict[str, float] = Field(default_factory=dict)
    pump_speed: float | None = None


@router.post("/{project_id}/twin/what-if")
def what_if(project_id: int, payload: WhatIfRequest):
    if payload.scenario not in SCENARIOS:
        raise HTTPException(400, "unknown scenario")
    base = _fresh(project_id, payload.scenario)
    test = _fresh(project_id, payload.scenario)
    for loop, value in payload.setpoints.items():
        if loop in test.sp:
            try:
                test.set_setpoint(loop, value)
            except KeyError:
                raise HTTPException(400, f"unknown loop {loop}")
    if payload.pump_speed is not None:
        test.s.pump_speed = max(40.0, min(100.0, payload.pump_speed))
    base.step(n=payload.seconds)
    test.step(n=payload.seconds)

    def point(p: Plant) -> dict:
        return {"flow_m3h": round(p.s.q_process, 2),
                "level_pct": round(p.s.tk101_m / 8.0 * 100, 2),
                "temperature_c": round(p.s.t_outlet, 2),
                "pressure_bar": round(p.s.p_discharge, 2),
                "filter_dp": round(p.s.filter_dp, 3),
                "fcv_pct": round(p.s.fcv_pos, 1),
                "tcv_pct": round(p.s.tcv_pos, 1)}

    before, after = point(base), point(test)
    deltas = {k: round(after[k] - before[k], 2) for k in before}
    notes = []
    for k, v in deltas.items():
        if abs(v) < 0.01:
            continue
        notes.append(f"{k} moved {v:+.2f}")
    if not notes:
        notes.append("No measurable change — the operating point is pinned by a saturated loop or a physical limit.")
    return {
        "scenario": payload.scenario, "seconds": payload.seconds,
        "setpoints": payload.setpoints, "pump_speed": payload.pump_speed,
        "before": before, "after": after, "delta": deltas,
        "notes": notes,
        "alarms": [a.as_dict() for a in test.run.alarms[-10:]],
        "reasoning": "deterministic",
        "note": ("Computed by running the model twice from the same primed state. "
                 "No language model is involved in the numbers."),
    }


# ---------------------------------------------------------------------------
# alarms
# ---------------------------------------------------------------------------
@router.get("/{project_id}/twin/alarms")
def alarms(project_id: int, scenario: str = "fcv_stuck", seconds: int = 120):
    if scenario not in SCENARIOS:
        raise HTTPException(400, "unknown scenario")
    plant = Plant(project_id=project_id, scenario=scenario)
    plant.step(n=max(10, min(1200, seconds)))
    alarms_list = [a.as_dict() for a in plant.run.alarms]
    first_out = alarms_list[0] if alarms_list else None
    groups: dict[str, list[dict]] = {}
    for a in alarms_list:
        groups.setdefault(a["severity"], []).append(a)
    return {
        "run_id": plant.run.run_id, "scenario": scenario,
        "first_out": first_out,
        "ordering_note": ("First-out is the alarm that annunciated first in simulated time, "
                          "before acknowledgement — the sequence an operator needs."),
        "alarms": alarms_list,
        "by_severity": {k: len(v) for k, v in groups.items()},
        "events": plant.run.events[-30:],
        "simulated": True,
    }


# ---------------------------------------------------------------------------
# commissioning
# ---------------------------------------------------------------------------
@router.get("/{project_id}/twin/commissioning/workflow")
def workflow(project_id: int, db: Session = Depends(get_db)):
    insts = [as_dict(i) for i in INSTRUMENTS.values()]
    suite = commissioning.acceptance_suite(_fresh(project_id))
    punch = commissioning.punch_list(suite)
    return commissioning.workflow_status(insts, suite, punch)


@router.get("/{project_id}/twin/commissioning/acceptance")
def acceptance(project_id: int):
    return commissioning.acceptance_suite(_fresh(project_id))


@router.post("/{project_id}/twin/commissioning/acceptance")
def acceptance_run(project_id: int, db: Session = Depends(get_db)):
    suite = commissioning.acceptance_suite(_fresh(project_id))
    db.add(CommissioningRun(project_id=project_id, kind="fat", target="WTP-001",
                            result=suite["result"], payload=suite))
    db.add(AuditLog(actor="web.operator", action="run_acceptance_suite", target="WTP-001",
                    detail={"result": suite["result"],
                            "passed": suite["passed"], "total": suite["total"]}))
    db.commit()
    return suite


@router.get("/{project_id}/twin/commissioning/loop-check")
def loop_check(project_id: int, tag: str = "FT-101"):
    return commissioning.loop_check_lab(tag)


@router.get("/{project_id}/twin/commissioning/stroke")
def stroke(project_id: int, tag: str = "FCV-101"):
    return commissioning.stroke_test(tag)


@router.get("/{project_id}/twin/commissioning/pump")
def pump(project_id: int, tag: str = "P-101A"):
    return commissioning.pump_commissioning(tag)


@router.get("/{project_id}/twin/commissioning/punch")
def punch(project_id: int, db: Session = Depends(get_db)):
    suite = commissioning.acceptance_suite(_fresh(project_id))
    derived = commissioning.punch_list(suite)
    stored = db.scalars(select(PunchItem).where(PunchItem.project_id == project_id)).all()
    return {"derived": derived,
            "stored": [{"id": p.id, "code": p.code, "description": p.description,
                        "severity": p.severity, "status": p.status, "owner": p.owner}
                       for p in stored]}


class PunchAction(BaseModel):
    code: str
    description: str
    severity: str = "B"


@router.post("/{project_id}/twin/commissioning/punch")
def punch_add(project_id: int, payload: PunchAction, db: Session = Depends(get_db)):
    row = PunchItem(project_id=project_id, code=payload.code, description=payload.description,
                    severity=payload.severity)
    db.add(row)
    db.commit()
    return {"id": row.id, "code": row.code}


# ---------------------------------------------------------------------------
# calibration
# ---------------------------------------------------------------------------
@router.get("/{project_id}/twin/calibration/{tag}")
def calibration(project_id: int, tag: str, phase: str = "as-found"):
    try:
        return commissioning.calibration(tag, as_found=phase != "as-left")
    except KeyError:
        raise HTTPException(404, f"unknown instrument {tag}")


@router.post("/{project_id}/twin/calibration/{tag}")
def calibration_record(project_id: int, tag: str, phase: str = "as-found",
                       db: Session = Depends(get_db)):
    try:
        rec = commissioning.calibration(tag, as_found=phase != "as-left")
    except KeyError:
        raise HTTPException(404, f"unknown instrument {tag}")
    row = CalibrationRecord(project_id=project_id, tag=tag, phase=rec["phase"],
                            certificate=rec["certificate"],
                            max_error_pct=rec["max_error_pct_span"],
                            tolerance_pct=rec["tolerance_pct_span"],
                            result=rec["result"], points=rec["rows"])
    db.add(row)
    db.add(AuditLog(actor="web.operator", action="record_calibration", target=tag,
                    detail={"certificate": rec["certificate"], "result": rec["result"]}))
    db.commit()
    return {"id": row.id, **rec}


@router.get("/{project_id}/twin/calibration")
def calibration_records(project_id: int, db: Session = Depends(get_db)):
    rows = db.scalars(select(CalibrationRecord).where(CalibrationRecord.project_id == project_id)
                      .order_by(CalibrationRecord.id.desc()).limit(50)).all()
    return [{"id": r.id, "tag": r.tag, "phase": r.phase, "certificate": r.certificate,
             "max_error_pct": r.max_error_pct, "tolerance_pct": r.tolerance_pct,
             "result": r.result, "performed_at": r.performed_at.isoformat()} for r in rows]


# ---------------------------------------------------------------------------
# maintenance
# ---------------------------------------------------------------------------
class WorkOrderRequest(BaseModel):
    title: str
    equipment_tag: str = ""
    priority: str = "routine"
    description: str = ""
    source: str = "manual"


@router.get("/{project_id}/twin/work-orders")
def work_orders(project_id: int, db: Session = Depends(get_db)):
    rows = db.scalars(select(WorkOrder).where(WorkOrder.project_id == project_id)
                      .order_by(WorkOrder.id.desc()).limit(60)).all()
    if not rows:
        seeded = [
            ("WO-1001", "FCV-101 positioner calibration drift", "FCV-101", "high",
             "Stroke test shows 2.8 % deviation at mid-travel; positioner zero to be trimmed."),
            ("WO-1002", "Filter backwash due at 1.05 bar dP", "FLT-101", "routine",
             "Differential pressure trending up; schedule backwash before the high-high alarm."),
            ("WO-1003", "P-101A seal inspection", "P-101A", "routine",
             "Minor seep at the mechanical seal; inspect at next planned stop."),
        ]
        for i, (code, title, tag, prio, desc) in enumerate(seeded):
            db.add(WorkOrder(project_id=project_id, code=code, title=title,
                             equipment_tag=tag, priority=prio, description=desc,
                             source="commissioning"))
        db.commit()
        rows = db.scalars(select(WorkOrder).where(WorkOrder.project_id == project_id)).all()
    return [{"id": r.id, "code": r.code, "title": r.title, "equipment_tag": r.equipment_tag,
             "priority": r.priority, "status": r.status, "description": r.description,
             "source": r.source, "created_at": r.created_at.isoformat()} for r in rows]


@router.post("/{project_id}/twin/work-orders")
def work_order_add(project_id: int, payload: WorkOrderRequest, db: Session = Depends(get_db)):
    count = db.scalar(select(WorkOrder).where(WorkOrder.project_id == project_id)) is not None
    code = f"WO-{2000 + int(datetime.now(timezone.utc).timestamp()) % 7000}"
    row = WorkOrder(project_id=project_id, code=code, title=payload.title,
                    equipment_tag=payload.equipment_tag, priority=payload.priority,
                    description=payload.description, source=payload.source)
    db.add(row)
    db.commit()
    return {"id": row.id, "code": code, "created": True, "existing": count}


class CloseRequest(BaseModel):
    id: int


@router.post("/{project_id}/twin/work-orders/close")
def work_order_close(project_id: int, payload: CloseRequest, db: Session = Depends(get_db)):
    row = db.get(WorkOrder, payload.id)
    if row is None or row.project_id != project_id:
        raise HTTPException(404, "work order not found")
    row.status = "closed"
    row.closed_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": row.id, "status": row.status}


# ---------------------------------------------------------------------------
# training academy
# ---------------------------------------------------------------------------
TRAINING = [
    {"level": 1, "name": "Plant familiarisation", "focus": "Zones, tanks, pumps and the flow path.",
     "task": "Trace raw water from TK-101 through filtration to TK-102 in the 3D view."},
    {"level": 2, "name": "Read the P&ID", "focus": "Tag conventions, line types, instrument bubbles.",
     "task": "Find every instrument on the flow loop and name its function."},
    {"level": 3, "name": "Loop fundamentals", "focus": "PV, SP, CO and what the final element does.",
     "task": "Put FIC-101 in manual and hold flow, then return to auto without a step."},
    {"level": 4, "name": "Alarm response", "focus": "First-out, acknowledgement, escalation.",
     "task": "Work the high-level scenario from first alarm to a stable plant."},
    {"level": 5, "name": "Fault finding", "focus": "Separating a measurement fault from a process fault.",
     "task": "Diagnose the PT-101 drift using PI-101 as the independent check."},
    {"level": 6, "name": "Commissioning", "focus": "Loop checks, stroke tests, calibration records.",
     "task": "Run a stroke test and explain every deviation above 2 %."},
    {"level": 7, "name": "Tuning and optimisation", "focus": "Step response, overshoot, settling.",
     "task": "Tune FIC-101 for a 5 m3/h step with under 10 % overshoot."},
]


@router.get("/{project_id}/twin/training")
def training(project_id: int, operator: str = "web.operator", db: Session = Depends(get_db)):
    rows = db.scalars(select(TrainingProgress).where(
        TrainingProgress.project_id == project_id,
        TrainingProgress.operator == operator)).all()
    done = {r.level: r for r in rows}
    return [{"level": t["level"], "name": t["name"], "focus": t["focus"], "task": t["task"],
             "status": done[t["level"]].status if t["level"] in done else "not started",
             "score": done[t["level"]].score if t["level"] in done else 0.0}
            for t in TRAINING]


class TrainingComplete(BaseModel):
    level: int
    operator: str = "web.operator"
    score: float = 100.0


@router.post("/{project_id}/twin/training/complete")
def training_complete(project_id: int, payload: TrainingComplete, db: Session = Depends(get_db)):
    level = next((t for t in TRAINING if t["level"] == payload.level), None)
    if level is None:
        raise HTTPException(400, "level must be 1-7")
    row = db.scalar(select(TrainingProgress).where(
        TrainingProgress.project_id == project_id,
        TrainingProgress.operator == payload.operator,
        TrainingProgress.level == payload.level))
    if row is None:
        row = TrainingProgress(project_id=project_id, operator=payload.operator,
                               level=payload.level, name=level["name"])
        db.add(row)
    row.status = "complete"
    row.score = payload.score
    row.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"level": row.level, "status": row.status, "score": row.score}


# ---------------------------------------------------------------------------
# twin health
# ---------------------------------------------------------------------------
@router.get("/{project_id}/twin/health")
def twin_health(project_id: int, db: Session = Depends(get_db)):
    tags = db.scalars(select(Tag).where(Tag.project_id == project_id)).all()
    equipment = db.scalars(select(Equipment).where(Equipment.project_id == project_id)).all()
    mapped = [t for t in tags if t.equipment_id]
    with_channel = [i for i in INSTRUMENTS.values() if i.plc_channel]
    with_loop = [i for i in INSTRUMENTS.values() if i.loop]
    suite = commissioning.acceptance_suite(_fresh(project_id))

    checks = [
        {"check": "Tags mapped to a 3D object",
         "score": round(len(mapped) / max(1, len(tags)) * 100, 1),
         "detail": f"{len(mapped)} of {len(tags)} tags"},
        {"check": "Instruments with a PLC channel",
         "score": round(len(with_channel) / len(INSTRUMENTS) * 100, 1),
         "detail": f"{len(with_channel)} of {len(INSTRUMENTS)} devices"},
        {"check": "Instruments in a control loop",
         "score": round(len(with_loop) / len(INSTRUMENTS) * 100, 1),
         "detail": f"{len(with_loop)} of {len(INSTRUMENTS)} devices"},
        {"check": "Library types with a verified model",
         "score": round(sum(1 for x in LIBRARY if x["model_verified"]) / len(LIBRARY) * 100, 1),
         "detail": f"{sum(1 for x in LIBRARY if x['model_verified'])} of {len(LIBRARY)} types"},
        {"check": "Acceptance checks passing",
         "score": round(suite["passed"] / suite["total"] * 100, 1),
         "detail": f"{suite['passed']} of {suite['total']} checks"},
        {"check": "Equipment with a manufacturer product link",
         "score": round(sum(1 for e in equipment if e.manufacturer_product_id) / max(1, len(equipment)) * 100, 1),
         "detail": f"{sum(1 for e in equipment if e.manufacturer_product_id)} of {len(equipment)} records"},
    ]
    overall = round(sum(c["score"] for c in checks) / len(checks), 1)
    return {"overall_pct": overall, "checks": checks,
            "counts": {"tags": len(tags), "equipment": len(equipment),
                       "instruments": len(INSTRUMENTS), "library_types": len(LIBRARY)},
            "note": "Scores are computed from the database and the model, not entered by hand."}


# ---------------------------------------------------------------------------
# library
# ---------------------------------------------------------------------------
@router.get("/{project_id}/twin/library")
def library(project_id: int, db: Session = Depends(get_db)):
    assets = db.scalars(select(Equipment).where(Equipment.project_id == project_id)).all()
    by_type: dict[str, list[str]] = {}
    for a in assets:
        t = TAG_TO_TYPE.get(a.tag)
        if t:
            by_type.setdefault(t, []).append(a.tag)
    out = []
    for item in LIBRARY:
        d = dict(item)
        d["tags"] = sorted(by_type.get(item["id"], []))
        d["links"] = [{"label": l, "url": u} for l, u in item["links"]]
        d["image_note"] = "Technical illustration drawn for this project — not a manufacturer photograph."
        out.append(d)
    return {"types": out, "count": len(out),
            "rule": "Every card shows its identification beneath the image. "
                    "Unverified models are labelled illustrative."}
