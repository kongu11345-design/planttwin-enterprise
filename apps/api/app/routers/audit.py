from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import AuditLog, Finding
from ..schemas import AuditLogOut, FindingOut, FindingUpdate

router = APIRouter(prefix="/api", tags=["audit"])

VALID_STATUS = {"new", "under_review", "accepted", "rejected", "resolved"}


@router.get("/projects/{project_id}/findings", response_model=list[FindingOut])
def list_findings(project_id: int, status: str = Query(""), severity: str = Query(""),
                  db: Session = Depends(get_db)):
    stmt = select(Finding).where(Finding.project_id == project_id)
    if status:
        stmt = stmt.where(Finding.status == status)
    if severity:
        stmt = stmt.where(Finding.severity == severity)
    return db.scalars(stmt.order_by(Finding.severity, Finding.code)).all()


@router.patch("/findings/{finding_id}", response_model=FindingOut)
def update_finding(finding_id: int, payload: FindingUpdate, db: Session = Depends(get_db)):
    f = db.get(Finding, finding_id)
    if not f:
        raise HTTPException(404, "finding not found")
    if payload.status is not None:
        if payload.status not in VALID_STATUS:
            raise HTTPException(400, f"invalid status; allowed {sorted(VALID_STATUS)}")
        f.status = payload.status
    if payload.assigned_reviewer is not None:
        f.assigned_reviewer = payload.assigned_reviewer
    if payload.resolution is not None:
        f.resolution = payload.resolution
    db.add(AuditLog(actor=(payload.actor or "web.user"), action="update_finding", target=f.code,
                    detail={"status": f.status, "reviewer": f.assigned_reviewer}))
    db.commit()
    db.refresh(f)
    return f


@router.get("/projects/{project_id}/audit", response_model=list[AuditLogOut])
def list_audit(project_id: int, limit: int = Query(200, ge=1, le=1000),
               db: Session = Depends(get_db)):
    rows = db.scalars(
        select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)
    ).all()
    return rows
