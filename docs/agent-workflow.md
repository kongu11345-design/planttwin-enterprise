# Agent Workflow — Seven Agents, Deterministic First

## 1. Design rule

The workflow is **deterministic-first**. Every finding is produced by an
inspectable rule over stored records. A language model is optional and enters
only after the finding exists, to write prose a human can read quickly.

A model that can invent a finding is a model that can invent a defect in a real
plant. That is the failure mode this architecture removes.

```
records ──► agent rule ──► finding (deterministic, evidence-backed)
                                 │
                                 ▼
                    optional LLM explanation (prose only)
```

---

## 2. Execution order

`POST /api/projects/{id}/agents/run` (optionally `?drawing_id=`)

| # | Agent | Reads | Produces |
|---|---|---|---|
| 1 | **Document Extraction Agent** | Extractions for the drawing | candidate count, per-page count, review queue size |
| 2 | **Tag Classification Agent** | Extractions + ISA-5.1 rules | class/category assignment, `unknown` list |
| 3 | **Equipment Matching Agent** | Tags + catalogue | manufacturer family match, `missing_manufacturer_reference` |
| 4 | **Consistency Validation Agent** | Tags + Extractions | `duplicate_tag`, `description_mismatch`, `orphan_tag` |
| 5 | **3D Mapping Agent** | Tags + Equipment | `unmapped_3d_object`, zone coverage |
| 6 | **Revision Comparison Agent** | Rev A/B extraction sets | `revision_added`, `revision_removed`, changed fields |
| 7 | **Reporting Agent** | Everything | coverage summary, package readiness, open-finding count |

Each step writes `{agent, status, summary, started, finished, findings, metrics}`
into `AgentRun.steps`. A step that raises is marked `failed`, the run is marked
`failed`, and `AgentRun.error` carries the exception text. Later steps still do
not fabricate results.

---

## 3. Rules, stated plainly

### Duplicate tag
A tag appearing more than once on the same drawing revision is a duplicate.
The finding carries each occurrence's page and bbox so a reviewer can compare
them side by side. Severity: `high`.

### Description mismatch
Two occurrences of the same tag with materially different descriptions.
Normalization: uppercase, collapse whitespace, strip instrument suffixes.
Severity: `medium`.

### Missing register entry
A tag extracted from a drawing with no corresponding `Tag` row. This is the
"AIT-101 was added in Rev B but nobody updated the register" case.
Severity: `high`.

### Missing manufacturer reference
A register tag with `manufacturer_product_id IS NULL`. Not an error — an
incomplete record. Severity: `low`. The catalogue's verified fields are offered
as candidates.

### Unmapped 3D object
A register tag with `equipment_id IS NULL`. Severity: `medium`. The thread
explorer offers a mapping control that records the operator and timestamp.

### Revision removed / added
Computed from the two extraction sets of the two revisions. A tag present in A
and absent in B is `revision_removed`; the inverse is `revision_added`.
Severity: `high` for removals (removals are the ones that bite operational
plants), `medium` for additions.

### Unverified extraction
`ocr_confidence < 0.80`. Severity: `low`, and explicitly labelled as an
extraction-quality issue, **not** an engineering defect.

---

## 4. The optional LLM layer

Configuration: `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL` (optional).

When configured, the workflow calls the model once per finding with a prompt
containing only that finding's stored fields, and stores the returned prose in
`Finding.explanation`. Constraints enforced in code:

- The model receives no ability to add, remove or re-rank findings.
- The model's output is length-capped and stored as text.
- If the call fails, the deterministic explanation remains and the run is still
  `completed` with `llm_enabled: true` and a step note.
- Token usage and estimated cost are recorded on the run; with no key they are
  zero and the UI says "deterministic-only".

---

## 5. Human approval gate

Findings begin in `new`. Only a reviewer can move them to `accepted` or
`resolved`, and only via `PATCH /api/findings/{id}`. The acting operator comes
from the session identity and is recorded in `AuditLog`.

Agents cannot approve engineering changes. This is not a policy statement on a
slide; it is the absence of any code path that would allow it.

---

## 6. Reproducing the demo findings

With the seeded WTP-001 project and a workflow run against **Revision B**:

| Expected category | Cause in the synthetic dataset |
|---|---|
| `duplicate_tag` | `PT-101` appears twice on Rev B page 1 |
| `duplicate_tag` | `FCV-101` appears twice across Rev B pages 1–2 |
| `description_mismatch` | `FCV-101` second occurrence reads "FILTER OUTLET FLOW CONTROL" |
| `missing_register_entry` | `AIT-101` added in Rev B, no register row exists |
| `revision_removed` | `NRV-201` present in A, absent in B |
| `unmapped_3d_object` | `PI-101`, `PI-102` have no equipment record |
| `missing_manufacturer_reference` | register rows with no catalogue link |

Run and verify:

```bash
curl -X POST "http://localhost:8000/api/projects/1/agents/run?drawing_id=2"
curl "http://localhost:8000/api/projects/1/findings" | python -m json.tool
```

---

## 7. The fault investigation agent

The seventh agent in the specification is the process fault investigator. It
runs on a different input from the six document agents — a live simulation
snapshot rather than drawing records — but the same rule applies: the finding is
computed, the model only explains it.

```
POST /api/projects/{id}/sim/{run_id}/investigate
   │
   ├─ read the run's own snapshot: PV, SP, CO, output saturation,
   │  actuator position, alarm list, trend window
   ├─ evaluate deterministic candidate rules
   │     output saturated + PV off setpoint      -> DEV-{loop} (valve or element)
   │     PV flat while CO moves                   -> sensor frozen
   │     PV steps to zero with channel healthy    -> signal loss
   │     PV drifts slowly against a stable CO     -> transmitter drift
   │     discharge pressure up with flow down     -> restriction
   ├─ rank candidates by the evidence that fired them
   └─ optional LLM writes the explanation sentence
```

Constraints enforced in code:

- The candidate list is produced before the model is called. The model receives
  the candidate list and the numeric evidence, and returns prose.
- The investigation stores the `scenario` of the run it came from, so any
  explanation is traceable to the state that produced it.
- With no model configured, the explanation is deterministic prose and the
  response says so.
- The agent cannot change the simulation state, acknowledge an alarm or close a
  work order.

Verified behaviour: a `fcv_stuck` run raises `DEV-FIC-101` at ~90 s, and
`investigate()` returns candidates headed by *"PV (FT-101) deviates from SP while
CO sits at 10"* — the saturated-output signature — with the scenario field set
to `fcv_stuck`.
