from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import AgentRun, Drawing, Equipment, Finding, Project, RevisionChange, SimulationEvent, Tag
from ..schemas import ProjectOut

router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.get("", response_model=list[ProjectOut])
def list_projects(db: Session = Depends(get_db)):
    return db.scalars(select(Project).order_by(Project.id)).all()


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(project_id: int, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "project not found")
    return p


@router.get("/{project_id}/dashboard")
def dashboard(project_id: int, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "project not found")

    def count(model, *where):
        return db.scalar(select(func.count()).select_from(model).where(*where)) or 0

    tags = count(Tag, Tag.project_id == project_id)
    mapped = count(Tag, Tag.project_id == project_id, Tag.equipment_id.is_not(None))
    verified = count(Tag, Tag.project_id == project_id, Tag.verified.is_(True))
    return {
        "project": ProjectOut.model_validate(p).model_dump(),
        "metrics": {
            "projects": 1,
            "drawings": count(Drawing, Drawing.project_id == project_id),
            "pages": sum(d.page_count for d in db.scalars(select(Drawing).where(Drawing.project_id == project_id)).all()),
            "extracted_tags": count(Tag, Tag.project_id == project_id),
            "verified_tags": verified,
            "uncertain_tags": count(Tag, Tag.project_id == project_id, Tag.verified.is_(False)),
            "equipment_records": count(Equipment, Equipment.project_id == project_id),
            "mapping_coverage_pct": round(100 * mapped / tags, 1) if tags else 0.0,
            "mapped_tags": mapped,
            "audit_findings": count(Finding, Finding.project_id == project_id),
            "unresolved_findings": count(Finding, Finding.project_id == project_id, Finding.status.in_(["new", "under_review"])),
            "revision_changes": count(RevisionChange, RevisionChange.project_id == project_id),
            "simulation_events": count(SimulationEvent, SimulationEvent.project_id == project_id),
            "agent_runs": count(AgentRun, AgentRun.project_id == project_id),
            "successful_agent_runs": count(AgentRun, AgentRun.project_id == project_id, AgentRun.status == "completed"),
        },
        "data_source": "measured from seeded project records",
    }
