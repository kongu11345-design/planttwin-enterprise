"""Editable PowerPoint engineering presentation generation."""
from __future__ import annotations

from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Inches, Pt
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Equipment, Finding, Project, Tag

NAVY = RGBColor(0x0B, 0x25, 0x45)
CYAN = RGBColor(0x00, 0xB4, 0xD8)
GREY = RGBColor(0x56, 0x68, 0x7A)

SLIDES = [
    ("P&ID Intelligence — PlantTwin Enterprise", "From P&ID to Reality — Intelligent Engineering for the Next Generation of Industrial Plants"),
    ("The Industrial Engineering Problem", "Drawings, registers, 3D models and operating data live apart. Tags cannot be traced end to end."),
    ("Proposed Solution & Product Value", "A persistent engineering digital thread connecting drawing, register, product, 3D object, process and audit."),
    ("Complete Industrial Plant Overview", "WTP-001: raw water intake → pumping → filtration → dosing → treated storage → distribution."),
    ("3D Digital Twin & Equipment Model Architecture", "Parametric, tag-addressed GLB-ready models with a stable asset manifest."),
    ("Verified Manufacturer Equipment Library", "Real product families with official links; illustrative models are labelled, never faked as photography."),
    ("P&ID Extraction & Intelligent Auditing", "Deterministic ISA-5.1 tag rules plus review-flagged OCR; findings carry evidence and confidence."),
    ("Two-Way P&ID-to-3D Synchronisation", "Select a tag to fly the camera to its 3D object; select an object to open its drawing location."),
    ("Seven-Agent Workflow Architecture", "Extraction → classification → matching → consistency → mapping → revision → report."),
    ("Interactive Process Simulation", "Normal, valve-stuck, transmitter-drift, pump-trip and filter-clogging scenarios — all labelled simulated."),
    ("Infriqa Cloud Architecture, Monitoring & Operations", "FastAPI + React, health endpoints, structured logs, measured metrics, persistent storage."),
    ("Results, Limitations & Future Scope", "Working end-to-end platform; limitations declared; CAD import and advanced simulation on the roadmap."),
]


def _txbox(slide, left, top, width, height, text, size=18, bold=False, color=NAVY):
    tb = slide.shapes.add_textbox(left, top, width, height)
    tf = tb.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = text
    p.font.size = Pt(size)
    p.font.bold = bold
    p.font.color.rgb = color
    p.font.name = "Segoe UI"
    return tb


def build_pptx(db: Session, project_id: int, out_path: Path) -> Path:
    project = db.get(Project, project_id)
    tags = db.scalars(select(Tag).where(Tag.project_id == project_id)).all()
    equipment = db.scalars(select(Equipment).where(Equipment.project_id == project_id)).all()
    findings = db.scalars(select(Finding).where(Finding.project_id == project_id)).all()

    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    for idx, (title, subtitle) in enumerate(SLIDES, start=1):
        slide = prs.slides.add_slide(blank)
        # background band
        bg = slide.shapes.add_shape(1, 0, 0, prs.slide_width, Inches(1.4))
        bg.fill.solid(); bg.fill.fore_color.rgb = NAVY; bg.line.fill.background()
        _txbox(slide, Inches(0.6), Inches(0.35), Inches(11.8), Inches(0.8), title, size=24, bold=True, color=RGBColor(0xFF, 0xFF, 0xFF))
        _txbox(slide, Inches(0.6), Inches(1.8), Inches(11.8), Inches(1.4), subtitle, size=16, color=GREY)
        _txbox(slide, Inches(0.6), Inches(6.9), Inches(12), Inches(0.4),
               f"PlantTwin Enterprise · {project.code if project else 'WTP-001'} · slide {idx}/12", size=9, color=GREY)

        if idx == 4:
            _txbox(slide, Inches(0.6), Inches(3.4), Inches(12), Inches(3.0),
                   f"Tags in register: {len(tags)}   |   Equipment records: {len(equipment)}   |   Zones: 6", size=18, color=NAVY)
        if idx == 12:
            _txbox(slide, Inches(0.6), Inches(3.4), Inches(12), Inches(3.2),
                   f"Open findings: {sum(1 for f in findings if f.status in ('new','under_review'))}   |   "
                   f"Registered tags: {len(tags)}   |   3D-mapped: {sum(1 for t in tags if t.equipment_id)}", size=18, color=NAVY)

    prs.save(out_path)
    return out_path
