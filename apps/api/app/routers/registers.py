from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..catalog import equipment_catalog
from ..db import get_db
from ..models import Equipment, Project, Tag
from ..schemas import EquipmentOut, ProductOut, TagOut

router = APIRouter(prefix="/api", tags=["registers"])


@router.get("/projects/{project_id}/tags", response_model=list[TagOut])
def list_tags(project_id: int, q: str = Query(""), db: Session = Depends(get_db)):
    stmt = select(Tag).where(Tag.project_id == project_id)
    if q:
        like = f"%{q.upper()}%"
        stmt = stmt.where((Tag.tag.like(like)) | (Tag.description.like(f"%{q}%")))
    return db.scalars(stmt.order_by(Tag.tag)).all()


@router.get("/projects/{project_id}/equipment", response_model=list[EquipmentOut])
def list_equipment(project_id: int, q: str = Query(""), db: Session = Depends(get_db)):
    stmt = select(Equipment).where(Equipment.project_id == project_id)
    if q:
        like = f"%{q}%"
        stmt = stmt.where((Equipment.tag.like(like)) | (Equipment.name.like(like)))
    return db.scalars(stmt.order_by(Equipment.tag)).all()


@router.get("/equipment/{equipment_id}", response_model=EquipmentOut)
def get_equipment(equipment_id: int, db: Session = Depends(get_db)):
    e = db.get(Equipment, equipment_id)
    if not e:
        raise HTTPException(404, "equipment not found")
    return e


@router.get("/catalog", response_model=list[ProductOut])
def list_catalog(q: str = Query(""), category: str = Query(""), brand: str = Query("")):
    return equipment_catalog.search(q, category, brand)


@router.get("/catalog/{product_id}", response_model=ProductOut)
def get_product(product_id: str):
    p = equipment_catalog.PRODUCT_BY_ID.get(product_id)
    if not p:
        raise HTTPException(404, "product not found")
    return p
