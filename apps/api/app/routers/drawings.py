from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..document_engine.extractor import DocumentError, process_document, validate_upload
from ..models import AuditLog, Drawing, DrawingPage, Extraction, Project
from ..schemas import DrawingOut, ExtractionOut

router = APIRouter(prefix="/api", tags=["drawings"])


@router.get("/projects/{project_id}/drawings", response_model=list[DrawingOut])
def list_drawings(project_id: int, db: Session = Depends(get_db)):
    return db.scalars(select(Drawing).where(Drawing.project_id == project_id).order_by(Drawing.id)).all()


@router.get("/drawings/{drawing_id}", response_model=DrawingOut)
def get_drawing(drawing_id: int, db: Session = Depends(get_db)):
    d = db.get(Drawing, drawing_id)
    if not d:
        raise HTTPException(404, "drawing not found")
    return d


@router.get("/drawings/{drawing_id}/extractions", response_model=list[ExtractionOut])
def list_extractions(drawing_id: int, db: Session = Depends(get_db)):
    return db.scalars(select(Extraction).where(Extraction.drawing_id == drawing_id).order_by(
        Extraction.page_number, Extraction.y0, Extraction.x0)).all()


@router.get("/drawings/{drawing_id}/file")
def drawing_file(drawing_id: int, db: Session = Depends(get_db)):
    d = db.get(Drawing, drawing_id)
    if not d or not Path(d.file_path).exists():
        raise HTTPException(404, "file not found")
    return FileResponse(d.file_path, media_type="application/pdf", filename=Path(d.file_path).name)


@router.get("/drawings/{drawing_id}/pages")
def drawing_pages(drawing_id: int, db: Session = Depends(get_db)):
    d = db.get(Drawing, drawing_id)
    if not d:
        raise HTTPException(404, "drawing not found")
    return [{"page_number": p.page_number, "width": p.width, "height": p.height} for p in d.pages]


@router.get("/drawings/{drawing_id}/pages/{page_number}/render")
def render_page(drawing_id: int, page_number: int, db: Session = Depends(get_db)):
    d = db.get(Drawing, drawing_id)
    if not d or not Path(d.file_path).exists():
        raise HTTPException(404, "drawing not found")
    import pymupdf
    from fastapi.responses import Response
    doc = pymupdf.open(d.file_path)
    if page_number < 1 or page_number > doc.page_count:
        doc.close()
        raise HTTPException(404, "page out of range")
    page = doc.load_page(page_number - 1)
    pix = page.get_pixmap(matrix=pymupdf.Matrix(2, 2), alpha=False)
    png = pix.tobytes("png")
    doc.close()
    return Response(content=png, media_type="image/png")


@router.post("/projects/{project_id}/drawings", response_model=DrawingOut)
async def upload_drawing(project_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "project not found")
    settings = get_settings()
    data = await file.read()
    try:
        validate_upload(file.filename or "upload.pdf", len(data))
    except DocumentError as exc:
        raise HTTPException(400, str(exc))

    safe_name = f"{project_id}_{int(datetime.now(timezone.utc).timestamp())}_{Path(file.filename or 'upload.pdf').name}"
    dest = Path(settings.upload_dir) / safe_name
    dest.write_bytes(data)
    try:
        result = process_document(dest)
    except Exception as exc:  # noqa: BLE001
        dest.unlink(missing_ok=True)
        raise HTTPException(422, f"document processing failed: {exc}")

    d = Drawing(project_id=project_id, drawing_no=result.drawing_no, title=Path(file.filename or "").stem,
                revision=result.revision, document_type="P&ID", status=result.status,
                page_count=result.page_count, file_path=str(dest), is_synthetic=False,
                uploaded_by="web.user")
    db.add(d)
    db.flush()
    for pg in result.pages:
        db.add(DrawingPage(drawing_id=d.id, page_number=pg["page_number"], width=pg["width"],
                           height=pg["height"], text_layer=pg["text_layer"]))
    for ex in result.extractions:
        db.add(Extraction(drawing_id=d.id, page_number=ex.page_number, raw_text=ex.raw_text,
                          tag=ex.tag, category=ex.category, description=ex.description,
                          x0=ex.x0, y0=ex.y0, x1=ex.x1, y1=ex.y1, ocr_confidence=ex.ocr_confidence,
                          ai_confidence=ex.ai_confidence, needs_review=ex.needs_review,
                          source_method=ex.source_method, original_text=ex.raw_text))
    db.commit()
    db.refresh(d)
    return d


@router.patch("/extractions/{extraction_id}", response_model=ExtractionOut)
def correct_extraction(extraction_id: int, payload: dict, db: Session = Depends(get_db)):
    e = db.get(Extraction, extraction_id)
    if not e:
        raise HTTPException(404, "extraction not found")
    if "tag" in payload and payload["tag"]:
        e.tag = str(payload["tag"]).upper()
    if "description" in payload:
        e.description = str(payload["description"])
    e.corrected = True
    e.corrected_by = str(payload.get("actor", "web.user"))
    e.corrected_at = datetime.now(timezone.utc)
    e.needs_review = False
    if not e.original_text:
        e.original_text = e.raw_text
    db.add(AuditLog(actor=e.corrected_by, action="correct_extraction", target=e.tag,
                    detail={"extraction_id": e.id, "description": e.description,
                            "original_text": e.original_text or ""}))
    db.commit()
    db.refresh(e)
    return e
