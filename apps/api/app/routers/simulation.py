from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import AuditLog, SimulationEvent
from ..schemas import SimRunRequest
from ..simulation.engine import run_scenario

router = APIRouter(prefix="/api/projects", tags=["simulation"])

VALID = {"normal", "valve_stuck", "transmitter_drift", "pump_trip", "filter_clogging"}


@router.post("/{project_id}/simulate")
def simulate(project_id: int, payload: SimRunRequest, db: Session = Depends(get_db)):
    if payload.scenario not in VALID:
        raise HTTPException(400, f"invalid scenario; allowed {sorted(VALID)}")
    result = run_scenario(payload.scenario, payload.steps, payload.dt_seconds)
    db.add(SimulationEvent(project_id=project_id, scenario=payload.scenario,
                           payload={"final": result["final"], "alarms": result["alarms"]}))
    db.add(AuditLog(actor="web.user", action="run_simulation", target=payload.scenario,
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
