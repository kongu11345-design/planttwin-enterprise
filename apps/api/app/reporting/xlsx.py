"""Excel engineering package generation."""
from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Drawing, Equipment, Finding, Project, RevisionChange, Tag

HEADER_FILL = PatternFill("solid", fgColor="0B2545")
HEADER_FONT = Font(color="FFFFFF", bold=True)


def _sheet(wb: Workbook, title: str, headers: list[str], rows: list[list]):
    ws = wb.create_sheet(title)
    ws.append(headers)
    for c in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=c)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(horizontal="center")
    for r in rows:
        ws.append(r)
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{ws.max_row}"
    for c in range(1, len(headers) + 1):
        ws.column_dimensions[get_column_letter(c)].width = 22
    return ws


def build_xlsx(db: Session, project_id: int, out_path: Path) -> Path:
    project = db.get(Project, project_id)
    if project is None:
        raise ValueError("project not found")
    tags = db.scalars(select(Tag).where(Tag.project_id == project_id).order_by(Tag.tag)).all()
    equipment = db.scalars(select(Equipment).where(Equipment.project_id == project_id).order_by(Equipment.tag)).all()
    findings = db.scalars(select(Finding).where(Finding.project_id == project_id)).all()
    drawings = db.scalars(select(Drawing).where(Drawing.project_id == project_id)).all()
    changes = db.scalars(select(RevisionChange).where(RevisionChange.project_id == project_id)).all()

    wb = Workbook()
    wb.remove(wb.active)

    _sheet(wb, "Instrument Index",
           ["Tag", "Class", "Category", "Description", "Loop", "Service", "Verified", "Product", "PLC I/O"],
           [[t.tag, t.tag_class, t.category, t.description, t.loop_number, t.service,
             t.verified, t.manufacturer_product_id or "", t.plc_io_ref] for t in tags])

    _sheet(wb, "Equipment Register",
           ["Tag", "Name", "Category", "Zone", "3D Object ID", "Material", "Dimensions Note", "Product"],
           [[e.tag, e.name, e.category, e.zone, e.model_object_id, e.material,
             e.dimensions_note, e.manufacturer_product_id or ""] for e in equipment])

    _sheet(wb, "Valve Register",
           ["Tag", "Description", "Category", "Drawing", "Page"],
           [[t.tag, t.description, t.category, t.drawing_id or "", t.page_number or ""]
            for t in tags if "Valve" in t.category])

    _sheet(wb, "Pipeline Register", ["Line", "Note"], [["(see drawing line list)", "Annotation from P&ID text layer"]])

    _sheet(wb, "Drawing Register",
           ["Drawing No", "Title", "Revision", "Type", "Status", "Pages", "Synthetic"],
           [[d.drawing_no, d.title, d.revision, d.document_type, d.status, d.page_count, d.is_synthetic] for d in drawings])

    _sheet(wb, "3D Mapping Register",
           ["Tag", "Equipment", "3D Object ID", "Mapped"],
           [[t.tag, next((e.name for e in equipment if e.id == t.equipment_id), ""),
             next((e.model_object_id for e in equipment if e.id == t.equipment_id), ""),
             "yes" if t.equipment_id else "no"] for t in tags])

    _sheet(wb, "Audit Findings",
           ["Code", "Tag", "Category", "Severity", "Confidence", "Status", "Agent", "Explanation"],
           [[f.code, f.tag, f.issue_category, f.severity, f.confidence, f.status, f.agent, f.explanation]
            for f in findings])

    _sheet(wb, "Revision Changes",
           ["From", "To", "Type", "Tag", "Field", "Old", "New"],
           [[c.from_revision, c.to_revision, c.change_type, c.tag, c.field, c.old_value, c.new_value]
            for c in changes])

    _sheet(wb, "Manufacturer References",
           ["Tag", "Product ID", "Product"],
           [[e.tag, e.manufacturer_product_id or "", e.name] for e in equipment])

    wb.save(out_path)
    return out_path
