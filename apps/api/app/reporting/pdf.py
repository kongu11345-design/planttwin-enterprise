"""PDF engineering package generation."""
from __future__ import annotations

from datetime import datetime
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Equipment, Finding, Project, Tag


def _styles():
    ss = getSampleStyleSheet()
    ss.add(ParagraphStyle(name="H1x", parent=ss["Heading1"], fontSize=18, textColor=colors.HexColor("#0b2545")))
    ss.add(ParagraphStyle(name="H2x", parent=ss["Heading2"], fontSize=12, textColor=colors.HexColor("#13315c")))
    ss.add(ParagraphStyle(name="Bodyx", parent=ss["BodyText"], fontSize=8.5, leading=11))
    return ss


def build_pdf(db: Session, project_id: int, out_path: Path) -> Path:
    project = db.get(Project, project_id)
    if project is None:
        raise ValueError("project not found")
    tags = db.scalars(select(Tag).where(Tag.project_id == project_id).order_by(Tag.tag)).all()
    equipment = db.scalars(select(Equipment).where(Equipment.project_id == project_id).order_by(Equipment.tag)).all()
    findings = db.scalars(select(Finding).where(Finding.project_id == project_id).order_by(Finding.severity)).all()

    ss = _styles()
    doc = SimpleDocTemplate(str(out_path), pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm,
                            topMargin=18 * mm, bottomMargin=18 * mm,
                            title=f"{project.code} Engineering Package")
    story = []
    story.append(Paragraph("PlantTwin Enterprise", ss["H1x"]))
    story.append(Paragraph(f"{project.code} — {project.name}", ss["H2x"]))
    story.append(Paragraph(f"Generated {datetime.utcnow().isoformat()}Z · Decision-support document · Not a safety certification", ss["Bodyx"]))
    story.append(Spacer(1, 8))

    story.append(Paragraph("1. Project", ss["H2x"]))
    story.append(Paragraph(f"{project.description}", ss["Bodyx"]))
    story.append(Spacer(1, 6))

    story.append(Paragraph("2. Instrument & equipment register", ss["H2x"]))
    rows = [["Tag", "Class", "Category", "Description", "Verified", "3D mapped"]]
    eq_by_id = {e.id: e for e in equipment}
    for t in tags:
        rows.append([t.tag, t.tag_class, t.category, t.description[:40],
                     "yes" if t.verified else "no",
                     eq_by_id.get(t.equipment_id).tag if t.equipment_id else "—"])
    story.append(_table(rows, ss))
    story.append(Spacer(1, 8))

    story.append(Paragraph("3. Audit findings", ss["H2x"]))
    frows = [["Code", "Tag", "Category", "Severity", "Status"]]
    for f in findings:
        frows.append([f.code, f.tag, f.issue_category, f.severity, f.status])
    story.append(_table(frows, ss))
    story.append(Spacer(1, 8))

    total = len(tags)
    mapped = sum(1 for t in tags if t.equipment_id)
    coverage = round(100.0 * mapped / total, 1) if total else 0.0
    story.append(Paragraph("4. 3D mapping coverage", ss["H2x"]))
    story.append(Paragraph(f"{mapped}/{total} tags mapped ({coverage}%).", ss["Bodyx"]))
    story.append(Spacer(1, 6))
    story.append(Paragraph("5. Verification recommendations", ss["H2x"]))
    story.append(Paragraph(
        "Review all low-confidence extractions, resolve duplicate tags, link unmapped tags, and confirm "
        "manufacturer references against the official datasheet before issuing for construction.", ss["Bodyx"]))

    doc.build(story)
    return out_path


def _table(rows, ss):
    t = Table(rows, repeatRows=1, colWidths=[30 * mm, 26 * mm, 34 * mm, 55 * mm, 16 * mm, 20 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0b2545")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTSIZE", (0, 0), (-1, -1), 7),
        ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#9fb3c8")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#eef3f8")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    return t
