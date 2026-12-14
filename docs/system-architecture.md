# PlantTwin Enterprise — System Architecture

**Product:** PlantTwin Enterprise — P&ID Intelligence 2.0
**Reference facility:** WTP-001 Industrial Water Treatment Demonstration Plant (synthetic)
**Status:** Working application, synthetic dataset.

---

## 1. Purpose

PlantTwin turns engineering drawings into a traceable digital plant. The product
answers a narrow, high-value question continuously:

> For this tag, what do we know, where did that knowledge come from, and is it
> consistent everywhere it appears?

Every answer is produced from a stored record with page, bounding box and
confidence attached. Nothing is asserted that the system cannot point at.

---

## 2. Layers

```
┌──────────────────────────────────────────────────────────────────────┐
│  Presentation — React 19 + TypeScript + Vite                        │
│  15 routes · R3F 3D twin · P&ID overlay viewer · registers ·        │
│  thread explorer · agent centre · audit centre · simulator ·        │
│  reports · operations                                               │
└───────────────────────────┬──────────────────────────────────────────┘
                            │ JSON over /api
┌───────────────────────────▼──────────────────────────────────────────┐
│  API — FastAPI + Pydantic v2                                        │
│  routers: health projects drawings registers thread agents audit     │
│           revisions simulation reports ops                          │
│  middleware: request id · structured log · latency percentiles       │
└───────────────────────────┬──────────────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────────────┐
│  Domain engines                                                     │
│  document_engine (text/OCR extraction, ISA-5.1 tag rules, PDF gen)   │
│  agents (7 deterministic agents + optional LLM explanation)          │
│  simulation (lumped-parameter process model, 5 scenarios)            │
│  reporting (PDF / XLSX / PPTX from live records)                     │
│  catalog (verified manufacturer reference data)                      │
└───────────────────────────┬──────────────────────────────────────────┘
                            │ SQLAlchemy 2.x ORM
┌───────────────────────────▼──────────────────────────────────────────┐
│  Persistence — SQLite (dev) / PostgreSQL (prod)                     │
│  12 tables; the digital thread is stored, not recomputed on demand   │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 3. Request path

1. **Browser** requests `/api/...`.
2. **ObservabilityMiddleware** assigns a request id, times the call, records
   status, emits one JSON log line, updates in-process P50/P95 counters.
3. **Router** validates with Pydantic, opens a session, executes ORM queries.
4. **Domain layer** is invoked only where computation is needed (extraction on
   upload, agent workflow on demand, simulation on demand, report generation on
   demand).
5. **Response** is serialized from Pydantic schemas, never from raw ORM objects.

No handler writes to a plant, PLC or SCADA system. The only writable surfaces
are the application database, the upload directory and the report directory.

---

## 4. The digital thread

The thread is the product's core abstraction and it is **persisted**, not
assembled at request time from naming conventions.

```
Drawing ──1:N──> DrawingPage ──1:N──> Extraction (tag, bbox, confidence)
                                          │
                                          │ matched by tag string
                                          ▼
                                       Tag (register record)
                                      ╱   │   │   ╲
                        equipment_id  ╱    │   │    ╲ manufacturer_product_id
                                     ▼     │   │     ▼
                            Equipment(3D)  │   │  CatalogProduct (verified family)
                                           │   ▼
                                     Autonomous?  Finding (audit)
                                           │
                                           ▼
                                    RevisionChange
```

Nodes and edges are emitted by `GET /api/thread/{project_id}/{tag}` as an
explicit graph: `nodes[]` with `kind`, `id`, `label`, `meta`; `edges[]` with
`source`, `target`, `relation`. The frontend renders that graph directly; it
does not infer relationships.

**Mapping coverage** is `mapped_tags / total_tags` computed from
`Tag.equipment_id IS NOT NULL`. It is reported as a measured percentage, never
estimated.

---

## 5. Extraction engine

```
PDF upload
   │
   ├─ validate: extension, MIME, size ≤ MAX_UPLOAD_MB, page count ≤ limit
   ├─ persist drawing metadata + page dimensions
   ├─ native text layer (PyMuPDF words with bbox)
   │     └─ per-word candidate match against ISA-5.1 pattern
   ├─ split-token recovery ("PT" "‑" "101" on one line, joined)
   ├─ optional OCR fallback when a page has no text layer
   │     └─ if the OCR engine is unavailable: zero candidates + explicit
   │        warning. Never a guessed tag.
   └─ confidence assignment
         0.97 native single-token match
         0.90 split-token recovery
         OCR   engine-specific score
   ─> needs_review = confidence < 0.80
```

Each extraction row stores page number, raw text, normalized tag, inferred
class, nearby description, x0/y0/x1/y1, both confidence values, source method
and a corrected flag. Corrections preserve the original values.

---

## 6. Agent workflow

Seven agents, executed in order, each with a deterministic core:

| # | Agent | Deterministic core |
|---|---|---|
| 1 | Document Extraction | counts candidates, review queue, unmapped pages |
| 2 | Tag Classification | ISA-5.1 class/category, unknown-tag list |
| 3 | Equipment Matching | tag → catalogue family match, gap list |
| 4 | Consistency Validation | duplicates, description mismatch, orphan tags |
| 5 | 3D Mapping | mapped/unmapped per zone |
| 6 | Revision Comparison | A→B added/removed/changed |
| 7 | Reporting | package readiness, coverage, open findings |

The LLM layer, when configured, only writes the human-readable `explanation`
text for findings that the deterministic layer already produced. It cannot add
a finding, remove a finding, change a severity or approve a change. With no key
configured the run is deterministic-only and is labelled as such.

---

## 7. Simulation engine

A lumped-parameter water-treatment model with tank mass balance, pump curve
approximation, filter differential pressure accumulation, control valve
positioning and a chemical dosing loop.

Scenarios: `normal`, `valve_stuck`, `transmitter_drift`, `pump_trip`,
`filter_clogging`.

Every response carries `simulated: true` plus a note. The engine issues no
commands; it advances a mathematical state vector and reports alarms with
equipment attribution.

---

## 8. Reporting

| Format | Library | Content |
|---|---|---|
| PDF | ReportLab | cover, project, registers, findings, coverage, recommendations |
| XLSX | openpyxl | 9 worksheets built from live rows |
| PPTX | python-pptx | 12-slide editable deck |

Reports are generated on demand, written to `REPORT_DIR`, served from
`/api/reports/{filename}`. Every report carries the synthetic-data notice and a
"decision-support only" statement.

---

## 9. Deployment topology

```
Local dev      uvicorn :8000  +  vite :5173 (proxy /api → :8000)
Docker Compose api :8000 (python:3.12-slim)  +  web :5173→80 (nginx)
Production     PostgreSQL + containerized API + static web behind TLS
```

Health: `GET /api/health` returns `{status, database, llm_enabled, version}`.
`GET /health` is an unprefixed alias for the same payload, because managed
platforms probe either shape and a probe that omits the prefix must not report
a false negative. The API container defines a Docker HEALTHCHECK against the
versioned route.

---

## 10. What this system is not

- It is not a safety instrumented system and does not certify safety.
- It is not connected to a live PLC, DCS or SCADA system.
- It does not claim to have trained on the operator's drawings.
- It does not assert equipment specifications beyond the verified catalogue
  fields, which cite their verification status.
- It does not invent uptime, latency, savings or performance figures. Every
  number on the Operations page is measured in-process.
