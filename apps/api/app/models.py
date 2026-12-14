"""SQLAlchemy models for PlantTwin Enterprise.

The engineering digital thread is modelled as first-class rows:
Tag -> Drawing/Page/bbox -> 3D object -> manufacturer product -> process link
-> audit finding -> revision change. Every link is persisted, never implied.
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    plant_type: Mapped[str] = mapped_column(String(120), default="Water Treatment")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    drawings: Mapped[list["Drawing"]] = relationship(back_populates="project", cascade="all, delete-orphan")
    equipment: Mapped[list["Equipment"]] = relationship(back_populates="project", cascade="all, delete-orphan")
    tags: Mapped[list["Tag"]] = relationship(back_populates="project", cascade="all, delete-orphan")


class Drawing(Base):
    __tablename__ = "drawings"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), index=True)
    drawing_no: Mapped[str] = mapped_column(String(80), index=True)
    title: Mapped[str] = mapped_column(String(240), default="")
    revision: Mapped[str] = mapped_column(String(20), default="A")
    document_type: Mapped[str] = mapped_column(String(40), default="P&ID")
    status: Mapped[str] = mapped_column(String(40), default="processed")
    page_count: Mapped[int] = mapped_column(Integer, default=0)
    file_path: Mapped[str] = mapped_column(String(500), default="")
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True)
    uploaded_by: Mapped[str] = mapped_column(String(120), default="demo.engineer")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    project: Mapped[Project] = relationship(back_populates="drawings")
    pages: Mapped[list["DrawingPage"]] = relationship(back_populates="drawing", cascade="all, delete-orphan")
    extractions: Mapped[list["Extraction"]] = relationship(back_populates="drawing", cascade="all, delete-orphan")


class DrawingPage(Base):
    __tablename__ = "drawing_pages"

    id: Mapped[int] = mapped_column(primary_key=True)
    drawing_id: Mapped[int] = mapped_column(ForeignKey("drawings.id"), index=True)
    page_number: Mapped[int] = mapped_column(Integer)
    width: Mapped[float] = mapped_column(Float, default=1190.0)  # A3 points approx
    height: Mapped[float] = mapped_column(Float, default=842.0)
    text_layer: Mapped[str] = mapped_column(Text, default="")

    drawing: Mapped[Drawing] = relationship(back_populates="pages")


class Extraction(Base):
    """One extracted candidate from a drawing page, with evidence."""
    __tablename__ = "extractions"

    id: Mapped[int] = mapped_column(primary_key=True)
    drawing_id: Mapped[int] = mapped_column(ForeignKey("drawings.id"), index=True)
    page_number: Mapped[int] = mapped_column(Integer)
    raw_text: Mapped[str] = mapped_column(String(200))
    tag: Mapped[str] = mapped_column(String(80), index=True)
    category: Mapped[str] = mapped_column(String(80), default="UNKNOWN")
    description: Mapped[str] = mapped_column(String(300), default="")
    x0: Mapped[float] = mapped_column(Float, default=0)
    y0: Mapped[float] = mapped_column(Float, default=0)
    x1: Mapped[float] = mapped_column(Float, default=0)
    y1: Mapped[float] = mapped_column(Float, default=0)
    ocr_confidence: Mapped[float] = mapped_column(Float, default=0.0)
    ai_confidence: Mapped[float] = mapped_column(Float, default=0.0)
    needs_review: Mapped[bool] = mapped_column(Boolean, default=False)
    corrected: Mapped[bool] = mapped_column(Boolean, default=False)
    original_text: Mapped[str] = mapped_column(String(200), default="")
    corrected_by: Mapped[str] = mapped_column(String(120), default="")
    corrected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    source_method: Mapped[str] = mapped_column(String(40), default="pdf_text")

    drawing: Mapped[Drawing] = relationship(back_populates="extractions")


class Tag(Base):
    """Instrument / equipment tag register record — the thread hub."""
    __tablename__ = "tags"
    __table_args__ = (UniqueConstraint("project_id", "tag", name="uq_project_tag"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), index=True)
    tag: Mapped[str] = mapped_column(String(80), index=True)
    tag_class: Mapped[str] = mapped_column(String(40), default="instrument")
    category: Mapped[str] = mapped_column(String(120), default="")
    description: Mapped[str] = mapped_column(String(300), default="")
    loop_number: Mapped[str] = mapped_column(String(40), default="")
    service: Mapped[str] = mapped_column(String(160), default="")
    drawing_id: Mapped[int | None] = mapped_column(ForeignKey("drawings.id"), nullable=True)
    page_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    bbox: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    equipment_id: Mapped[int | None] = mapped_column(ForeignKey("equipment.id"), nullable=True)
    manufacturer_product_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    plc_io_ref: Mapped[str] = mapped_column(String(80), default="")
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    source: Mapped[str] = mapped_column(String(40), default="seed")

    project: Mapped[Project] = relationship(back_populates="tags")
    equipment: Mapped["Equipment"] = relationship(back_populates="tags", foreign_keys=[equipment_id])


class Equipment(Base):
    __tablename__ = "equipment"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), index=True)
    tag: Mapped[str] = mapped_column(String(80), index=True)
    name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(120))
    zone: Mapped[str] = mapped_column(String(80), default="")
    model_object_id: Mapped[str] = mapped_column(String(120), default="")
    material: Mapped[str] = mapped_column(String(120), default="")
    dimensions_note: Mapped[str] = mapped_column(String(200), default="assumed demonstration dimensions")
    manufacturer_product_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    position: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    project: Mapped[Project] = relationship(back_populates="equipment")
    tags: Mapped[list[Tag]] = relationship(back_populates="equipment", foreign_keys=[Tag.equipment_id])


class AgentRun(Base):
    __tablename__ = "agent_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), index=True)
    workflow: Mapped[str] = mapped_column(String(80), default="full_pid_audit")
    status: Mapped[str] = mapped_column(String(40), default="running")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    llm_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    token_usage: Mapped[int] = mapped_column(Integer, default=0)
    estimated_cost_usd: Mapped[float] = mapped_column(Float, default=0.0)
    steps: Mapped[list | None] = mapped_column(JSON, nullable=True)
    error: Mapped[str] = mapped_column(Text, default="")


class Finding(Base):
    __tablename__ = "findings"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), index=True)
    code: Mapped[str] = mapped_column(String(40), index=True)
    drawing_id: Mapped[int | None] = mapped_column(ForeignKey("drawings.id"), nullable=True)
    revision: Mapped[str] = mapped_column(String(20), default="A")
    tag: Mapped[str] = mapped_column(String(80), default="")
    issue_category: Mapped[str] = mapped_column(String(80))
    severity: Mapped[str] = mapped_column(String(20), default="medium")
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    page_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    bbox: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    evidence: Mapped[str] = mapped_column(Text, default="")
    explanation: Mapped[str] = mapped_column(Text, default="")
    recommended_action: Mapped[str] = mapped_column(Text, default="")
    assigned_reviewer: Mapped[str] = mapped_column(String(120), default="unassigned")
    status: Mapped[str] = mapped_column(String(40), default="new")
    agent: Mapped[str] = mapped_column(String(80), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    resolution: Mapped[str] = mapped_column(Text, default="")


class SimulationEvent(Base):
    __tablename__ = "simulation_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), index=True)
    scenario: Mapped[str] = mapped_column(String(80))
    payload: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class RevisionChange(Base):
    __tablename__ = "revision_changes"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), index=True)
    from_revision: Mapped[str] = mapped_column(String(20))
    to_revision: Mapped[str] = mapped_column(String(20))
    change_type: Mapped[str] = mapped_column(String(40))
    tag: Mapped[str] = mapped_column(String(80), default="")
    field: Mapped[str] = mapped_column(String(80), default="")
    old_value: Mapped[str] = mapped_column(String(300), default="")
    new_value: Mapped[str] = mapped_column(String(300), default="")
    affected_3d: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    actor: Mapped[str] = mapped_column(String(120), default="system")
    action: Mapped[str] = mapped_column(String(120))
    target: Mapped[str] = mapped_column(String(200), default="")
    detail: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class MetricSample(Base):
    """Measured operational samples — no decorative numbers."""
    __tablename__ = "metric_samples"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), index=True)
    value: Mapped[float] = mapped_column(Float)
    unit: Mapped[str] = mapped_column(String(20), default="")
    context: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
