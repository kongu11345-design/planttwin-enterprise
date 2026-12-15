"""Sensor condition and replacement audit for the WTP-001 demonstration twin.

The audit combines two models that already exist in this project:

1. the synthetic five-point *as-found* calibration record for each field device
   (`commissioning.calibration(tag, as_found=True)`), comparing the worst
   measured error against the instrument's own accuracy tolerance; and
2. a deterministic *simulated* install year derived from the tag, compared with
   a nominal service life by instrument class, so an ageing device can be
   flagged even while its calibration still passes.

Document / register findings already seeded for the project (duplicate tags,
missing register entry, unmapped 3D object, description mismatch) are attached
to the matching instrument as `record_issues`; they are data-quality defects,
not calibration failures.

HONESTY: every number produced here is synthetic demonstration data. The
install years are a deterministic stand-in for an asset register that this
demo does not have, and the calibration records are explicitly labelled
"not a traceable certificate". Nothing in this module reads a real sensor or
a real maintenance history.

Decision rules (documented so the operator can challenge them):

    replace          as-found error > tolerance AND > 2 x tolerance
                     (trimming cannot reliably bring the device back to spec)
    recalibrate      as-found error > tolerance (within 2 x tolerance)
    plan_replacement error within tolerance, but simulated age exceeds the
                     nominal service life for that instrument class
    ok               in tolerance and inside service life
"""
from __future__ import annotations

from . import commissioning
from .instruments import INSTRUMENTS, Instrument

AUDIT_YEAR = 2026
REPLACE_RATIO = 2.0

# Instrument classes that measure or position the process. Controllers, pumps,
# vessels and equipment rows are not "sensors" and are deliberately excluded
# from this audit (the commissioning acceptance suite covers them instead).
SENSOR_KINDS = ("transmitter", "gauge", "analyser", "valve")

# Illustrative service life by class (simulated asset register).
SERVICE_LIFE_YEARS = {
    "transmitter": 10,
    "analyser": 8,
    "gauge": 8,
    "valve": 12,
}

STATUS_ORDER = {"replace": 0, "recalibrate": 1, "plan_replacement": 2, "ok": 3}
STATUS_LABEL = {
    "replace": "Replace now",
    "recalibrate": "Recalibrate",
    "plan_replacement": "Plan replacement",
    "ok": "OK",
}
STATUS_TONE = {
    "replace": "critical",
    "recalibrate": "medium",
    "plan_replacement": "high",
    "ok": "low",
}


def _simulated_install_year(tag: str) -> int:
    """Stable synthetic vintage in 2012..2024 so the demo can show ageing.

    Not nameplate data — see the module docstring.
    """
    h = sum(ord(ch) * (i + 1) for i, ch in enumerate(tag))
    return 2012 + (h % 13)


def _span(inst: Instrument) -> str:
    return f"{inst.range_min:g}-{inst.range_max:g} {inst.unit}"


def _replacement_item(inst: Instrument) -> str:
    """One-line purchasing description of the item that would be exchanged."""
    if inst.kind == "gauge":
        return (f"{inst.name} — local {inst.variable} gauge, {_span(inst)}, "
                f"{inst.accuracy_pct:g} % span accuracy, mounted {inst.location.lower()}")
    if inst.kind == "valve":
        return (f"{inst.name} — {inst.signal} positioner/actuator assembly, {_span(inst)}, "
                f"±{inst.accuracy_pct:g} % span position feedback, loop {inst.loop or 'none'}")
    if inst.kind == "analyser":
        return (f"{inst.name} — {inst.signal}, {_span(inst)}, "
                f"±{inst.accuracy_pct:g} % span, {inst.location}")
    return (f"{inst.name} — {inst.signal}, {_span(inst)}, "
            f"±{inst.accuracy_pct:g} % span, loop {inst.loop or 'none'}")


def _action(inst: Instrument, status: str, err: float, tol: float, ratio: float,
            age: int, life: int) -> str:
    if status == "replace":
        return (f"Replace {inst.tag} now: as-found error {err:.2f} % of span is "
                f"{ratio:.1f}x the ±{tol:.2f} % tolerance — zero/span trim is outside "
                f"what the device can hold. Fit the replacement and re-run the "
                f"five-point calibration.")
    if status == "recalibrate":
        return (f"Recalibrate zero and span on {inst.tag}: as-found error {err:.2f} % "
                f"vs ±{tol:.2f} % tolerance ({ratio:.1f}x). Trim, record as-left and "
                f"re-check the loop.")
    if status == "plan_replacement":
        return (f"Calibration is in tolerance ({err:.2f} % vs ±{tol:.2f} %), but the "
                f"simulated service age is {age} y against a {life} y nominal life. "
                f"Add {inst.tag} to the next shutdown replacement list.")
    return f"In tolerance ({err:.2f} % vs ±{tol:.2f} %) and inside the simulated service life."


def assess(inst: Instrument, findings: list[dict] | None = None) -> dict:
    """Condition verdict for a single instrument."""
    cal = commissioning.calibration(inst.tag, as_found=True)
    err = float(cal["max_error_pct_span"])
    tol = float(cal["tolerance_pct_span"])
    ratio = round(err / tol, 2) if tol else 0.0
    install_year = _simulated_install_year(inst.tag)
    age = AUDIT_YEAR - install_year
    life = SERVICE_LIFE_YEARS.get(inst.kind, 10)
    past_life = age > life

    if err > tol and ratio >= REPLACE_RATIO:
        status = "replace"
    elif err > tol:
        status = "recalibrate"
    elif past_life:
        status = "plan_replacement"
    else:
        status = "ok"

    issues = list(findings or [])
    return {
        "tag": inst.tag,
        "name": inst.name,
        "kind": inst.kind,
        "variable": inst.variable,
        "unit": inst.unit,
        "range": [inst.range_min, inst.range_max],
        "signal": inst.signal,
        "plc_channel": inst.plc_channel,
        "loop": inst.loop,
        "zone": inst.zone,
        "location": inst.location,
        "controller": inst.controller,
        "final_element": inst.final_element,
        "accuracy_pct": inst.accuracy_pct,
        "as_found_error_pct": err,
        "tolerance_pct": tol,
        "error_ratio": ratio,
        "calibration_result": cal["result"],
        "calibration_certificate": cal["certificate"],
        "simulated_install_year": install_year,
        "age_years": age,
        "service_life_years": life,
        "past_service_life": past_life,
        "status": status,
        "status_label": STATUS_LABEL[status],
        "severity": STATUS_TONE[status],
        "action": _action(inst, status, err, tol, ratio, age, life),
        "replacement_item": _replacement_item(inst),
        "record_issues": issues,
        "simulated": True,
    }


def audit(findings_by_tag: dict[str, list[dict]] | None = None) -> dict:
    """Full sensor-health audit plus counts and the ready-to-change list."""
    findings_by_tag = findings_by_tag or {}
    items = [
        assess(inst, findings_by_tag.get(inst.tag))
        for inst in INSTRUMENTS.values()
        if inst.kind in SENSOR_KINDS
    ]
    items.sort(key=lambda r: (STATUS_ORDER[r["status"]], -r["error_ratio"], r["tag"]))

    summary = {key: 0 for key in STATUS_ORDER}
    record_items = 0
    record_rows = 0
    for it in items:
        summary[it["status"]] += 1
        if it["record_issues"]:
            record_items += 1
            record_rows += len(it["record_issues"])
    summary["total"] = len(items)
    summary["with_record_issues"] = record_items
    summary["record_issue_rows"] = record_rows

    return {
        "audit_year": AUDIT_YEAR,
        "replace_ratio": REPLACE_RATIO,
        "simulated": True,
        "note": ("Synthetic condition audit: as-found errors come from the simulated "
                 "five-point calibration model and the vintage is a deterministic "
                 "stand-in for an asset register. Not real sensor history."),
        "rules": {
            "replace": "as-found error > tolerance and > 2x tolerance",
            "recalibrate": "as-found error > tolerance (within 2x)",
            "plan_replacement": "in tolerance but simulated age > service life",
            "ok": "in tolerance and inside service life",
        },
        "service_life_years": SERVICE_LIFE_YEARS,
        "summary": summary,
        "items": items,
    }
