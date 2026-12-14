from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..models import AuditLog, Project
from ..reporting.pdf import build_pdf
from ..reporting.pptx import build_pptx
from ..reporting.xlsx import build_xlsx

router = APIRouter(prefix="/api", tags=["reports"])

KINDS = {"pdf": ("pdf", build_pdf, "application/pdf"),
         "xlsx": ("xlsx", build_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
         "pptx": ("pptx", build_pptx, "application/vnd.openxmlformats-officedocument.presentationml.presentation")}


@router.post("/projects/{project_id}/reports/{kind}")
def generate_report(project_id: int, kind: str, db: Session = Depends(get_db)):
    if kind not in KINDS:
        raise HTTPException(400, f"invalid kind; allowed {sorted(KINDS)}")
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "project not found")
    ext, builder, media = KINDS[kind]
    settings = get_settings()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    filename = f"{project.code}_engineering_package_{stamp}.{ext}"
    out = Path(settings.report_dir) / filename
    builder(db, project_id, out)
    db.add(AuditLog(actor="web.user", action="generate_report", target=str(out.name),
                    detail={"kind": kind, "bytes": out.stat().st_size}))
    db.commit()
    return {"kind": kind, "filename": filename, "bytes": out.stat().st_size,
            "url": f"/api/reports/{filename}"}


@router.get("/reports/{filename}")
def download_report(filename: str):
    settings = get_settings()
    path = (Path(settings.report_dir) / filename).resolve()
    if not path.exists() or path.parent != Path(settings.report_dir).resolve():
        raise HTTPException(404, "report not found")
    media = "application/octet-stream"
    if filename.endswith(".pdf"):
        media = "application/pdf"
    elif filename.endswith(".xlsx"):
        media = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    elif filename.endswith(".pptx"):
        media = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    return FileResponse(path, media_type=media, filename=filename)
