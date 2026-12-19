"""Pydantic response/request schemas."""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ProjectOut(ORM):
    id: int
    code: str
    name: str
    description: str
    plant_type: str
    created_at: datetime


class DrawingOut(ORM):
    id: int
    project_id: int
    drawing_no: str
    title: str
    revision: str
    document_type: str
    status: str
    page_count: int
    is_synthetic: bool
    uploaded_by: str
    created_at: datetime


class ExtractionOut(ORM):
    id: int
    drawing_id: int
    page_number: int
    raw_text: str
    tag: str
    category: str
    description: str
    x0: float
    y0: float
    x1: float
    y1: float
    ocr_confidence: float
    ai_confidence: float
    needs_review: bool
    corrected: bool
    source_method: str


class TagOut(ORM):
    id: int
    project_id: int
    tag: str
    tag_class: str
    category: str
    description: str
    loop_number: str
    service: str
    drawing_id: int | None
    page_number: int | None
    bbox: dict | None
    equipment_id: int | None
    manufacturer_product_id: str | None
    plc_io_ref: str
    verified: bool
    confidence: float
    source: str


class EquipmentOut(ORM):
    id: int
    project_id: int
    tag: str
    name: str
    category: str
    zone: str
    model_object_id: str
    material: str
    dimensions_note: str
    manufacturer_product_id: str | None
    position: dict | None


class AgentRunOut(ORM):
    id: int
    project_id: int
    workflow: str
    status: str
    started_at: datetime
    finished_at: datetime | None
    llm_enabled: bool
    token_usage: int
    estimated_cost_usd: float
    steps: list | None
    error: str


class FindingOut(ORM):
    id: int
    project_id: int
    code: str
    drawing_id: int | None
    revision: str
    tag: str
    issue_category: str
    severity: str
    confidence: float
    page_number: int | None
    bbox: dict | None
    evidence: str
    explanation: str
    recommended_action: str
    assigned_reviewer: str
    status: str
    agent: str
    created_at: datetime
    resolution: str


class FindingUpdate(BaseModel):
    status: str | None = None
    assigned_reviewer: str | None = None
    resolution: str | None = None
    actor: str | None = None


class AuditLogOut(ORM):
    id: int
    actor: str
    action: str
    target: str
    detail: dict
    created_at: datetime


class ThreadNode(BaseModel):
    kind: str
    id: str
    label: str
    meta: dict = {}


class ThreadEdge(BaseModel):
    source: str
    target: str
    relation: str


class ThreadGraph(BaseModel):
    tag: str
    nodes: list[ThreadNode]
    edges: list[ThreadEdge]
    coverage: dict


class SimulationState(BaseModel):
    scenario: str
    simulated: bool = True
    values: dict
    alarms: list[dict]
    affected_equipment: list[str]
    note: str


class SimRunRequest(BaseModel):
    scenario: str = "normal"
    steps: int = 60
    dt_seconds: float = 1.0
    fault: dict | None = None


class ProductOut(BaseModel):
    id: str
    brand: str
    model: str
    category: str
    overview: str
    specs: dict
    product_url: str
    datasheet_url: str | None
    image_url: str | None
    image_is_illustrative: bool
    attribution: str
    verification: str
    tags: list[str] = []


class HealthOut(BaseModel):
    status: str
    database: str
    llm_enabled: bool
    version: str
    mongodb: str = "not_configured"
