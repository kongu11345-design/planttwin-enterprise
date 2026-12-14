# PlantTwin Enterprise — System Architecture

**Product:** PlantTwin Enterprise — P&ID Intelligence 3.0
**Reference facility:** WTP-001 Industrial Water Treatment Demonstration Plant (synthetic)
**Status:** Working application, synthetic dataset, virtual commissioning environment.

---

## 1. Purpose

PlantTwin turns engineering drawings into a traceable digital plant. The product
answers a narrow, high-value question continuously:

> For this tag, what do we know, where did that knowledge come from, and is it
> consistent everywhere it appears?

Every answer is produced from a stored record with page, bounding box and
confidence attached. Nothing is asserted that the system cannot point at.

Version 3.0 extends the same discipline to the process itself: the four process
variables, four PID loops, the PLC channel image and every commissioning record
are computed from one instrument table, so a range change propagates to the
signal scaling, the alarm limit, the calibration certificate and the 3D readout
in the same edit.

---

## 2. Layers

```
┌──────────────────────────────────────────────────────────────────────┐
│  Presentation — React 19 + TypeScript + Vite + React Three Fiber     │
│  24 routes · black/light theme tokens · R3F 3D twin + simulator ·    │
│  P&ID overlay · registers · thread · PID lab · alarm centre ·        │
│  commissioning studio · virtual PLC · calibration · reports · ops    │
└───────────────────────────┬──────────────────────────────────────────┘
                            │ JSON over /api
┌───────────────────────────▼──────────────────────────────────────────┐
│  API — FastAPI + Pydantic v2                                        │
│  routers: health projects drawings registers thread agents audit     │
│           revisions simulation reports ops catalog twin              │
│  middleware: request id · structured log · latency percentiles       │
└───────────────────────────┬──────────────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────────────┐
│  Domain engines                                                     │
│  document_engine (text/OCR extraction, ISA-5.1 rules, PDF generation)│
│  agents (7 deterministic agents + optional LLM explanation)          │
│  twin/instruments (one table: range, units, PLC channel, calibration)│
│  twin/pid (positional PID, anti-windup, step metrics)                │
│  twin/process (4 coupled variables, 4 loops, 15 scenarios)           │
│  twin/plc (racks, channels, expression engine, sequences, C&E)       │
│  twin/commissioning (loop check, stroke, pump, acceptance, punch)    │
│  twin/library (22 instrument types + tag→type map)                   │
│  reporting (PDF / XLSX / PPTX from live records)                     │
│  catalog (verified manufacturer reference data)                      │
└───────────────────────────┬──────────────────────────────────────────┘
                            │ SQLAlchemy 2.x ORM
┌───────────────────────────▼──────────────────────────────────────────┐
│  Persistence — SQLite (dev) / PostgreSQL (prod)                     │
│  20 tables; the digital thread is stored, not recomputed on demand   │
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
                        equipment_id ╱    │   │    ╲ manufacturer_product_id
                                     ▼     │   │     ▼
                            Equipment(3D)  │   │  CatalogProduct (verified family)
                                           │   ▼
                                           │  Finding (audit)
                                           ▼
                                    RevisionChange

Tag ──> TwinInstrument ──> PLC channel ──> Control loop ──> Commissioning test
                                                    │
                                                    ▼
                                            CalibrationRecord
```

The v3 twin layer is a *projection* of the same `Tag` rows, not a second
register: `twin/instruments.py` holds the range, unit, PLC channel, signal type
and calibration interval, and the PLC scaling, alarm limits, loop SP ranges, 3D
readouts and calibration test points all read from it.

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

### Fault investigation

`investigate()` in `twin/process.py` is deterministic: it reads the run's own
snapshot (PV, SP, CO, saturation state, actuator position, trend) and emits
ranked candidates with the evidence that produced them, tagged with the
scenario that generated the run. The LLM, when present, explains those
candidates; it cannot invent a sensor value or a fault that the model did not
produce.

---

## 7. Process simulation

A lumped-parameter water-treatment model, integrated at a configurable 1 s
step, holding four coupled variables:

```
pump curve   Q² = (8.5·speed²·health − 0.5) / (0.0008 + R)
             R  = pipe(0.0002·mult) + 0.0004/(pos/100)² + 0.0003 + 0.0012·filter_dp
split        q_process = q_pump · (1 − 0.45·pcv/100)
tank         dV/dt = Qin − Qout        (8 m shell, 400 m³)
filter       dP/dt ∝ q · 2.2e-6
thermal      C·dT/dt = UA·(t_hot − T) − ambient loss,  UA_MAX = 60 kW/K
pressure     p = f(pump head, line, valve and filter losses)
```

Each variable drives a PID loop, and each loop's output is a physical actuator
in the next variable's equation — the coupling is the model, not a decoration:

| Loop | PV source | Final element | Coupling |
|---|---|---|---|
| FIC-101 | FT-101 | FCV-101 | valve position → `R` → flow |
| LIC-101 | LT-101 | LCV-101 | outlet valve → `Qout` → level |
| TIC-101 | TT-101 | TCV-101 | bypass ratio → HX duty → temperature |
| PIC-101 | PT-101 | PCV-101 | recirculation → split → pressure |

`_prime()` runs 600 steps with the fault schedule suppressed, then clears time,
faults, counters, alarms and history, so every scenario starts from the same
documented operating point instead of a transient.

Every response carries `simulated: true`, a run id (`SIM-XXXXXXXX`) and a note.
The engine issues no commands; it advances a mathematical state vector and
reports alarms with equipment attribution, hysteresis and first-out ordering.

**Scenario library:** `normal`, `fcv_stuck`, `pump_trip`, `high_level`,
`low_level`, `pipe_blocked`, `pt_drift`, `pressure_rise`, `tcv_fail`,
`cooling_loss`, `ft_disconnect`, `filter_dp_rise`, `dosing_low`, `lt_stuck`,
`pump_decay`.

**Alarms** are raised by the model with hysteresis and a first-out sequence;
`SIG-101`/`SIG-102` cover signal loss and `DEV-{loop}` covers an output
saturated with PV off setpoint, which is how a stuck valve is distinguished from
a tuning problem.

---

## 8. Virtual commissioning

| Module | File | Contract |
|---|---|---|
| Instruments | `twin/instruments.py` | one row per instrument: range, unit, PLC channel, signal, calibration interval |
| PID | `twin/pid.py` | positional form, anti-windup, output clamp, step metrics |
| Process | `twin/process.py` | four variables, four loops, faults, alarms, investigation |
| PLC | `twin/plc.py` | racks, channels, 0..27648 raw, expression engine, sequences, C&E |
| Commissioning | `twin/commissioning.py` | loop check, stroke, pump, acceptance, punch list, workflow |
| Library | `twin/library.py` | 22 instrument types, tag→type map, attribution |

The PLC expression engine parses a small but real grammar (`AND`, `OR`, `NOT`,
edge operators, `TON`/`TOF`, counters, comparisons, scaling). A block that fails
to parse is reported as `ExprError` against that block and its output is
de-energised — the engine reports the fault rather than guessing a value.

The acceptance suite executes each criterion against the live model and records
expected, actual and evidence. Per-loop tolerances carry a `max_remaining`
fraction (FIC 0.15, LIC 0.60, TIC 0.40, PIC 0.40) because the 400 m³ tank is
residence-time limited; the suite is **16/16 PASS** as executed, and every
record is labelled a virtual commissioning record.

---

## 9. Reporting

| Format | Library | Content |
|---|---|---|
| PDF | ReportLab | cover, project, registers, findings, coverage, recommendations |
| XLSX | openpyxl | 9 worksheets built from live rows |
| PPTX | python-pptx | 12-slide editable deck |

Reports are generated on demand, written to `REPORT_DIR`, served from
`/api/reports/{filename}`. Every report carries the synthetic-data notice and a
"decision-support only" statement.

---

## 10. Theme system

One token set drives the whole application. `index.css` declares the dark and
light palettes as CSS custom properties under `:root[data-theme="dark"]` and
`:root[data-theme="light"]`; Tailwind colours are remapped to
`rgb(var(--...))` so every utility class, chart, table, modal and tooltip
follows the active theme. The preference persists in `localStorage` under
`pt_theme` and is applied to `<html>` before first paint.

Dark is the default. There is no blue in either palette.

---

## 11. Deployment topology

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

## 12. What this system is not

- It is not a safety instrumented system and does not certify safety.
- It is not connected to a live PLC, DCS or SCADA system, and no OPC-UA, Modbus,
  EtherNet/IP or MQTT connector exists in this build.
- It does not perform or claim a witnessed FAT or SAT. Acceptance results are
  computed by the model and labelled virtual.
- It does not claim to have trained on the operator's drawings.
- It does not assert equipment specifications beyond the verified catalogue
  fields, which cite their verification status.
- It does not invent uptime, latency, savings, carbon or performance figures.
  Every number on the Operations page is measured in-process.
