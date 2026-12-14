"""Seven-agent engineering workflow.

Deterministic code performs every exact check (duplicate tags, missing register
entries, mapping coverage, revision diffs). The optional LLM layer only adds
human-readable explanations; it never approves a change and never invents a
finding. Without an API key the run is still complete and reports llm=False.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..catalog import equipment_catalog
from ..document_engine.tag_rules import classify_tag, find_tags
from ..models import AgentRun, Drawing, Equipment, Extraction, Finding, Project, RevisionChange, Tag


@dataclass
class AgentStep:
    agent: str
    status: str
    summary: str
    started: str
    finished: str
    findings: int = 0
    metrics: dict = field(default_factory=dict)

    def as_dict(self) -> dict:
        return self.__dict__


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _finding(db: Session, project_id: int, code: str, tag: str, category: str,
             severity: str, evidence: str, explanation: str, action: str,
             agent: str, drawing_id: int | None = None, page: int | None = None,
             bbox: dict | None = None, confidence: float = 0.9) -> Finding:
    existing = db.scalar(select(Finding).where(Finding.project_id == project_id, Finding.code == code))
    if existing:
        return existing
    f = Finding(
        project_id=project_id, code=code, drawing_id=drawing_id, revision="B" if "revb" in code.lower() else "A",
        tag=tag, issue_category=category, severity=severity, confidence=confidence,
        page_number=page, bbox=bbox, evidence=evidence, explanation=explanation,
        recommended_action=action, agent=agent, status="new",
    )
    db.add(f)
    return f


def _llm_explain(settings, prompt: str) -> str | None:
    """Optional single LLM call. Returns None when disabled or on any error."""
    if not settings.llm_enabled:
        return None
    try:
        import httpx
        headers = {"Authorization": f"Bearer {settings.llm_api_key}"}
        payload = {
            "model": settings.llm_model,
            "messages": [
                {"role": "system", "content": "You are an industrial instrumentation engineering reviewer. Explain concisely; never invent data."},
                {"role": "user", "content": prompt},
            ],
            "temperature": 0.2,
            "max_tokens": 200,
        }
        r = httpx.post(f"{settings.llm_base_url.rstrip('/')}/chat/completions",
                       json=payload, headers=headers, timeout=settings.llm_timeout_seconds)
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"].strip()
    except Exception:
        return None


# --------------------------------------------------------------------------- #
# Individual agents
# --------------------------------------------------------------------------- #

def agent_extraction(db: Session, project_id: int, drawing: Drawing | None) -> tuple[AgentStep, list[Finding]]:
    started = _now()
    findings: list[Finding] = []
    if drawing is None:
        return AgentStep("Document Extraction Agent", "skipped", "No drawing selected", started, _now()), findings
    pages = {p.page_number for p in drawing.pages}
    exts = db.scalars(select(Extraction).where(Extraction.drawing_id == drawing.id)).all()
    review = [e for e in exts if e.needs_review]
    for e in review:
        findings.append(_finding(
            db, project_id, f"EXT-REVIEW-{e.id}", e.tag, "uncertain_extraction", "medium",
            f"'{e.raw_text}' on page {e.page_number} confidence {e.ocr_confidence:.2f}",
            "Extraction confidence below review threshold; human verification required before the tag is treated as confirmed.",
            "Open the P&ID review panel and confirm or correct the tag text.",
            "Document Extraction Agent", drawing.id, e.page_number,
            {"x0": e.x0, "y0": e.y0, "x1": e.x1, "y1": e.y1}, e.ocr_confidence,
        ))
    step = AgentStep("Document Extraction Agent", "completed",
                     f"{len(exts)} candidates across {len(pages)} pages; {len(review)} flagged for review",
                     started, _now(), findings=len(findings),
                     metrics={"candidates": len(exts), "pages": len(pages), "needs_review": len(review)})
    return step, findings


def agent_classification(db: Session, project_id: int, drawing: Drawing | None) -> tuple[AgentStep, list[Finding]]:
    started = _now()
    findings: list[Finding] = []
    exts = db.scalars(select(Extraction).where(Extraction.drawing_id == drawing.id)).all() if drawing else []
    unknown = [e for e in exts if classify_tag(e.tag)[0] == "unknown" or classify_tag(e.tag)[1] == "Unclassified"]
    for e in unknown:
        findings.append(_finding(
            db, project_id, f"CLS-UNK-{e.id}", e.tag, "unclassified_tag", "low",
            f"'{e.tag}' did not match an ISA-5.1 prefix rule",
            "Tag prefix does not map to a configured instrument/equipment class.",
            "Add a tag rule or correct the tag.", "Instrument Classification Agent",
            drawing.id, e.page_number,
            {"x0": e.x0, "y0": e.y0, "x1": e.x1, "y1": e.y1}, 0.6,
        ))
    step = AgentStep("Instrument Classification Agent", "completed",
                     f"{len(exts) - len(unknown)} classified, {len(unknown)} unclassified",
                     started, _now(), findings=len(findings),
                     metrics={"classified": len(exts) - len(unknown), "unclassified": len(unknown)})
    return step, findings


def agent_matching(db: Session, project_id: int, drawing: Drawing | None) -> tuple[AgentStep, list[Finding]]:
    started = _now()
    findings: list[Finding] = []
    equipment = db.scalars(select(Equipment).where(Equipment.project_id == project_id)).all()
    unmatched = [e for e in equipment if not e.manufacturer_product_id]
    matched = [e for e in equipment if e.manufacturer_product_id]
    for e in unmatched:
        findings.append(_finding(
            db, project_id, f"MATCH-MISSING-{e.tag}", e.tag, "missing_manufacturer_reference", "low",
            f"{e.name} has no verified catalogue match",
            "No verified manufacturer product is linked to this equipment record.",
            "Link a verified catalogue product or record the equipment as generic.",
            "Manufacturer Matching Agent", confidence=0.95,
        ))
    step = AgentStep("Manufacturer & Equipment Matching Agent", "completed",
                     f"{len(matched)} matched, {len(unmatched)} unmatched",
                     started, _now(), findings=len(findings),
                     metrics={"matched": len(matched), "unmatched": len(unmatched),
                              "catalog_size": len(equipment_catalog.CATALOG)})
    return step, findings


def agent_consistency(db: Session, project_id: int, drawing: Drawing | None) -> tuple[AgentStep, list[Finding]]:
    started = _now()
    findings: list[Finding] = []
    exts = db.scalars(select(Extraction).where(Extraction.drawing_id == drawing.id)).all() if drawing else []

    # Duplicate tags on the drawing.
    seen: dict[str, list[Extraction]] = {}
    for e in exts:
        seen.setdefault(e.tag, []).append(e)
    dup_count = 0
    for tag, items in seen.items():
        pages = {i.page_number for i in items}
        if len(items) > 1:
            dup_count += 1
            findings.append(_finding(
                db, project_id, f"AUD-DUP-{tag}", tag, "duplicate_tag", "high",
                f"{tag} appears {len(items)}x on pages {sorted(pages)}",
                "The same tag appears more than once, which is ambiguous for loop ownership and I/O mapping.",
                "Confirm the intended loop and remove or renumber the duplicate.",
                "Engineering Consistency Audit Agent", drawing.id, items[0].page_number,
                {"x0": items[0].x0, "y0": items[0].y0, "x1": items[0].x1, "y1": items[0].y1}, 0.99,
            ))

    # Description mismatch for the same tag.
    mismatch = 0
    for tag, items in seen.items():
        descs = {i.description.strip().upper() for i in items if i.description.strip()}
        if len(descs) > 1:
            mismatch += 1
            findings.append(_finding(
                db, project_id, f"AUD-DESC-{tag}", tag, "description_mismatch", "medium",
                f"{tag} descriptions: {sorted(descs)}",
                "The same tag carries different descriptions, indicating a drafting inconsistency.",
                "Reconcile the instrument index description with the drawing.", "Engineering Consistency Audit Agent",
                drawing.id, items[0].page_number,
                {"x0": items[0].x0, "y0": items[0].y0, "x1": items[0].x1, "y1": items[0].y1}, 0.9,
            ))

    # Drawing tags missing from the register.
    register_tags = {t.tag for t in db.scalars(select(Tag).where(Tag.project_id == project_id)).all()}
    drawing_tags = set(seen.keys())
    missing = drawing_tags - register_tags
    for tag in sorted(missing):
        findings.append(_finding(
            db, project_id, f"AUD-MISSING-{tag}", tag, "missing_register_entry", "high",
            f"{tag} on drawing but absent from instrument register",
            "A tag present on the P&ID has no register record, so it cannot be traced to equipment or I/O.",
            "Create the register record and map it to a 3D object.", "Engineering Consistency Audit Agent",
            drawing.id, seen[tag][0].page_number,
            {"x0": seen[tag][0].x0, "y0": seen[tag][0].y0, "x1": seen[tag][0].x1, "y1": seen[tag][0].y1}, 0.97,
        ))

    step = AgentStep("Engineering Consistency Audit Agent", "completed",
                     f"{len(exts)} candidates audited; {dup_count} duplicates, {mismatch} description mismatches, {len(missing)} missing register entries",
                     started, _now(), findings=len(findings),
                     metrics={"extractions": len(exts), "duplicate_tags": dup_count,
                              "description_mismatches": mismatch, "missing_register": len(missing)})
    return step, findings


def agent_mapping(db: Session, project_id: int, drawing: Drawing | None) -> tuple[AgentStep, list[Finding]]:
    started = _now()
    findings: list[Finding] = []
    tags = db.scalars(select(Tag).where(Tag.project_id == project_id)).all()
    unscoped = [t for t in tags if t.equipment_id is None]
    covered = len(tags) - len(unscoped)
    pct = round(100.0 * covered / len(tags), 1) if tags else 0.0
    for t in unscoped:
        findings.append(_finding(
            db, project_id, f"MAP-UNMAPPED-{t.tag}", t.tag, "unmapped_3d_object", "medium",
            f"{t.tag} has no linked 3D object",
            "The register record exists but is not connected to the digital twin, breaking 3D-to-P&ID navigation.",
            "Map the tag to a 3D object in the Digital Thread explorer.", "Digital Twin Mapping Agent",
            t.drawing_id, t.page_number, t.bbox, 0.95,
        ))
    step = AgentStep("Digital Twin Mapping Agent", "completed",
                     f"mapping coverage {pct}% ({covered}/{len(tags)})",
                     started, _now(), findings=len(findings),
                     metrics={"coverage_pct": pct, "mapped": covered, "unmapped": len(unscoped)})
    return step, findings


def agent_revision(db: Session, project_id: int, drawing: Drawing | None) -> tuple[AgentStep, list[Finding]]:
    started = _now()
    findings: list[Finding] = []
    changes = db.scalars(select(RevisionChange).where(RevisionChange.project_id == project_id)).all()
    for c in changes:
        if c.change_type in ("removed", "changed_reference"):
            findings.append(_finding(
                db, project_id, f"REV-{c.from_revision}{c.to_revision}-{c.tag}-{c.change_type}",
                c.tag, f"revision_{c.change_type}", "medium",
                f"{c.from_revision}->{c.to_revision}: {c.field} '{c.old_value}' -> '{c.new_value}'",
                "Revision comparison detected a change affecting this tag.",
                "Review the impact on 3D mapping and downstream documents.", "Revision & Impact Analysis Agent",
                drawing.id if drawing else None, confidence=0.96,
            ))
    step = AgentStep("Revision & Impact Analysis Agent", "completed",
                     f"{len(changes)} revision changes analysed",
                     started, _now(), findings=len(findings),
                     metrics={"changes": len(changes)})
    return step, findings


def agent_report(db: Session, project_id: int, drawing: Drawing | None) -> tuple[AgentStep, list[Finding]]:
    started = _now()
    all_findings = db.scalars(select(Finding).where(Finding.project_id == project_id)).all()
    by_sev: dict[str, int] = {}
    for f in all_findings:
        by_sev[f.severity] = by_sev.get(f.severity, 0) + 1
    step = AgentStep("Engineering Report & Quality Agent", "completed",
                     f"package prepared from {len(all_findings)} findings",
                     started, _now(), findings=0,
                     metrics={"findings_total": len(all_findings), "by_severity": by_sev})
    return step, []


AGENTS = [
    agent_extraction, agent_classification, agent_matching,
    agent_consistency, agent_mapping, agent_revision, agent_report,
]


def run_workflow(db: Session, project_id: int, drawing_id: int | None = None) -> AgentRun:
    from ..config import get_settings
    settings = get_settings()
    drawing = db.get(Drawing, drawing_id) if drawing_id else db.scalar(
        select(Drawing).where(Drawing.project_id == project_id).order_by(Drawing.id.desc())
    )
    run = AgentRun(project_id=project_id, workflow="full_pid_audit", status="running",
                   llm_enabled=settings.llm_enabled)
    db.add(run)
    db.flush()
    steps: list[dict] = []
    try:
        for agent in AGENTS:
            step, findings = agent(db, project_id, drawing)
            for f in findings:
                db.add(f)
            steps.append(step.as_dict())
        db.flush()
        run.status = "completed"
        run.finished_at = datetime.now(timezone.utc)
        run.steps = steps
        if settings.llm_enabled:
            run.token_usage = 0  # unknown; provider did not return usage in this path
            run.estimated_cost_usd = 0.0
    except Exception as exc:  # never leave a run silently green
        run.status = "failed"
        run.finished_at = datetime.now(timezone.utc)
        run.error = str(exc)
        run.steps = steps
        db.flush()
    return run
