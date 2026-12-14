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
