from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..catalog.equipment_catalog import PRODUCT_BY_ID
from ..db import get_db
from ..models import AuditLog, Drawing, Equipment, Extraction, Finding, Project, Tag
from ..schemas import ThreadEdge, ThreadGraph, ThreadNode

router = APIRouter(prefix="/api/thread", tags=["digital-thread"])


@router.get("/{project_id}/coverage")
def coverage(project_id: int, db: Session = Depends(get_db)):
    tags = db.scalars(select(Tag).where(Tag.project_id == project_id)).all()
    mapped = [t for t in tags if t.equipment_id]
    by_class: dict[str, dict] = {}
    for t in tags:
        b = by_class.setdefault(t.tag_class, {"total": 0, "mapped": 0})
        b["total"] += 1
        if t.equipment_id:
            b["mapped"] += 1
    return {
        "total_tags": len(tags), "mapped": len(mapped),
        "coverage_pct": round(100 * len(mapped) / len(tags), 1) if tags else 0.0,
        "by_class": by_class,
    }


@router.get("/{project_id}/{tag}", response_model=ThreadGraph)
def thread_graph(project_id: int, tag: str, db: Session = Depends(get_db)):
    t = db.scalar(select(Tag).where(Tag.project_id == project_id, Tag.tag == tag.upper()))
    if not t:
        raise HTTPException(404, "tag not found")
    nodes: list[ThreadNode] = []
    edges: list[ThreadEdge] = []

    def node(kind: str, ident: str, label: str, meta: dict | None = None) -> str:
        nid = f"{kind}:{ident}"
        nodes.append(ThreadNode(kind=kind, id=nid, label=label, meta=meta or {}))
        return nid

    root = node("tag", t.tag, t.tag, {
        "category": t.category, "description": t.description,
        "verified": t.verified, "plc_io_ref": t.plc_io_ref,
    })

    if t.drawing_id:
        d = db.get(Drawing, t.drawing_id)
        if d:
            dn = node("drawing", str(d.id), f"{d.drawing_no} Rev {d.revision}",
                      {"drawing_no": d.drawing_no, "revision": d.revision, "page": t.page_number})
            edges.append(ThreadEdge(source=root, target=dn, relation="appears_on"))
            # extraction evidence
            ex = db.scalar(select(Extraction).where(
                Extraction.drawing_id == d.id, Extraction.tag == t.tag).order_by(Extraction.page_number))
            if ex:
                en = node("extraction", str(ex.id), f"Page {ex.page_number} bbox",
                          {"page": ex.page_number, "bbox": [ex.x0, ex.y0, ex.x1, ex.y1],
                           "confidence": ex.ocr_confidence, "needs_review": ex.needs_review})
                edges.append(ThreadEdge(source=dn, target=en, relation="extracted_as"))

    if t.equipment_id:
        e = db.get(Equipment, t.equipment_id)
        if e:
            en = node("equipment", str(e.id), f"{e.tag} {e.name}",
                      {"category": e.category, "zone": e.zone, "object_id": e.model_object_id})
            edges.append(ThreadEdge(source=root, target=en, relation="mapped_to_3d"))
            # zone node
            zn = node("zone", e.zone, e.zone)
            edges.append(ThreadEdge(source=en, target=zn, relation="located_in"))

    if t.manufacturer_product_id:
        p = PRODUCT_BY_ID.get(t.manufacturer_product_id)
        if p:
            pn = node("product", p["id"], f"{p['brand']} {p['model']}",
                      {"category": p["category"], "url": p["product_url"],
                       "verification": p["verification"]})
            edges.append(ThreadEdge(source=root, target=pn, relation="references_product"))
            if p.get("datasheet_url"):
                dn2 = node("datasheet", p["id"], "Datasheet", {"url": p["datasheet_url"]})
                edges.append(ThreadEdge(source=pn, target=dn2, relation="documented_by"))

    findings = db.scalars(select(Finding).where(Finding.project_id == project_id, Finding.tag == t.tag)).all()
    for f in findings:
        fn = node("finding", f.code, f"{f.issue_category} ({f.severity})",
                  {"status": f.status, "confidence": f.confidence})
        edges.append(ThreadEdge(source=root, target=fn, relation="has_finding"))

    if not t.equipment_id:
        un = node("unmapped", t.tag, "Unmapped — no 3D object", {"action": "map_in_explorer"})
        edges.append(ThreadEdge(source=root, target=un, relation="missing_mapping"))

    return ThreadGraph(tag=t.tag, nodes=nodes, edges=edges,
                       coverage=_coverage_for(db, project_id))


def _coverage_for(db: Session, project_id: int) -> dict:
    tags = db.scalars(select(Tag).where(Tag.project_id == project_id)).all()
    mapped = sum(1 for t in tags if t.equipment_id)
    return {"total": len(tags), "mapped": mapped,
            "pct": round(100 * mapped / len(tags), 1) if tags else 0.0}


@router.post("/map")
def map_tag(payload: dict, db: Session = Depends(get_db)):
    project_id = int(payload["project_id"])
    tag = str(payload["tag"]).upper()
    equipment_id = int(payload["equipment_id"])
    t = db.scalar(select(Tag).where(Tag.project_id == project_id, Tag.tag == tag))
    if not t:
        raise HTTPException(404, "tag not found")
    e = db.get(Equipment, equipment_id)
    if not e or e.project_id != project_id:
        raise HTTPException(404, "equipment not found in project")
    t.equipment_id = e.id
    db.add(AuditLog(actor=str(payload.get("actor", "web.user")), action="map_tag_3d",
                    target=tag, detail={"equipment_id": e.id, "object_id": e.model_object_id}))
    db.commit()
    return {"ok": True, "tag": t.tag, "equipment_id": e.id,
            "coverage": _coverage_for(db, project_id)}
