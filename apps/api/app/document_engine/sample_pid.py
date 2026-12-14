"""Generate synthetic demonstration P&ID and General Arrangement PDFs.

The drawings are real vector PDFs with a text layer, so the extraction pipeline
runs on genuine document geometry (words + bounding boxes), not on canned JSON.
They are watermarked SYNTHETIC DEMONSTRATION DOCUMENT and must never be
presented as a real plant's drawings.

Revision B intentionally contains a handful of engineering changes used by the
revision-comparison and audit tests.
"""
from __future__ import annotations

from pathlib import Path

import pymupdf

W, H = 1190, 842  # A3 landscape in points

# Reused tag descriptions.
DESCRIPTIONS = {
    "TK-101": "RAW WATER STORAGE TANK",
    "P-101A": "RAW WATER PUMP A",
    "P-101B": "RAW WATER PUMP B",
    "ST-101": "PIPELINE STRAINER",
    "PT-101": "RAW WATER DISCHARGE PRESSURE",
    "PI-101": "PUMP DISCHARGE PRESSURE GAUGE",
    "FT-101": "RAW WATER FLOW TO FILTER",
    "FLT-101": "SAND FILTRATION VESSEL",
    "FCV-101": "FILTER INLET FLOW CONTROL VALVE",
    "FV-102": "FILTER BYPASS ISOLATION VALVE",
    "FT-102": "FILTER OUTLET FLOW",
    "DPT-101": "FILTER DIFFERENTIAL PRESSURE",
    "PI-102": "FILTER OUTLET PRESSURE GAUGE",
    "TK-201": "CHEMICAL STORAGE TANK",
    "LT-201": "CHEMICAL TANK LEVEL",
    "DP-201": "CHEMICAL METERING PUMP",
    "FT-201": "CHEMICAL DOSING FLOW",
    "NRV-201": "CHEMICAL INJECTION NON-RETURN VALVE",
    "TK-102": "TREATED WATER STORAGE TANK",
    "LT-102": "TREATED WATER TANK LEVEL",
    "P-102": "TREATED WATER DISTRIBUTION PUMP",
    "PT-102": "DISTRIBUTION HEADER PRESSURE",
    "FT-103": "TREATED WATER OUTLET FLOW",
    "FCV-102": "DISTRIBUTION PRESSURE CONTROL VALVE",
    "PLC-001": "MAIN CONTROL CABINET",
    "RIO-001": "REMOTE I/O CABINET",
    "HMI-001": "OPERATOR PANEL",
    "SCADA-001": "ENGINEERING WORKSTATION",
}


def _header(page, drawing_no: str, revision: str, title: str) -> None:
    d = page.new_shape()
    d.draw_rect(pymupdf.Rect(30, 30, W - 30, 100))
    d.finish(color=(0.1, 0.25, 0.45), width=1.4, fill=(0.93, 0.96, 1.0))
    d.commit()
    page.insert_text((48, 62), "WTP-001 INDUSTRIAL WATER TREATMENT DEMONSTRATION PLANT",
                     fontsize=15, fontname="hebo", color=(0.08, 0.18, 0.34))
    page.insert_text((48, 86), f"{drawing_no}   |   {title}   |   REV {revision}",
                     fontsize=10, fontname="helv", color=(0.15, 0.25, 0.4))
    page.insert_text((W - 300, 86), "SYNTHETIC DEMONSTRATION DOCUMENT",
                     fontsize=8, fontname="hebo", color=(0.7, 0.1, 0.1))
    # border + title block
    page.draw_rect(pymupdf.Rect(30, 110, W - 30, H - 30), color=(0.2, 0.3, 0.45), width=1)
    tb = pymupdf.Rect(W - 330, H - 130, W - 30, H - 30)
    page.draw_rect(tb, color=(0.2, 0.3, 0.45), width=1, fill=(0.96, 0.97, 0.99))
    page.draw_line((tb.x0, tb.y0 + 40), (tb.x1, tb.y0 + 40), color=(0.2, 0.3, 0.45))
    page.draw_line((tb.x0, tb.y0 + 80), (tb.x1, tb.y0 + 80), color=(0.2, 0.3, 0.45))
    page.insert_text((tb.x0 + 8, tb.y0 + 26), f"DWG {drawing_no}", fontsize=10, fontname="hebo")
    page.insert_text((tb.x0 + 8, tb.y0 + 66), f"REV {revision}", fontsize=10, fontname="hebo")
    page.insert_text((tb.x0 + 8, tb.y0 + 104), "SCALE NTS  |  A3", fontsize=8, fontname="helv")


def _tag(page, x, y, tag, desc=None, rotate=0):
    """Place a tag with its description, returning nothing (PDF text layer carries it)."""
    page.insert_text((x, y), tag, fontsize=10, fontname="hebo", color=(0.05, 0.05, 0.05), rotate=rotate)
    if desc:
        page.insert_text((x, y + 12), desc[:46], fontsize=6.4, fontname="helv", color=(0.2, 0.2, 0.2))


def _line(page, pts, width=1.6, color=(0.1, 0.3, 0.55), dash=None):
    s = page.new_shape()
    for a, b in zip(pts, pts[1:]):
        s.draw_line(a, b)
    if dash:
        s.finish(color=color, width=width, dashes=dash)
    else:
        s.finish(color=color, width=width)
    s.commit()


def _instrument_bubble(page, cx, cy, top, bottom):
    page.draw_circle((cx, cy), 16, color=(0.1, 0.3, 0.55), width=1.2)
    page.draw_line((cx - 16, cy), (cx + 16, cy), color=(0.1, 0.3, 0.55), width=0.8)
    page.insert_text((cx - 9, cy - 4), top, fontsize=7, fontname="hebo")
    page.insert_text((cx - 12, cy + 11), bottom, fontsize=6.5, fontname="helv")


def _drawing_frame(page, title, drawing_no, revision) -> None:
    _header(page, drawing_no, revision, title)


def _finalize(doc, path: Path, title: str, subject: str) -> None:
    """Save with pinned metadata so repeated generation is byte-identical.

    PyMuPDF stamps a fresh /CreationDate, /ModDate and /ID on every save, so
    without this the committed sample PDFs churn on every boot. `reproducible`
    pins the dates and the file ID; explicit metadata keeps the document
    properties meaningful instead of letting the tool fill them in.
    """
    doc.set_metadata(
        {
            "title": title,
            "author": "PlantTwin Enterprise synthetic dataset",
            "subject": subject,
            "keywords": "synthetic, demonstration, P&ID, ISA-5.1, PlantTwin",
            "creator": "PlantTwin Enterprise document engine",
            "producer": "PlantTwin Enterprise document engine",
            "creationDate": "D:20240101000000Z",
            "modDate": "D:20240101000000Z",
        }
    )
    doc.save(path, garbage=3, deflate=True, reproducible=True, no_new_id=True)
    doc.close()


def build_revision_a(path: Path) -> None:
    doc = pymupdf.open()
    # ---------- Page 1: Raw water intake & pumping ----------
    p = doc.new_page(width=W, height=H)
    _drawing_frame(p, "RAW WATER INTAKE AND PUMPING", "WTP-PID-001", "A")
    # Tank
    p.draw_rect(pymupdf.Rect(120, 250, 260, 520), color=(0.1, 0.3, 0.55), width=1.6, fill=(0.85, 0.92, 1.0))
    _tag(p, 128, 300, "TK-101", DESCRIPTIONS["TK-101"])
    _instrument_bubble(p, 190, 590, "LT", "101")
    _tag(p, 175, 625, "LT-101", "RAW WATER TANK LEVEL")
    # pumps
    for i, tag in enumerate(("P-101A", "P-101B")):
        cx = 360 + i * 130
        p.draw_circle((cx, 470), 30, color=(0.1, 0.3, 0.55), width=1.4)
        _tag(p, cx - 28, 520, tag, DESCRIPTIONS[tag])
    _line(p, [(260, 380), (330, 380), (330, 470), (330, 470)])
    _line(p, [(390, 470), (390, 380), (760, 380)])
    _tag(p, 470, 360, "FT-101", DESCRIPTIONS["FT-101"])
    _tag(p, 600, 340, "PT-101", DESCRIPTIONS["PT-101"])
    _instrument_bubble(p, 640, 300, "PT", "101")
    _tag(p, 470, 300, "PI-101", DESCRIPTIONS["PI-101"])
    _instrument_bubble(p, 500, 260, "PI", "101")
    _tag(p, 300, 560, "ST-101", DESCRIPTIONS["ST-101"])
    p.draw_rect(pymupdf.Rect(300, 540, 330, 580), color=(0.1, 0.3, 0.55), width=1)
    _tag(p, 700, 430, "FV-101", "PUMP DISCHARGE ISOLATION VALVE")
    p.insert_text((560, 700), "4\"-WT-1001-A1A", fontsize=8, fontname="helv", color=(0.2, 0.2, 0.2))
    _tag(p, 830, 560, "NRV-101", "PUMP NON-RETURN VALVE")

    # ---------- Page 2: Filtration ----------
    p = doc.new_page(width=W, height=H)
    _drawing_frame(p, "FILTRATION SECTION", "WTP-PID-001", "A")
    p.draw_rect(pymupdf.Rect(230, 230, 420, 560), color=(0.1, 0.3, 0.55), width=1.8, fill=(0.82, 0.9, 1.0))
    re = pymupdf.Rect(230, 230, 420, 560)
    p.draw_rect(re, color=(0.1, 0.3, 0.55), width=1.8)
    _tag(p, 245, 290, "FLT-101", DESCRIPTIONS["FLT-101"])
    _tag(p, 300, 330, "DPT-101", DESCRIPTIONS["DPT-101"])
    _instrument_bubble(p, 300, 390, "DPT", "101")
    _tag(p, 500, 300, "FT-102", DESCRIPTIONS["FT-102"])
    _instrument_bubble(p, 540, 340, "FT", "102")
    _tag(p, 560, 260, "PI-102", DESCRIPTIONS["PI-102"])
    _line(p, [(420, 320), (500, 320), (500, 320)])
    _tag(p, 470, 520, "FCV-101", DESCRIPTIONS["FCV-101"])
    p.draw_circle((520, 520), 18, color=(0.1, 0.3, 0.55), width=1.4)
    p.draw_line((520, 538), (520, 560), color=(0.1, 0.3, 0.55), width=1.4)
    _tag(p, 620, 520, "FV-102", DESCRIPTIONS["FV-102"])
    _line(p, [(300, 560), (900, 560)])
    p.insert_text((640, 600), "6\"-WT-1002-A1A", fontsize=8, fontname="helv")
    _tag(p, 470, 660, "FCV-101", "FILTER OUTLET FLOW CONTROL")

    # ---------- Page 3: Chemical dosing + treated water ----------
    p = doc.new_page(width=W, height=H)
    _drawing_frame(p, "CHEMICAL DOSING AND TREATED WATER STORAGE", "WTP-PID-001", "A")
    p.draw_rect(pymupdf.Rect(100, 220, 240, 470), color=(0.1, 0.3, 0.55), width=1.6, fill=(0.9, 0.95, 1.0))
    _tag(p, 112, 280, "TK-201", DESCRIPTIONS["TK-201"])
    _tag(p, 112, 360, "LT-201", DESCRIPTIONS["LT-201"])
    _instrument_bubble(p, 180, 520, "LT", "201")
    _tag(p, 300, 420, "DP-201", DESCRIPTIONS["DP-201"])
    _tag(p, 420, 420, "FT-201", DESCRIPTIONS["FT-201"])
    _tag(p, 540, 420, "NRV-201", DESCRIPTIONS["NRV-201"])
    _line(p, [(240, 360), (300, 360), (300, 400)])
    _line(p, [(300, 440), (700, 440)])
    p.draw_rect(pymupdf.Rect(760, 230, 940, 520), color=(0.1, 0.3, 0.55), width=1.6, fill=(0.9, 0.95, 1.0))
    _tag(p, 775, 290, "TK-102", DESCRIPTIONS["TK-102"])
    _tag(p, 775, 360, "LT-102", DESCRIPTIONS["LT-102"])
    _instrument_bubble(p, 850, 570, "LT", "102")
    _tag(p, 640, 560, "P-102", DESCRIPTIONS["P-102"])
    _tag(p, 760, 600, "PT-102", DESCRIPTIONS["PT-102"])
    _tag(p, 900, 600, "FT-103", DESCRIPTIONS["FT-103"])
    _tag(p, 980, 560, "FCV-102", DESCRIPTIONS["FCV-102"])
    p.insert_text((620, 700), "4\"-WT-1003-A1A", fontsize=8, fontname="helv")

    # ---------- Page 4: Instrumentation & automation ----------
    p = doc.new_page(width=W, height=H)
    _drawing_frame(p, "INSTRUMENTATION AND AUTOMATION", "WTP-PID-001", "A")
    panels = [("PLC-001", 140, 240), ("RIO-001", 380, 240), ("HMI-001", 620, 240), ("SCADA-001", 860, 240)]
    for tag, x, y in panels:
        p.draw_rect(pymupdf.Rect(x, y, x + 170, y + 230), color=(0.1, 0.3, 0.55), width=1.4, fill=(0.94, 0.96, 0.99))
        _tag(p, x + 12, y + 30, tag, DESCRIPTIONS[tag])
        for r in range(4):
            p.draw_rect(pymupdf.Rect(x + 12, y + 55 + r * 38, x + 158, y + 85 + r * 38),
                        color=(0.3, 0.35, 0.4), width=0.6)
            p.insert_text((x + 18, y + 74 + r * 38), f"IO-{tag.split('-')[0]}-{r+1:02d}  AI 4-20mA",
                          fontsize=6.2, fontname="helv")
    p.insert_text((140, 540), "ANALOG INPUTS: PT-101, FT-101, DPT-101, LT-201, PT-102",
                  fontsize=8, fontname="helv")
    p.insert_text((140, 560), "ANALOG OUTPUTS: FCV-101, FCV-102, DP-201",
                  fontsize=8, fontname="helv")
    p.insert_text((140, 580), "DIGITAL INPUTS: P-101A RUN, P-101B RUN, P-102 RUN",
                  fontsize=8, fontname="helv")

    _finalize(
        doc,
        path,
        "WTP-PID-001 Revision A - Raw Water Intake, Filtration, Chemical Dosing",
        "Synthetic demonstration P&ID set, WTP-001, Revision A",
    )


def build_revision_b(path: Path) -> None:
    """Revision B changes:
    - FV-102 description changed (manual isolation -> bypass control valve)
    - PT-101 duplicated on page 1 (duplicate-tag audit finding)
    - FCV-101 appears twice with mismatched description (description mismatch)
    - New tag AIT-101 added on page 3 (added tag)
    - NRV-201 removed on page 3 (removed tag)
    """
    doc = pymupdf.open()
    # Page 1
    p = doc.new_page(width=W, height=H)
    _drawing_frame(p, "RAW WATER INTAKE AND PUMPING", "WTP-PID-001", "B")
    p.draw_rect(pymupdf.Rect(120, 250, 260, 520), color=(0.1, 0.3, 0.55), width=1.6, fill=(0.85, 0.92, 1.0))
    _tag(p, 128, 300, "TK-101", DESCRIPTIONS["TK-101"])
    for i, tag in enumerate(("P-101A", "P-101B")):
        cx = 360 + i * 130
        p.draw_circle((cx, 470), 30, color=(0.1, 0.3, 0.55), width=1.4)
        _tag(p, cx - 28, 520, tag, DESCRIPTIONS[tag])
    _tag(p, 470, 360, "FT-101", DESCRIPTIONS["FT-101"])
    _tag(p, 600, 340, "PT-101", DESCRIPTIONS["PT-101"])
    _tag(p, 600, 700, "PT-101", "RAW WATER DISCHARGE PRESSURE")
    _tag(p, 830, 560, "NRV-101", "PUMP NON-RETURN VALVE")

    # Page 2 with changed FV-102 description and duplicate FCV-101 mismatch
    p = doc.new_page(width=W, height=H)
    _drawing_frame(p, "FILTRATION SECTION", "WTP-PID-001", "B")
    p.draw_rect(pymupdf.Rect(230, 230, 420, 560), color=(0.1, 0.3, 0.55), width=1.8, fill=(0.82, 0.9, 1.0))
    _tag(p, 245, 290, "FLT-101", DESCRIPTIONS["FLT-101"])
    _tag(p, 300, 330, "DPT-101", DESCRIPTIONS["DPT-101"])
    _tag(p, 500, 300, "FT-102", DESCRIPTIONS["FT-102"])
    _tag(p, 470, 520, "FCV-101", DESCRIPTIONS["FCV-101"])
    _tag(p, 470, 660, "FCV-101", "FILTER OUTLET FLOW CONTROL")
    _tag(p, 620, 520, "FV-102", "FILTER BYPASS CONTROL VALVE")

    # Page 3 with added AIT-101 and removed NRV-201
    p = doc.new_page(width=W, height=H)
    _drawing_frame(p, "CHEMICAL DOSING AND TREATED WATER STORAGE", "WTP-PID-001", "B")
    p.draw_rect(pymupdf.Rect(100, 220, 240, 470), color=(0.1, 0.3, 0.55), width=1.6, fill=(0.9, 0.95, 1.0))
    _tag(p, 112, 280, "TK-201", DESCRIPTIONS["TK-201"])
    _tag(p, 112, 360, "LT-201", DESCRIPTIONS["LT-201"])
    _tag(p, 300, 420, "DP-201", DESCRIPTIONS["DP-201"])
    _tag(p, 420, 420, "FT-201", DESCRIPTIONS["FT-201"])
    _tag(p, 520, 300, "AIT-101", "TREATED WATER PH ANALYZER")
    p.draw_rect(pymupdf.Rect(760, 230, 940, 520), color=(0.1, 0.3, 0.55), width=1.6, fill=(0.9, 0.95, 1.0))
    _tag(p, 775, 290, "TK-102", DESCRIPTIONS["TK-102"])
    _tag(p, 775, 360, "LT-102", DESCRIPTIONS["LT-102"])
    _tag(p, 640, 560, "P-102", DESCRIPTIONS["P-102"])
    _tag(p, 760, 600, "PT-102", DESCRIPTIONS["PT-102"])
    _tag(p, 900, 600, "FT-103", DESCRIPTIONS["FT-103"])
    _tag(p, 980, 560, "FCV-102", DESCRIPTIONS["FCV-102"])

    _finalize(
        doc,
        path,
        "WTP-PID-001 Revision B - Raw Water Intake, Filtration, Chemical Dosing",
        "Synthetic demonstration P&ID set, WTP-001, Revision B (revised scope)",
    )


def build_ga(path: Path) -> None:
    doc = pymupdf.open()
    p = doc.new_page(width=W, height=H)
    _drawing_frame(p, "GENERAL ARRANGEMENT - PLANT LAYOUT", "WTP-GA-001", "A")
    zones = [
        ("ZONE 01 RAW WATER INTAKE", 60, 150, 330, 360),
        ("ZONE 02 FILTRATION", 360, 150, 620, 360),
        ("ZONE 03 CHEMICAL DOSING", 650, 150, 900, 360),
        ("ZONE 04 TREATED WATER", 60, 400, 330, 600),
        ("ZONE 05 INSTRUMENTATION", 360, 400, 620, 600),
        ("ZONE 06 INFRASTRUCTURE", 650, 400, 900, 600),
    ]
    for label, x0, y0, x1, y1 in zones:
        p.draw_rect(pymupdf.Rect(x0, y0, x1, y1), color=(0.2, 0.3, 0.45), width=1, fill=(0.96, 0.97, 0.98))
        p.insert_text((x0 + 8, y0 + 22), label, fontsize=9, fontname="hebo", color=(0.1, 0.2, 0.35))
    p.insert_text((60, 760), "SYNTHETIC GENERAL ARRANGEMENT - NOT FOR CONSTRUCTION",
                  fontsize=9, fontname="hebo", color=(0.7, 0.1, 0.1))
    _finalize(
        doc,
        path,
        "WTP-GA-001 General Arrangement - Plant Layout",
        "Synthetic demonstration general arrangement / plot plan, WTP-001",
    )


def generate_all(base: Path) -> dict[str, Path]:
    pid_dir = base / "pid-drawings"
    ga_dir = base / "general-arrangement"
    pid_dir.mkdir(parents=True, exist_ok=True)
    ga_dir.mkdir(parents=True, exist_ok=True)
    a = pid_dir / "WTP-PID-001_RevA.pdf"
    b = pid_dir / "WTP-PID-001_RevB.pdf"
    ga = ga_dir / "WTP-GA-001.pdf"
    build_revision_a(a)
    build_revision_b(b)
    build_ga(ga)
    return {"rev_a": a, "rev_b": b, "ga": ga}


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[4] / "sample-data"
    print(generate_all(root))
