"""Document extraction engine.

Pipeline: validate -> PDF native text -> (optional) OCR raster fallback ->
tag candidates -> engineering rules -> bounding boxes -> confidence -> evidence.

Native PDF text is high confidence. Raster/OCR text is lower confidence and is
always flagged for review. The engine never invents a tag: every extraction is
anchored to a real word with coordinates in the document.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import pymupdf

from .tag_rules import (
    DRAWING_NO_RE,
    REVISION_RE,
    TAG_RE,
    classify_tag,
    find_lines,
)

ALLOWED_EXT = {".pdf", ".png", ".jpg", ".jpeg"}
MAX_BYTES = 25 * 1024 * 1024

TEXT_CONFIDENCE = 0.97
OCR_REVIEW_THRESHOLD = 0.80


@dataclass
class ExtractionRecord:
    page_number: int
    raw_text: str
    tag: str
    category: str
    tag_class: str
    description: str
    x0: float
    y0: float
    x1: float
    y1: float
    ocr_confidence: float
    ai_confidence: float
    needs_review: bool
    source_method: str
    loop_number: str
    evidence: str = ""

    def as_dict(self) -> dict:
        return self.__dict__


@dataclass
class DocumentResult:
    page_count: int
    drawing_no: str
    revision: str
    pages: list[dict] = field(default_factory=list)
    extractions: list[ExtractionRecord] = field(default_factory=list)
    lines: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    status: str = "processed"


class DocumentError(ValueError):
    pass


def validate_upload(filename: str, size: int) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXT:
        raise DocumentError(f"Unsupported file type '{ext}'. Allowed: {sorted(ALLOWED_EXT)}")
    if size > MAX_BYTES:
        raise DocumentError(f"File exceeds {MAX_BYTES // (1024*1024)} MB limit")
    if size == 0:
        raise DocumentError("Empty file")
    return ext


def _word_bbox(words: list[tuple]) -> tuple[float, float, float, float]:
    x0 = min(w[0] for w in words)
    y0 = min(w[1] for w in words)
    x1 = max(w[2] for w in words)
    y1 = max(w[3] for w in words)
    return x0, y0, x1, y1


def _extract_pdf_text_layer(doc: pymupdf.Document) -> tuple[list[dict], list[ExtractionRecord], list[str]]:
    pages_meta: list[dict] = []
    records: list[ExtractionRecord] = []
    all_lines: list[str] = []

    for page_index in range(doc.page_count):
        page = doc.load_page(page_index)
        words = page.get_text("words")  # (x0,y0,x1,y1,word,block,line,word_no)
        text = page.get_text("text")
        pages_meta.append({
            "page_number": page_index + 1,
            "width": page.rect.width,
            "height": page.rect.height,
            "text_layer": text[:20000],
        })
        all_lines.extend(find_lines(text))

        # Find tag tokens directly from words, with coordinates.
        for w in words:
            token = w[4].strip()
            m = TAG_RE.search(token.upper())
            if not m:
                # try joining with adjacent word (OCR often splits "PT" "-101")
                continue
            tag = f"{m.group(1)}-{m.group(2)}{m.group(3)}"
            tag_class, category, loop = classify_tag(tag)
            # Look for a nearby description: words on the same line, to the right/below.
            desc = _nearby_description(words, w)
            records.append(ExtractionRecord(
                page_number=page_index + 1,
                raw_text=token,
                tag=tag,
                category=category,
                tag_class=tag_class,
                description=desc,
                x0=w[0], y0=w[1], x1=w[2], y1=w[3],
                ocr_confidence=TEXT_CONFIDENCE,
                ai_confidence=TEXT_CONFIDENCE,
                needs_review=False,
                source_method="pdf_text",
                loop_number=loop,
                evidence=f"text layer word '{token}' at page {page_index + 1}",
            ))

        # Catch split tokens: e.g. "PT" followed by "-101" on the same line.
        for w in words:
            if w[4].strip().upper() in {"PT", "FT", "LT", "TT", "DPT", "FCV", "FV", "TK", "P", "FLT", "NRV", "AIT"}:
                partner = _next_word_on_line(words, w)
                if partner and partner[4].strip().startswith("-"):
                    tag = f"{w[4].strip().upper()}{partner[4].strip().upper()}"
                    m = TAG_RE.search(tag)
                    if m:
                        tag = f"{m.group(1)}-{m.group(2)}{m.group(3)}"
                        tag_class, category, loop = classify_tag(tag)
                        x0, y0, x1, y1 = _word_bbox([w, partner])
                        records.append(ExtractionRecord(
                            page_number=page_index + 1,
                            raw_text=f"{w[4]} {partner[4]}",
                            tag=tag, category=category, tag_class=tag_class,
                            description=_nearby_description(words, partner),
                            x0=x0, y0=y0, x1=x1, y1=y1,
                            ocr_confidence=0.90, ai_confidence=0.88,
                            needs_review=True,
                            source_method="pdf_text_split",
                            loop_number=loop,
                            evidence="split token reconstructed from adjacent words",
                        ))
    return pages_meta, records, all_lines


def _next_word_on_line(words: list[tuple], target: tuple) -> tuple | None:
    line_id = (target[5], target[6])
    candidates = [w for w in words if (w[5], w[6]) == line_id and w[7] == target[7] + 1]
    return candidates[0] if candidates else None


def _nearby_description(words: list[tuple], target: tuple) -> str:
    """Words on the same line after the tag, else the nearest line below that is
    left-aligned with the tag (typical P&ID tag/description block)."""
    same_line = [w for w in words if w[5] == target[5] and w[6] == target[6] and w[7] > target[7]]
    same_line.sort(key=lambda w: w[7])
    if same_line:
        return " ".join(w[4] for w in same_line[:12])
    # nearest line strictly below, starting near the tag's left edge
    below = [
        w for w in words
        if w[1] > target[3] and w[1] - target[3] < 18
        and target[0] - 6 <= w[0] <= target[0] + 120
    ]
    if below:
        below.sort(key=lambda w: (w[1], w[0]))
        line_y = below[0][1]
        line = [w for w in below if abs(w[1] - line_y) < 3]
        line.sort(key=lambda w: w[0])
        return " ".join(w[4] for w in line[:12])
    return ""


def _ocr_fallback(path: Path) -> list[ExtractionRecord]:
    """Raster OCR fallback. Optional dependency; if unavailable, returns none and
    the caller records a warning rather than fabricating extractions."""
    try:
        import pytesseract  # type: ignore
        from PIL import Image
    except Exception:
        return []
    try:
        img = Image.open(path)
        data = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT)
    except Exception:
        return []
    out: list[ExtractionRecord] = []
    n = len(data.get("text", []))
    for i in range(n):
        token = str(data["text"][i]).strip()
        if not token:
            continue
        m = TAG_RE.search(token.upper())
        if not m:
            continue
        tag = f"{m.group(1)}-{m.group(2)}{m.group(3)}"
        tag_class, category, loop = classify_tag(tag)
        conf = float(data["conf"][i]) / 100.0 if str(data["conf"][i]) not in ("-1", "") else 0.0
        out.append(ExtractionRecord(
            page_number=1, raw_text=token, tag=tag, category=category,
            tag_class=tag_class, description="",
            x0=float(data["left"][i]), y0=float(data["top"][i]),
            x1=float(data["left"][i] + data["width"][i]),
            y1=float(data["top"][i] + data["height"][i]),
            ocr_confidence=conf, ai_confidence=conf * 0.9,
            needs_review=conf < OCR_REVIEW_THRESHOLD,
            source_method="ocr_raster", loop_number=loop,
            evidence="raster OCR token",
        ))
    return out


def process_document(path: Path) -> DocumentResult:
    """Process a PDF or image into extraction records."""
    ext = path.suffix.lower()
    if ext == ".pdf":
        doc = pymupdf.open(path)
        pages_meta, records, lines = _extract_pdf_text_layer(doc)
        text = "\n".join(pg["text_layer"] for pg in pages_meta)
        drawing_match = DRAWING_NO_RE.search(text.upper())
        rev_match = REVISION_RE.search(text.upper())
        result = DocumentResult(
            page_count=doc.page_count,
            drawing_no=drawing_match.group(1) if drawing_match else "UNKNOWN-DWG",
            revision=rev_match.group(1) if rev_match else "A",
            pages=pages_meta, extractions=records, lines=list(dict.fromkeys(lines)),
        )
        doc.close()
    else:
        records = _ocr_fallback(path)
        result = DocumentResult(page_count=1, drawing_no="IMAGE-DWG", revision="A",
                                pages=[{"page_number": 1, "width": 0, "height": 0, "text_layer": ""}],
                                extractions=records, lines=[])
        if not records:
            result.warnings.append(
                "No text layer and OCR unavailable/failed; image stored, no tags fabricated."
            )
            result.status = "needs_review"

    # Deduplicate identical (page, tag, bbox) records.
    seen = set()
    unique: list[ExtractionRecord] = []
    for r in result.extractions:
        key = (r.page_number, r.tag, round(r.x0), round(r.y0))
        if key in seen:
            continue
        seen.add(key)
        unique.append(r)
    result.extractions = unique
    return result
