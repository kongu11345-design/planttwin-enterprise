# Engineering Data Model

All tables are SQLAlchemy 2.x declarative models in
`apps/api/app/models.py`. SQLite is used locally; PostgreSQL uses identical
DDL through the same metadata.

---

## 1. Entity map

```
Project 1──N Drawing 1──N DrawingPage
Project 1──N Tag
Project 1──N Equipment
Project 1──N AgentRun
Project 1──N Finding
Project 1──N RevisionChange
Project 1──N SimulationEvent
Project 1──N MetricSample
Project 1──N AuditLog

Drawing 1──N Extraction
Drawing 1──N Finding
Drawing 1──N RevisionChange

DrawingPage 1──N Extraction

Tag N──1 Drawing        (source drawing, nullable)
Tag N──1 Equipment      (3D mapping, nullable = unmapped)
Equipment N──1 Tag      (by tag string, logical)

Extraction N──1 Drawing
Extraction N──1 DrawingPage
```

The v3 twin layer adds eight project-scoped tables — `SimRun`,
`FaultInvestigation`, `LoopConfig`, `CommissioningRun`, `CalibrationRecord`,
`WorkOrder`, `PunchItem`, `TrainingProgress` — documented in §2b. Twenty tables
in total.

---

## 2. Table contracts

### Project
| column | type | notes |
|---|---|---|
| id | int PK | |
| code | str unique | e.g. `WTP-001` |
| name | str | human title |
| description | text | plant description |
| plant_type | str | `water_treatment` |
| created_at | datetime | |

### Drawing
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| drawing_no | str | `WTP-PID-001` |
| title | str | |
| revision | str | `A`, `B` |
| document_type | str | `P&ID`, `GA`, `register` |
| status | str | `processed`, `review_required` |
| page_count | int | measured at ingest |
| file_path | str | absolute path on disk |
| is_synthetic | bool | `true` for the demo dataset |
| uploaded_by | str | operator name |
| created_at | datetime | |

### DrawingPage
| column | type | notes |
|---|---|---|
| id | int PK | |
| drawing_id | FK Drawing | |
| page_number | int | 1-based |
| width | float | PDF points |
| height | float | PDF points |
| has_text_layer | bool | drives the OCR fallback decision |

### Extraction
The evidence row. One per candidate per page.

| column | type | notes |
|---|---|---|
| id | int PK | |
| drawing_id | FK Drawing | |
| page_number | int | |
| raw_text | str | exactly what was read |
| tag | str | normalized `AREA-TYPE-NUMBER` |
| category | str | inferred ISA-5.1 category |
| description | str | nearest description block |
| x0,y0,x1,y1 | float | bounding box in PDF points |
| ocr_confidence | float | 0–1 |
| ai_confidence | float | 0–1 (classifier agreement) |
| needs_review | bool | `ocr_confidence < 0.80` |
| corrected | bool | operator touched it |
| source_method | str | `native_text`, `split_token`, `ocr` |

### Tag
The register record and the hub of the thread.

| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| tag | str | unique per project |
| tag_class | str | `instrument`, `equipment`, `valve`, `automation` |
| category | str | e.g. `Pressure Transmitter` |
| description | str | |
| loop_number | str | `101` |
| service | str | e.g. `Raw Water` |
| drawing_id | FK Drawing nullable | |
| page_number | int nullable | |
| bbox | JSON nullable | |
| equipment_id | FK Equipment nullable | **null = unmapped** |
| manufacturer_product_id | str nullable | catalogue id |
| plc_io_ref | str | e.g. `AI-01` |
| verified | bool | engineer-confirmed |
| confidence | float | |
| source | str | `synthetic_seed`, `extraction`, `manual` |

### Equipment
The 3D object record.

| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| tag | str | |
| name | str | |
| category | str | drives the parametric model choice |
| zone | str | one of six |
| model_object_id | str | stable 3D object identity |
| material | str | assumed for demonstration |
| dimensions_note | str | assumed for demonstration |
| manufacturer_product_id | str nullable | |
| position | JSON | `{x, y, z}` metres in plant coordinates |

### Finding
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| code | str | `FND-0001` |
| drawing_id | FK nullable | |
| revision | str | |
| tag | str | |
| issue_category | str | see taxonomy below |
| severity | str | `critical`, `high`, `medium`, `low` |
| confidence | float | |
| page_number | int nullable | |
| bbox | JSON nullable | |
| evidence | text | what was observed |
| explanation | text | deterministic, or LLM-authored prose |
| recommended_action | text | |
| assigned_reviewer | str | |
| status | str | `new`, `under_review`, `accepted`, `rejected`, `resolved` |
| agent | str | which agent produced it |
| created_at | datetime | |
| resolution | text | |

**Finding taxonomy:** `duplicate_tag`, `description_mismatch`,
`missing_register_entry`, `missing_manufacturer_reference`,
`unmapped_3d_object`, `revision_removed`, `revision_added`, `orphan_tag`,
`unverified_extraction`.

### AgentRun
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| workflow | str | `pid_audit` |
| status | str | `pending`, `running`, `completed`, `failed` |
| started_at / finished_at | datetime | |
| llm_enabled | bool | |
| token_usage | int | 0 when deterministic-only |
| estimated_cost_usd | float | 0 when deterministic-only |
| steps | JSON | array of `AgentStep` |
| error | text | |

`AgentStep = {agent, status, summary, started, finished, findings, metrics}`.

### RevisionChange
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| tag | str | |
| change_type | str | `added`, `removed`, `changed_description`, `changed_reference` |
| field | str | |
| old_value / new_value | text | |
| affected_3d | bool | |
| revision_from / revision_to | str | |

### SimulationEvent
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| scenario | str | |
| steps | int | |
| final_state | JSON | |
| alarms | JSON | |
| simulated | bool | always `true` |

### MetricSample / AuditLog
Operational and governance tables. `AuditLog` records actor, action, entity,
entity_id, detail and timestamp for corrections, mappings and finding updates.

---

## 2b. v3 twin tables

Eight tables were added for the process, commissioning and operations layers.
The instrument definitions themselves live in `apps/api/app/twin/instruments.py`
as a single authoritative table rather than a database table — ranges, units,
PLC channels and calibration intervals are engineering constants, and making
them code means a range change cannot drift between the PLC scaling, the alarm
limit, the calibration certificate and the 3D readout.

```
Project 1──N SimRun
SimRun  1──N FaultInvestigation
Project 1──N LoopConfig
Project 1──N CommissioningRun
Project 1──N CalibrationRecord
Project 1──N WorkOrder
Project 1──N PunchItem
Project 1──N TrainingProgress
```

### SimRun
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| run_id | str unique | `SIM-XXXXXXXX`, generated per run |
| scenario | str | one of the 15 scenario ids |
| dt_seconds | float | simulation step |
| t | float | simulated seconds elapsed |
| running | bool | paused state |
| state | JSON | process, loops, actuators, alarms snapshot |
| simulated | bool | always `true` |
| note | text | states it is a simulation |

### FaultInvestigation
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| run_id | str | the run this traces to |
| scenario | str | source scenario — the audit link |
| candidates | JSON | ranked causes with evidence |
| evidence | JSON | PV, SP, CO, saturation, trend window |
| explanation | text | LLM prose when enabled, deterministic otherwise |
| created_at | datetime | |

### LoopConfig
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| loop_tag | str | `FIC-101`, `LIC-101`, `TIC-101`, `PIC-101` |
| kp / ki / kd | float | saved tuning |
| output_min / output_max | float | clamps |
| direct | bool | loop direction |
| updated_at | datetime | |

### CommissioningRun
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| kind | str | `loop_check`, `stroke`, `pump`, `acceptance` |
| target_tag | str | instrument or valve under test |
| result | str | `PASS`, `FAIL`, `NEEDS REVIEW` |
| tests | JSON | expected / actual / status / evidence per case |
| simulated | bool | always `true` |
| executed_at | datetime | |

### CalibrationRecord
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| tag | str | instrument |
| phase | str | `as-found`, `as-left` |
| points | JSON | 0/25/50/75/100 % reference, expected, actual, error |
| result | str | `PASS`, `ADJUST` |
| certificate | str | `CAL-{tag}-{phase code}-{serial}` |
| technician | str | |
| simulated | bool | always `true` |

### WorkOrder
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| number | str | `WO-0001` |
| title | str | |
| equipment_tag | str | |
| priority | str | `routine`, `urgent`, `critical` |
| status | str | `open`, `under_review`, `completed` |
| findings | JSON | linked audit findings |
| evidence | JSON | measurement values at creation |
| assigned_to | str | |
| resolution | text | |

### PunchItem
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| title | str | |
| category | str | `instrument`, `signal`, `document`, `test` |
| equipment_tag | str | |
| priority | str | |
| status | str | `open`, `under_review`, `resolved` |
| evidence | text | |
| owner | str | |

Punch items are **derived** from outstanding records (failed tests, unmapped
channels, missing datasheets) as well as **stored** when a reviewer raises one.
The endpoint returns both, labelled, so a derived item is never mistaken for a
reviewer's decision.

### TrainingProgress
| column | type | notes |
|---|---|---|
| id | int PK | |
| project_id | FK Project | |
| level | int | 1–7 |
| score | float | computed from task results |
| completed | bool | |
| answers | JSON | per-task response |
| updated_at | datetime | |

---

## 3. Invariants

1. A `Tag` may exist with `drawing_id = null` (manually registered) and
   `equipment_id = null` (unmapped). Both are legitimate states, surfaced as
   findings rather than hidden.
2. An `Extraction` never rewrites the drawing. The PDF is immutable once
   stored; corrections live on the extraction row.
3. A `Finding` is created by an agent run and closed by a human. No agent may
   set `status` to `accepted` or `resolved`.
4. `RevisionChange` rows are computed from extraction sets, not typed by hand.
5. Report content is read from these tables at generation time; no report
   carries a number that is not also queryable through the API.
6. A `CommissioningRun` result is written from the computed test array. There is
   no code path that stores `PASS` without the tests that produced it.
7. A `FaultInvestigation` always carries the `scenario` of the `SimRun` it came
   from, so an AI explanation can be traced back to the state that caused it.
8. `LoopConfig` stores tuning only. The loop direction and output limits come
   from the instrument and process definitions, so a saved tuning cannot
   silently invert a controller.
