"""Seed the WTP-001 synthetic demonstration project.

Idempotent: if WTP-001 exists, nothing is duplicated. The seeder generates real
PDF drawings, runs the extraction engine on them, builds the tag/equipment
register and computes Revision A -> B changes from actual extracted text.
"""
from __future__ import annotations

from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from .document_engine import sample_pid
from .document_engine.extractor import process_document
from .models import (
    AuditLog,
    Drawing,
    DrawingPage,
    Equipment,
    Extraction,
    Project,
    RevisionChange,
    Tag,
)

ROOT = Path(__file__).resolve().parents[3]  # planttwin/
SAMPLE = ROOT / "sample-data"

# tag, class, category, description, equipment_tag, product_id, plc_io
REGISTER = [
    ("TK-101", "equipment", "Storage Tank", "Raw water storage tank", "TK-101", None, ""),
    ("P-101A", "equipment", "Centrifugal Pump", "Raw water pump A", "P-101A", "grundfos-cr", "DI-01"),
    ("P-101B", "equipment", "Centrifugal Pump", "Raw water pump B", "P-101B", "grundfos-cr", "DI-03"),
    ("ST-101", "equipment", "Pipeline Strainer", "Pipeline strainer", "ST-101", None, ""),
    ("PT-101", "instrument", "Pressure Transmitter", "Raw water discharge pressure", "PT-101", "eh-cerabar-pmp71", "AI-05"),
    ("PI-101", "instrument", "Pressure Indicator", "Pump discharge pressure gauge", None, None, ""),
    ("FT-101", "instrument", "Electromagnetic Flowmeter", "Raw water flow to filter", "FT-101", "eh-promag-w400", "AI-01"),
    ("NRV-101", "equipment", "Non-Return Valve", "Pump non-return valve", "NRV-101", None, ""),
    ("FV-101", "equipment", "Isolation Valve", "Pump discharge isolation valve", "FV-101", None, ""),
    ("FLT-101", "equipment", "Filter Vessel", "Sand filtration vessel", "FLT-101", None, ""),
    ("FCV-101", "instrument", "Flow Control Valve", "Filter inlet flow control valve", "FCV-101", "samson-3241", "AO-01"),
    ("FV-102", "equipment", "Isolation Valve", "Filter bypass isolation valve", "FV-102", None, ""),
    ("FT-102", "instrument", "Electromagnetic Flowmeter", "Filter outlet flow", "FT-102", "siemens-sitrans-f-mag", "AI-09"),
    ("DPT-101", "instrument", "Differential Pressure Transmitter", "Filter differential pressure", "DPT-101", "yokogawa-eja110e", "AI-06"),
    ("PI-102", "instrument", "Pressure Indicator", "Filter outlet pressure gauge", None, None, ""),
    ("TK-201", "equipment", "Chemical Storage Tank", "Chemical storage tank", "TK-201", None, ""),
    ("LT-201", "instrument", "Level Transmitter", "Chemical tank level", "LT-201", "eh-level-mp", "AI-04"),
    ("DP-201", "equipment", "Metering Pump", "Chemical metering pump", "DP-201", None, "AO-06"),
    ("FT-201", "instrument", "Electromagnetic Flowmeter", "Chemical dosing flow", "FT-201", "siemens-sitrans-f-mag", "AI-10"),
    ("NRV-201", "equipment", "Non-Return Valve", "Chemical injection non-return valve", "NRV-201", None, ""),
    ("TK-102", "equipment", "Storage Tank", "Treated water storage tank", "TK-102", None, ""),
    ("LT-102", "instrument", "Level Transmitter", "Treated water tank level", "LT-102", "eh-level-mp", "AI-03"),
    ("P-102", "equipment", "Centrifugal Pump", "Treated water distribution pump", "P-102", "grundfos-cr", "DI-04"),
    ("PT-102", "instrument", "Pressure Transmitter", "Distribution header pressure", "PT-102", "eh-cerabar-pmp71", "AI-07"),
    ("FT-103", "instrument", "Electromagnetic Flowmeter", "Treated water outlet flow", "FT-103", "siemens-sitrans-f-mag", ""),
    ("FCV-102", "instrument", "Flow Control Valve", "Distribution pressure control valve", "FCV-102", "samson-3241", "AO-03"),
    # Temperature skid. TT-101 has no catalogue entry: there is no temperature
    # transmitter in the v2.0 product catalogue, and inventing one would put a
    # fabricated datasheet in the digital thread. It stays unverified on purpose.
    ("HX-101", "equipment", "Shell and Tube Heat Exchanger", "Temperature control heat exchanger", "HX-101", None, ""),
    ("TCV-101", "instrument", "Temperature Control Valve", "Hot water temperature control valve", "TCV-101", "samson-3241", "AO-05"),
    ("TT-101", "instrument", "Temperature Transmitter", "Process outlet temperature", "TT-101", None, "AI-08"),
    ("TI-101", "instrument", "Temperature Indicator", "Process outlet temperature gauge", None, None, ""),
    ("TIC-101", "instrument", "Temperature Controller", "Temperature controller faceplate", "TIC-101", None, ""),
    ("P-101C", "equipment", "Centrifugal Pump", "Hot water circulation pump", "P-101C", "grundfos-cr", "DI-05"),
    ("PLC-001", "equipment", "PLC Cabinet", "Main control cabinet", "PLC-001", "siemens-s7-1500", ""),
    ("RIO-001", "equipment", "Remote I/O Cabinet", "Remote I/O cabinet", "RIO-001", "schneider-m580", ""),
    ("HMI-001", "equipment", "HMI Panel", "Operator panel", "HMI-001", "siemens-hmi-tp1500", ""),
    ("SCADA-001", "equipment", "SCADA Workstation", "Engineering workstation", "SCADA-001", None, ""),
    ("SW-001", "equipment", "Network Switch", "Industrial Ethernet switch", "SW-001", None, ""),
    ("JB-101", "equipment", "Junction Box", "Instrument junction box", "JB-101", None, ""),
]

# Equipment records with a 3D layout position (x, y, z) in metres, plus category.
EQUIPMENT = [
    ("TK-101", "Raw Water Storage Tank", "tank", "Zone 01 Raw Water Intake", "TK101", "CS + epoxy liner", "Ø6.0 x 8.0 m (assumed)", -14, 0, -6),
    ("P-101A", "Raw Water Pump A", "pump", "Zone 01 Raw Water Intake", "P101A", "Cast iron", "assumed", -8, 0, -2),
    ("P-101B", "Raw Water Pump B", "pump", "Zone 01 Raw Water Intake", "P101B", "Cast iron", "assumed", -6, 0, -2),
    ("ST-101", "Pipeline Strainer", "strainer", "Zone 01 Raw Water Intake", "ST101", "SS316", "assumed", -10, 1.2, 0),
    ("PT-101", "Raw Water Discharge Pressure", "transmitter", "Zone 01 Raw Water Intake", "PT101", "SS316", "assumed", -8, 2.0, 1),
    ("PI-101", "Pump Discharge Pressure Gauge", "gauge", "Zone 01 Raw Water Intake", "PI101", "SS316", "assumed", -7, 2.0, 1),
    ("FT-101", "Raw Water Flow", "flowmeter", "Zone 01 Raw Water Intake", "FT101", "SS316", "assumed", -2, 1.5, 1),
    ("NRV-101", "Pump Non-Return Valve", "valve", "Zone 01 Raw Water Intake", "NRV101", "SS316", "assumed", -4, 1.0, 1),
    ("FV-101", "Pump Discharge Isolation Valve", "valve", "Zone 01 Raw Water Intake", "FV101", "SS316", "assumed", -5, 1.0, 1),
    ("FLT-101", "Sand Filtration Vessel", "filter", "Zone 02 Filtration", "FLT101", "CS + epoxy liner", "Ø3.0 x 4.0 m (assumed)", 2, 0, -4),
    ("FCV-101", "Filter Inlet Flow Control Valve", "control_valve", "Zone 02 Filtration", "FCV101", "SS316", "assumed", 0, 1.5, -1),
    ("FV-102", "Filter Bypass Isolation Valve", "valve", "Zone 02 Filtration", "FV102", "SS316", "assumed", 4, 1.5, -1),
    ("FT-102", "Filter Outlet Flow", "flowmeter", "Zone 02 Filtration", "FT102", "SS316", "assumed", 4, 1.5, 2),
    ("DPT-101", "Filter Differential Pressure", "transmitter", "Zone 02 Filtration", "DPT101", "SS316", "assumed", 2, 3.0, -1),
    ("PI-102", "Filter Outlet Pressure Gauge", "gauge", "Zone 02 Filtration", "PI102", "SS316", "assumed", 5, 2.0, 2),
    ("TK-201", "Chemical Storage Tank", "tank", "Zone 03 Chemical Dosing", "TK201", "HDPE", "Ø2.0 x 3.0 m (assumed)", 10, 0, -6),
    ("LT-201", "Chemical Tank Level", "transmitter", "Zone 03 Chemical Dosing", "LT201", "SS316", "assumed", 10, 4.0, -6),
    ("DP-201", "Chemical Metering Pump", "pump", "Zone 03 Chemical Dosing", "DP201", "PVDF", "assumed", 8, 0.5, -2),
    ("FT-201", "Chemical Dosing Flow", "flowmeter", "Zone 03 Chemical Dosing", "FT201", "PVDF", "assumed", 8, 1.5, 0),
    ("NRV-201", "Chemical Injection NRV", "valve", "Zone 03 Chemical Dosing", "NRV201", "PVDF", "assumed", 7, 1.0, 1),
    ("TK-102", "Treated Water Storage Tank", "tank", "Zone 05 Treated Water Storage", "TK102", "CS + epoxy liner", "Ø6.0 x 8.0 m (assumed)", 10, 0, 8),
    ("LT-102", "Treated Water Tank Level", "transmitter", "Zone 05 Treated Water Storage", "LT102", "SS316", "assumed", 10, 4.0, 8),
    ("P-102", "Treated Water Distribution Pump", "pump", "Zone 05 Treated Water Storage", "P102", "Cast iron", "assumed", 6, 0, 8),
    ("PT-102", "Distribution Header Pressure", "transmitter", "Zone 05 Treated Water Storage", "PT102", "SS316", "assumed", 6, 2.0, 10),
    ("FT-103", "Treated Water Outlet Flow", "flowmeter", "Zone 05 Treated Water Storage", "FT103", "SS316", "assumed", 8, 1.5, 11),
    ("FCV-102", "Distribution Pressure Control Valve", "control_valve", "Zone 05 Treated Water Storage", "FCV102", "SS316", "assumed", 12, 1.5, 11),
    # Zone D — temperature control skid. New in 3.0: the four-variable model has a
    # hot-water supply and a shell-and-tube exchanger, so the hardware that makes
    # TT-101 and TCV-101 real needs a place on the plot plan.
    ("HX-101", "Temperature Control Heat Exchanger", "heat_exchanger", "Zone 04 Temperature Skid", "HX101", "SS316 tubes / CS shell", "1.6 x 0.9 m shell (assumed)", 16, 0, -2),
    ("TCV-101", "Hot Water Temperature Control Valve", "control_valve", "Zone 04 Temperature Skid", "TCV101", "SS316", "DN50 (assumed)", 13, 1.5, -2),
    ("TT-101", "Process Outlet Temperature", "transmitter", "Zone 04 Temperature Skid", "TT101", "SS316", "assumed", 19, 1.5, -2),
    ("TI-101", "Process Outlet Temperature Gauge", "gauge", "Zone 04 Temperature Skid", "TI101", "SS316", "assumed", 19, 2.0, -4),
    ("TIC-101", "Temperature Controller Faceplate", "hmi", "Zone 04 Temperature Skid", "TIC101", "SS304", "assumed", 17.5, 0, 1),
    ("P-101C", "Hot Water Circulation Pump", "pump", "Zone 04 Temperature Skid", "P101C", "Cast iron", "assumed", 13, 0, 1.5),
    ("PLC-001", "Main Control Cabinet", "cabinet", "Zone 06 Control Room", "PLC001", "SS304", "assumed", -12, 0, 10),
    ("RIO-001", "Remote I/O Cabinet", "cabinet", "Zone 06 Control Room", "RIO001", "SS304", "assumed", -8, 0, 10),
    ("HMI-001", "Operator Panel", "hmi", "Zone 06 Control Room", "HMI001", "SS304", "assumed", -4, 0, 10),
    ("SCADA-001", "Engineering Workstation", "workstation", "Zone 06 Control Room", "SCADA001", "—", "assumed", 0, 0, 10),
    ("SW-001", "Industrial Ethernet Switch", "switch", "Zone 06 Control Room", "SW001", "—", "assumed", -2, 0, 12),
    ("JB-101", "Instrument Junction Box", "junction", "Zone 06 Control Room", "JB101", "SS316", "assumed", -6, 1.0, 8),
    # Zone G — civil infrastructure. No process connection, no instrument tags:
    # these exist so the plot plan is complete, not because they are modelled.
    ("CIV-001", "Chemical Bund and Drainage", "junction", "Zone 07 Infrastructure", "CIV001", "Concrete, acid-resistant coating", "assumed", 14, 0, 4),
    ("CIV-002", "Instrument Air Receiver", "tank", "Zone 07 Infrastructure", "CIV002", "CS", "assumed", -18, 0, 4),
    ("CIV-003", "Backwash Blower", "pump", "Zone 07 Infrastructure", "CIV003", "Cast iron", "assumed", -2, 0, -8),
]


def seed(db: Session) -> Project:
    existing = db.scalar(select(Project).where(Project.code == "WTP-001"))
    if existing:
        return existing

    SAMPLE.mkdir(parents=True, exist_ok=True)
    paths = sample_pid.generate_all(SAMPLE)

    project = Project(
        code="WTP-001",
        name="Industrial Water Treatment Demonstration Plant",
        description=(
            "Synthetic reference facility for PlantTwin Enterprise: raw water intake, storage, pumping, "
            "filtration, chemical dosing, temperature control skid, treated water storage and distribution. "
            "All data are synthetic."
        ),
        plant_type="Water Treatment",
    )
    db.add(project)
    db.flush()

    # Equipment
    eq_by_tag: dict[str, Equipment] = {}
    for tag, name, cat, zone, obj, material, dims, x, y, z in EQUIPMENT:
        prod = next((r[5] for r in REGISTER if r[0] == tag), None)
        e = Equipment(
            project_id=project.id, tag=tag, name=name, category=cat, zone=zone,
            model_object_id=obj, material=material, dimensions_note=dims,
            manufacturer_product_id=prod, position={"x": x, "y": y, "z": z},
        )
        db.add(e)
        db.flush()
        eq_by_tag[tag] = e

    # Drawings + extraction
    drawings: dict[str, Drawing] = {}
    for key, rev, title in (("rev_a", "A", "P&ID Rev A"), ("rev_b", "B", "P&ID Rev B")):
        pdf_path = paths[key]
        result = process_document(pdf_path)
        d = Drawing(
            project_id=project.id, drawing_no=result.drawing_no or "WTP-PID-001",
            title=title, revision=rev, document_type="P&ID",
            status=result.status, page_count=result.page_count,
            file_path=str(pdf_path), is_synthetic=True,
        )
        db.add(d)
        db.flush()
        drawings[key] = d
        for pg in result.pages:
            db.add(DrawingPage(drawing_id=d.id, page_number=pg["page_number"],
                               width=pg["width"], height=pg["height"], text_layer=pg["text_layer"]))
        for ex in result.extractions:
            db.add(Extraction(
                drawing_id=d.id, page_number=ex.page_number, raw_text=ex.raw_text,
                tag=ex.tag, category=ex.category, description=ex.description,
                x0=ex.x0, y0=ex.y0, x1=ex.x1, y1=ex.y1,
                ocr_confidence=ex.ocr_confidence, ai_confidence=ex.ai_confidence,
                needs_review=ex.needs_review, source_method=ex.source_method,
                original_text=ex.raw_text,
            ))
        db.flush()

    # GA drawing (metadata only; no tag register entries)
    ga_path = paths["ga"]
    ga_result = process_document(ga_path)
    ga = Drawing(project_id=project.id, drawing_no=ga_result.drawing_no, title="General Arrangement",
                 revision="A", document_type="GA", status="processed",
                 page_count=ga_result.page_count, file_path=str(ga_path), is_synthetic=True)
    db.add(ga)
    db.flush()
    for pg in ga_result.pages:
        db.add(DrawingPage(drawing_id=ga.id, page_number=pg["page_number"],
                           width=pg["width"], height=pg["height"], text_layer=pg["text_layer"]))
    drawings["ga"] = ga

    # Tags (register). PI-102 and PI-101 deliberately unmapped (equipment_id None).
    for tag, tag_class, category, desc, eq_tag, product, io in REGISTER:
        eq = eq_by_tag.get(eq_tag) if eq_tag else None
        db.add(Tag(
            project_id=project.id, tag=tag, tag_class=tag_class, category=category,
            description=desc, loop_number=tag.split("-")[1][:3] if "-" in tag else "",
            service=desc, drawing_id=drawings["rev_a"].id, page_number=1,
            bbox=None, equipment_id=eq.id if eq else None,
            manufacturer_product_id=product, plc_io_ref=io,
            verified=bool(product), confidence=0.98, source="register",
        ))
    db.flush()

    # Revision A -> B diff from real extractions (process tags only; the Rev A
    # automation page is a register page, not a process revision).
    AUTOMATION = ("PLC", "RIO", "HMI", "SCADA", "SW", "JB")
    a_ext = db.scalars(select(Extraction).where(Extraction.drawing_id == drawings["rev_a"].id)).all()
    b_ext = db.scalars(select(Extraction).where(Extraction.drawing_id == drawings["rev_b"].id)).all()
    a_map: dict[str, set[str]] = {}
    b_map: dict[str, set[str]] = {}
    for e in a_ext:
        if e.tag.startswith(AUTOMATION):
            continue
        a_map.setdefault(e.tag, set()).add(e.description.strip().upper())
    for e in b_ext:
        if e.tag.startswith(AUTOMATION):
            continue
        b_map.setdefault(e.tag, set()).add(e.description.strip().upper())

    added = sorted(set(b_map) - set(a_map))
    removed = sorted(set(a_map) - set(b_map))
    for tag in added:
        db.add(RevisionChange(project_id=project.id, from_revision="A", to_revision="B",
                              change_type="added", tag=tag, field="tag", old_value="", new_value=tag,
                              affected_3d=tag in eq_by_tag))
    for tag in removed:
        db.add(RevisionChange(project_id=project.id, from_revision="A", to_revision="B",
                              change_type="removed", tag=tag, field="tag", old_value=tag, new_value="",
                              affected_3d=tag in eq_by_tag))
    for tag in sorted(set(a_map) & set(b_map)):
        old = sorted(a_map[tag]); new = sorted(b_map[tag])
        if old and new and old != new:
            db.add(RevisionChange(project_id=project.id, from_revision="A", to_revision="B",
                                  change_type="changed_description", tag=tag, field="description",
                                  old_value=" | ".join(old), new_value=" | ".join(new),
                                  affected_3d=tag in eq_by_tag))

    db.add(AuditLog(actor="system", action="seed_project", target=project.code,
                    detail={"drawings": len(drawings), "tags": len(REGISTER), "equipment": len(EQUIPMENT)}))
    db.commit()
    return project
