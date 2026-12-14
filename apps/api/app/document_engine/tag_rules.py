"""ISA-5.1 style engineering tag rules.

Prefix letters encode instrument/equipment function. Numbers are loop numbers.
A trailing letter is a suffix (e.g. A/B for duplicated pumps). The rules are
configurable and deterministic — this is the exact-validation layer that runs
before any AI interpretation.
"""
from __future__ import annotations

import re

# First letter -> measured/initiating variable; subsequent letters -> function.
INSTRUMENT_PREFIXES: dict[str, str] = {
    "PT": "Pressure Transmitter",
    "PI": "Pressure Indicator",
    "PIC": "Pressure Indicating Controller",
    "DPT": "Differential Pressure Transmitter",
    "PDI": "Differential Pressure Indicator",
    "FT": "Flow Transmitter",
    "FI": "Flow Indicator",
    "FIC": "Flow Indicating Controller",
    "FCV": "Flow Control Valve",
    "FV": "Flow Valve",
    "LT": "Level Transmitter",
    "LI": "Level Indicator",
    "LIC": "Level Indicating Controller",
    "TT": "Temperature Transmitter",
    "TI": "Temperature Indicator",
    "TIC": "Temperature Indicating Controller",
    "AIT": "Analyzer Transmitter",
    "AI": "Analyzer Indicator",
    "AT": "Analyzer Transmitter",
}

EQUIPMENT_PREFIXES: dict[str, str] = {
    "TK": "Tank",
    "P": "Pump",
    "FLT": "Filter Vessel",
    "ST": "Strainer",
    "NRV": "Non-Return Valve",
    "PLC": "Programmable Logic Controller",
    "RIO": "Remote I/O Cabinet",
    "HMI": "Human Machine Interface",
    "SCADA": "SCADA Workstation",
    "SW": "Network Switch",
    "JB": "Junction Box",
    "PR": "Pipe Rack",
}

ALL_PREFIXES = {**INSTRUMENT_PREFIXES, **EQUIPMENT_PREFIXES}

# Longest prefixes first so FLT matches before F, DPT before P, etc.
_PREFIX_ALTERNATION = "|".join(sorted(ALL_PREFIXES, key=len, reverse=True))

# A tag: prefix letters, hyphen, 2-4 digit loop, optional single suffix letter.
TAG_RE = re.compile(
    rf"\b({_PREFIX_ALTERNATION})-(\d{{2,4}})([A-Z]{{0,2}})\b"
)

# Pipeline numbers: e.g. 6"-WT-1001-A1A or WT-1001
LINE_RE = re.compile(r'\b(\d{1,2}"?-)?([A-Z]{2,4})-(\d{3,5})(-[A-Z0-9]{1,4})?\b')

DRAWING_NO_RE = re.compile(r"\b([A-Z]{2,4}-[A-Z]{2,4}-\d{3,5}(?:-\d{2})?)\b")
REVISION_RE = re.compile(r"\bREV(?:ISION)?[\s:.\-]*([A-Z0-9]{1,3})\b", re.IGNORECASE)


def classify_tag(tag: str) -> tuple[str, str, str]:
    """Return (tag_class, category, loop_number) for a candidate tag."""
    m = TAG_RE.search(tag.upper())
    if not m:
        return ("unknown", "Unclassified", "")
    prefix, loop, suffix = m.group(1), m.group(2), m.group(3)
    full = f"{prefix}-{loop}{suffix}"
    if prefix in INSTRUMENT_PREFIXES:
        return ("instrument", INSTRUMENT_PREFIXES[prefix], loop)
    if prefix in EQUIPMENT_PREFIXES:
        return ("equipment", EQUIPMENT_PREFIXES[prefix], loop)
    return ("unknown", "Unclassified", loop)


def normalize_tag(raw: str) -> str | None:
    """Normalize OCR noise into a canonical tag, or None if not a tag."""
    cleaned = raw.upper().replace(" ", "").replace("_", "-")
    m = TAG_RE.search(cleaned)
    if not m:
        return None
    return f"{m.group(1)}-{m.group(2)}{m.group(3)}"


def find_tags(text: str) -> list[str]:
    return [f"{m.group(1)}-{m.group(2)}{m.group(3)}" for m in TAG_RE.finditer(text.upper())]


def find_lines(text: str) -> list[str]:
    out = []
    for m in LINE_RE.finditer(text.upper()):
        size = m.group(1) or ""
        out.append(f"{size}{m.group(2)}-{m.group(3)}{m.group(4) or ''}")
    return out


def tag_regex() -> re.Pattern[str]:
    return TAG_RE
