"""Simulation and operator-workspace API for the v3.0 twin.

Live runs are held in a process-local registry keyed by run ID; each start,
pause, reset and investigation is mirrored into SQLite so a run can be reviewed
after the tab is closed. The registry is bounded — a long session cannot leak
memory by opening runs and walking away.
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import mongo
from ..db import get_db
from ..models import AuditLog, FaultInvestigation, RunHistory, SimRun, SimulationEvent
from ..simulation.engine import run_scenario as legacy_run_scenario
from ..twin import registry
from ..twin.process import SCENARIOS, Plant, investigate

router = APIRouter(prefix="/api/projects", tags=["simulation"])


def _remember(plant: Plant) -> None:
    registry.remember(plant)


def _get(run_id: str) -> Plant:
    plant = registry.get(run_id)
    if plant is None:
        raise HTTPException(404, f"run {run_id} is not live in this process; start a new run")
    registry.touch(run_id)
    return plant


class StartRequest(BaseModel):
    scenario: str = "normal"
    dt_seconds: float = Field(default=1.0, ge=0.2, le=5.0)
    actor: str = "web.operator"


class StepRequest(BaseModel):
    steps: int = Field(default=1, ge=1, le=3600)
    speed: float = Field(default=1.0, ge=0.25, le=10.0)


class SetpointRequest(BaseModel):
    loop: str
    value: float


class ModeRequest(BaseModel):
    loop: str
    mode: str = "auto"
    output: float | None = None


class AckRequest(BaseModel):
    code: str
    tag: str


class SimRunRequest(BaseModel):
    scenario: str = "normal"
    steps: int = Field(default=120, ge=1, le=5000)
    dt_seconds: float = Field(default=1.0, ge=0.1, le=5.0)


# ---------------------------------------------------------------------------
# catalogue
# ---------------------------------------------------------------------------
@router.get("/{project_id}/sim/scenarios")
def scenarios(project_id: int):
    return {
        "scenarios": [
            {"id": s["id"], "name": s["name"], "summary": s["summary"],
             "severity": s["severity"], "inject_at_s": s["inject_at_s"],
             "expect": s["expect"], "checks": s["checks"]}
            for s in SCENARIOS.values()
        ],
        "count": len(SCENARIOS),
        "simulated": True,
    }


# ---------------------------------------------------------------------------
# run lifecycle
# ---------------------------------------------------------------------------
@router.post("/{project_id}/sim/start")
def start(project_id: int, payload: StartRequest, db: Session = Depends(get_db)):
    if payload.scenario not in SCENARIOS:
        raise HTTPException(400, f"unknown scenario; choose from {sorted(SCENARIOS)}")
    plant = Plant(project_id=project_id, scenario=payload.scenario, dt=payload.dt_seconds)
    _remember(plant)
    db.add(SimRun(run_id=plant.run.run_id, project_id=project_id, scenario=payload.scenario,
                  status="running", dt_seconds=payload.dt_seconds, actor=payload.actor))
    db.add(AuditLog(actor=payload.actor, action="start_simulation",
                    target=plant.run.run_id, detail={"scenario": payload.scenario}))
    db.commit()
    return plant.snapshot()


@router.get("/{project_id}/sim/{run_id}/state")
def state(project_id: int, run_id: str):
    return _get(run_id).snapshot()


@router.post("/{project_id}/sim/{run_id}/step")
def step(project_id: int, run_id: str, payload: StepRequest):
    plant = _get(run_id)
    registry.touch(run_id)
    return registry.step_plant(plant, n=payload.steps, speed=payload.speed)


@router.post("/{project_id}/sim/{run_id}/pause")
def pause(project_id: int, run_id: str, db: Session = Depends(get_db)):
    plant = _get(run_id)
    plant.pause()
    _persist(db, plant)
    _record(db, plant, label=f"auto — paused at {plant.run.t:.0f} s", kind="recorded")
    return plant.snapshot()


@router.post("/{project_id}/sim/{run_id}/resume")
def resume(project_id: int, run_id: str, db: Session = Depends(get_db)):
    plant = _get(run_id)
    plant.resume()
    _persist(db, plant, status="running")
    return plant.snapshot()


@router.post("/{project_id}/sim/{run_id}/reset")
def reset(project_id: int, run_id: str, db: Session = Depends(get_db)):
    plant = _get(run_id)
    old = plant.run.run_id
    plant.reset()
    registry.forget(old)
    _remember(plant)
    db.add(SimRun(run_id=plant.run.run_id, project_id=project_id, scenario=plant.run.scenario,
                  status="running", dt_seconds=plant.dt, actor="web.operator"))
    db.add(AuditLog(actor="web.operator", action="reset_simulation", target=old,
                    detail={"new_run": plant.run.run_id}))
    db.commit()
    return plant.snapshot()


@router.post("/{project_id}/sim/{run_id}/setpoint")
def setpoint(project_id: int, run_id: str, payload: SetpointRequest):
    plant = _get(run_id)
    try:
        return plant.set_setpoint(payload.loop, payload.value)
    except KeyError:
        raise HTTPException(400, f"unknown loop {payload.loop}")


@router.post("/{project_id}/sim/{run_id}/mode")
def mode(project_id: int, run_id: str, payload: ModeRequest):
    plant = _get(run_id)
    if payload.loop not in plant.loops:
        raise HTTPException(400, f"unknown loop {payload.loop}")
    if payload.mode not in ("auto", "manual"):
        raise HTTPException(400, "mode must be auto or manual")
    return plant.set_mode(payload.loop, payload.mode, payload.output)


@router.post("/{project_id}/sim/{run_id}/alarms/ack")
def ack(project_id: int, run_id: str, payload: AckRequest):
    plant = _get(run_id)
    for alarm in plant.run.alarms:
        if alarm.code == payload.code and alarm.tag == payload.tag:
            alarm.acked = True
            plant.run.event("ack", f"{alarm.code} acknowledged")
            break
    else:
        raise HTTPException(404, "alarm not found in this run")
    return plant.snapshot()


@router.post("/{project_id}/sim/{run_id}/investigate")
def investigate_run(project_id: int, run_id: str, db: Session = Depends(get_db)):
    plant = _get(run_id)
    result = investigate(plant)
    _record(db, plant, label=f"auto — before investigation at {plant.run.t:.0f} s",
            kind="recorded")
    db.add(FaultInvestigation(
        project_id=project_id, run_id=run_id, scenario=plant.run.scenario,
        first_out=result["first_out"], symptoms=result["symptoms"],
        candidates=result["candidates"], checklist=result["checklist"],
        timeline=result["timeline"][-40:], reasoning_mode="deterministic",
        llm_enabled=False,
    ))
    db.add(AuditLog(actor="web.operator", action="investigate_fault", target=run_id,
                    detail={"scenario": plant.run.scenario}))
    db.commit()
    return result


# ---------------------------------------------------------------------------
# persistence views
# ---------------------------------------------------------------------------
@router.get("/{project_id}/sim/runs")
def runs(project_id: int, db: Session = Depends(get_db)):
    rows = db.scalars(select(SimRun).where(SimRun.project_id == project_id)
                      .order_by(SimRun.id.desc()).limit(25)).all()
    return {
        "runs": [{"run_id": r.run_id, "scenario": r.scenario, "status": r.status,
                  "steps": r.steps, "sim_time_s": r.sim_time_s,
                  "alarm_count": r.alarm_count, "actor": r.actor,
                  "started_at": r.started_at.isoformat() if r.started_at else None,
                  "ended_at": r.ended_at.isoformat() if r.ended_at else None}
                 for r in rows],
        "live": sorted(registry.live_ids()),
    }


class RecordRequest(BaseModel):
    label: str = ""
    actor: str = "web.operator"


@router.post("/{project_id}/sim/{run_id}/record")
def record(project_id: int, run_id: str, payload: RecordRequest | None = None,
           db: Session = Depends(get_db)):
    """Persist the run history so it can be replayed after the tab closes."""
    plant = _get(run_id)
    label = (payload.label if payload else "") or f"manual — {plant.run.t:.0f} s"
    row = _record(db, plant, label=label, kind="recorded")
    if row is None:
        raise HTTPException(409, "this run has no history yet; step it before recording")
    if mongo.configured():
        mongo.record_simulation_run(project_id, {
            "run_id": row.run_id, "scenario": row.scenario, "label": row.label,
            "kind": row.kind, "points": row.points or [], "length": row.length,
            "sample_s": row.sample_s, "duration_s": row.duration_s,
            "alarm_count": row.alarm_count, "alarms": row.alarms or [],
            "sim_time_s": round(plant.run.t, 1), "simulated": True,
        })
    return {"id": row.id, "run_id": row.run_id, "scenario": row.scenario,
            "points": row.length, "duration_s": row.duration_s, "label": row.label,
            "alarms": row.alarm_count,
            "note": "Recorded trace — replayed from stored points, not re-simulated."}


def _downsample(points: list[dict], limit: int = 900) -> list[dict]:
    if len(points) <= limit:
        return points
    step = len(points) / limit
    return [points[int(i * step)] for i in range(limit)]


def _record(db: Session, plant: Plant, label: str = "", kind: str = "recorded"):
    """Store the current run history. Returns the row, or None when empty."""
    history = plant.run.history
    if not history:
        return None
    alarms = [a.as_dict() for a in plant.run.alarms]
    # Sampling interval comes from the data. The engine snapshots every fifth
    # step, so assuming dt here would label a 5 s trace as 1 s.
    if len(history) > 1:
        span = history[-1]["t"] - history[0]["t"]
        sample_s = round(span / (len(history) - 1), 2)
    else:
        sample_s = round(plant.dt, 2)
    row = RunHistory(
        project_id=plant.run.project_id, run_id=plant.run.run_id,
        scenario=plant.run.scenario, label=label, kind=kind,
        points=_downsample(history), length=len(history),
        sample_s=sample_s,
        duration_s=round(history[-1]["t"] - history[0]["t"], 1),
        alarm_count=len(alarms), alarms=alarms,
        actor="web.operator", simulated=True,
    )
    db.add(row)
    db.add(AuditLog(actor="web.operator", action="record_trace", target=plant.run.run_id,
                    detail={"label": label, "points": len(history)}))
    db.commit()
    return row


def _persist(db: Session, plant: Plant, status: str | None = None) -> None:
    row = db.scalar(select(SimRun).where(SimRun.run_id == plant.run.run_id))
    if row is None:
        return
    row.steps = plant.run.steps
    row.sim_time_s = round(plant.run.t, 1)
    row.alarm_count = len(plant.run.alarms)
    row.final_state = _summary(plant)
    if status:
        row.status = status
    if status in ("paused", "stopped"):
        row.ended_at = datetime.now(timezone.utc)
    db.commit()


def _summary(plant: Plant) -> dict:
    s = plant.s
    return {
        "flow_m3h": round(s.q_process, 2),
        "level_pct": round(s.tk101_m / 8.0 * 100.0, 2),
        "temperature_c": round(s.t_outlet, 2),
        "pressure_bar": round(s.p_discharge, 2),
        "filter_dp": round(s.filter_dp, 3),
        "fcv_pct": round(s.fcv_pos, 1),
        "loop_modes": {k: ("auto" if v.auto else "manual") for k, v in plant.loops.items()},
    }


# ---------------------------------------------------------------------------
# legacy endpoint kept for the v2.0 operator page and smoke test
# ---------------------------------------------------------------------------
LEGACY_VALID = {"normal", "valve_stuck", "transmitter_drift", "pump_trip", "filter_clogging"}


@router.post("/{project_id}/simulate")
def simulate(project_id: int, payload: SimRunRequest, db: Session = Depends(get_db)):
    """Legacy batch simulation kept for API compatibility.

    New integrations should use `/sim/start` + `/sim/{run_id}/step`, which keep
    a live run, a run ID and an alarm list.
    """
    if payload.scenario not in LEGACY_VALID:
        raise HTTPException(400, f"invalid scenario; allowed {sorted(LEGACY_VALID)}")
    result = legacy_run_scenario(payload.scenario, payload.steps, payload.dt_seconds)
    db.add(SimulationEvent(project_id=project_id, scenario=payload.scenario,
                           payload={"final": result["final"], "alarms": result["alarms"]}))
    db.add(AuditLog(actor="web.operator", action="run_simulation", target=payload.scenario,
                    detail={"steps": payload.steps}))
    db.commit()
    return result


@router.get("/{project_id}/simulations")
def list_simulations(project_id: int, db: Session = Depends(get_db)):
    events = db.scalars(select(SimulationEvent).where(SimulationEvent.project_id == project_id)
                        .order_by(SimulationEvent.id.desc()).limit(25)).all()
    return [
        {"id": e.id, "scenario": e.scenario, "created_at": e.created_at.isoformat(),
         "final": (e.payload or {}).get("final", {}), "alarms": (e.payload or {}).get("alarms", [])}
        for e in events
    ]
