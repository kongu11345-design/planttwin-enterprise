# Sample Data — WTP-001 Industrial Water Treatment Demonstration Plant

## What is here

This directory is populated at runtime by the API when the database is empty.
The generator lives in `apps/api/app/document_engine/sample_pid.py`.

| File | Pages | Content |
|---|---|---|
| `pid-drawings/WTP-PID-001_RevA.pdf` | 4 | Raw water intake, filtration, chemical dosing, automation schedule |
| `pid-drawings/WTP-PID-001_RevB.pdf` | 3 | Same scope, revised: tags added, removed, one description changed (automation page dropped) |
| `general-arrangement/WTP-GA-001.pdf` | 1 | General arrangement / plot plan |

All three are generated as **real vector PDFs with a genuine text layer**, so
the extraction pipeline performs actual word-level reads with bounding boxes
rather than reading a lookup table. Each page carries a synthetic-data
watermark.

Generation is byte-deterministic: metadata (title, author, subject, keywords,
producer) and the creation/modification timestamps are pinned to
`D:20240101000000Z`, and the PDF is saved with PyMuPDF `reproducible=True`.
Regenerating on any machine reproduces the committed bytes exactly, so the
working tree stays clean after a boot. SHA-256 of the committed files:

| File | SHA-256 (first 16) |
|---|---|
| `pid-drawings/WTP-PID-001_RevA.pdf` | `5bff8b129828ad40` |
| `pid-drawings/WTP-PID-001_RevB.pdf` | `e307292a76cf560e` |
| `general-arrangement/WTP-GA-001.pdf` | `643e3a3895070d12` |

## Zone map

| Zone | Equipment |
|---|---|
| 01 Raw Water Intake | TK-101, P-101A/B, ST-101, PT-101, PI-101, FT-101, NRV-101, FV-101 |
| 02 Filtration | FLT-101, FCV-101, FV-102, FT-102, DPT-101, PI-102 |
| 03 Chemical Dosing | TK-201, LT-201, DP-201, FT-201, NRV-201 |
| 04 Treated Water Storage | TK-102, LT-102, P-102, PT-102, FT-103, FCV-102 |
| 05 Instrumentation | PLC-001, RIO-001, HMI-001, SCADA-001, SW-001, JB-101 |
| 06 Infrastructure | plot plan, cable routes |

## Eight deliberate test cases

These exist so that every audit category is reachable from real extraction
output. None of them is injected directly into the findings table — each is
discovered by reading the drawings.

| # | Case | Where | Expected result |
|---|---|---|---|
| 1 | Duplicate tag | `PT-101` twice on Rev B p1 | `duplicate_tag` (high) |
| 2 | Duplicate + description conflict | `FCV-101` on Rev A/B p1–p2 | `duplicate_tag` + `description_mismatch` |
| 3 | Tag added without register row | `AIT-101` in Rev B only | `missing_register_entry` (high) |
| 4 | Tag removed between revisions | `NRV-201` in A, absent in B | `revision_removed` (high) |
| 5 | Description changed | `FV-102` in Rev B | `changed_description` revision row |
| 6 | Unmapped instrument | `PI-101`, `PI-102` | `unmapped_3d_object` (medium) |
| 7 | No manufacturer reference | register rows without a catalogue link | `missing_manufacturer_reference` (low) |
| 8 | Revision A automation page absent in B | p4 of Rev A | large diff, filtered to process tags in the seed |

## Regenerating

```bash
cd planttwin/apps/api
rm -f data/planttwin.db            # Windows: Remove-Item data\planttwin.db
rm -rf ../../sample-data/*
uvicorn app.main:app --port 8000
```

On startup the app regenerates the PDFs, re-runs extraction, re-seeds the
registers and re-executes the agent workflow.

## Confirm the cases

```bash
curl "http://localhost:8000/api/projects/1/findings" | python -m json.tool
curl "http://localhost:8000/api/projects/1/revisions" | python -m json.tool
curl "http://localhost:8000/api/drawings/2/extractions" | python -m json.tool
```
