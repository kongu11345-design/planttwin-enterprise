from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..agents.agents import run_workflow
from ..db import get_db
from ..models import AgentRun
from ..schemas import AgentRunOut

router = APIRouter(prefix="/api", tags=["agents"])


@router.post("/projects/{project_id}/agents/run", response_model=AgentRunOut)
def run_agents(project_id: int, drawing_id: int | None = None, db: Session = Depends(get_db)):
    run = run_workflow(db, project_id, drawing_id)
    db.commit()
    db.refresh(run)
    return run


@router.get("/projects/{project_id}/agents/runs", response_model=list[AgentRunOut])
def list_runs(project_id: int, db: Session = Depends(get_db)):
    return db.scalars(select(AgentRun).where(AgentRun.project_id == project_id).order_by(AgentRun.id.desc())).all()


@router.get("/agents/runs/{run_id}", response_model=AgentRunOut)
def get_run(run_id: int, db: Session = Depends(get_db)):
    r = db.get(AgentRun, run_id)
    if not r:
        raise HTTPException(404, "run not found")
    return r
