from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from .. import mongo
from ..config import get_settings
from ..db import get_db
from ..models import AgentRun, Drawing, Equipment, Finding, Project, Tag
from ..observability import snapshot
from ..schemas import HealthOut

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthOut)
def health(db: Session = Depends(get_db)):
    settings = get_settings()
    db_status = "ok"
    try:
        db.execute(select(func.count()).select_from(Project))
    except Exception:
        db_status = "error"
    return HealthOut(status="ok" if db_status == "ok" else "degraded",
                     database=db_status, llm_enabled=settings.llm_enabled, version="3.0.0",
                     mongodb=mongo.status()["state"])


@router.get("/ops/metrics")
def ops_metrics(db: Session = Depends(get_db)):
    settings = get_settings()
    projects = db.scalar(select(func.count()).select_from(Project)) or 0
    drawings = db.scalar(select(func.count()).select_from(Drawing)) or 0
    tags = db.scalar(select(func.count()).select_from(Tag)) or 0
    mapped = db.scalar(select(func.count()).select_from(Tag).where(Tag.equipment_id.is_not(None))) or 0
    equipment = db.scalar(select(func.count()).select_from(Equipment)) or 0
    findings = db.scalar(select(func.count()).select_from(Finding)) or 0
    open_findings = db.scalar(select(func.count()).select_from(Finding).where(Finding.status.in_(["new", "under_review"]))) or 0
    runs = db.scalar(select(func.count()).select_from(AgentRun)) or 0
    failed_runs = db.scalar(select(func.count()).select_from(AgentRun).where(AgentRun.status == "failed")) or 0
    return {
        "application": snapshot(),
        "data": {
            "projects": projects, "drawings": drawings, "tags": tags,
            "mapped_tags": mapped,
            "mapping_coverage_pct": round(100 * mapped / tags, 1) if tags else 0.0,
            "equipment": equipment, "findings": findings, "open_findings": open_findings,
            "agent_runs": runs, "failed_agent_runs": failed_runs,
        },
        "llm_enabled": settings.llm_enabled,
        "note": "Measured in-process counters since API start. Not uptime or cost savings.",
    }
