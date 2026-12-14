# Demonstration Script

**Duration:** 8–10 minutes
**Setup:** backend on `:8000`, frontend on `:5173`, fresh database (delete
`data/planttwin.db` to reset).

---

## 0 · Cold open (30 s) — Landing

Open <http://localhost:5173>.

> "PlantTwin turns P&IDs into a traceable digital plant. Not a viewer — a thread.
> Every tag knows its drawing location, its register record, its manufacturer
> family, its 3D object and its open findings. Let me show you that thread."

Click **Open platform**.

---

## 1 · Dashboard (60 s) — measured, not asserted

Point at the metric row.

> "These are not marketing numbers. 3 drawings, 8 pages processed, 32 tags
> extracted, 30 mapped to 3D — that's 93.8% coverage, computed as
> mapped over total. 46 audit findings, 7 agent steps, one successful workflow
> run. Every one of these is a row count you can query."

Point at the header chip: **SYNTHETIC DEMO DATA**.

> "And this is a synthetic demonstration plant. That chip stays on screen the
> whole time. We never pretend the plant is real."

---

## 2 · 3D plant (2 min) — the twin

Open **3D Plant**.

1. Orbit the model. → six zones, labelled pads, process piping.
2. Click **TK-101**. Property panel opens: category, position in metres, register
   category, PLC I/O reference, product link status.
3. Note the badge: **unverified** and, for `PI-101`, **unmapped**.
4. Click **Navigate** in the minimap to jump to `FLT-101`.
5. Change view preset to **top** → the process route is legible.
6. Filter to **Zone 02 Filtration** → only that zone's equipment renders.

> "The model is parametric, built from primitives. I want to be precise about
> that: this is not manufacturer CAD. It's a tag-addressed twin whose job is to
> make the engineering relationships spatial."

Click **Open P&ID location →**.

---

## 3 · P&ID viewer (2 min) — evidence, not guesses

The viewer opens on Revision B with `PT-101` selected.

1. Point at the highlighted boxes over the drawing.
2. Set **min conf** to 0.95 → the review queue shrinks. Set back to 0.50.
3. Click the second `PT-101` box on page 1. → **two occurrences of the same tag**.
4. Click `FCV-101` on page 2 → description reads "FILTER OUTLET FLOW CONTROL",
   while page 1 reads "FILTER INLET FLOW CONTROL VALVE".
5. Change the description and click **Save correction**.
   → `Correction saved for FCV-101 by demo.engineer.` The original is preserved
   server-side.

> "Every box is a stored row with a page and a bounding box. Confidence below
> 0.80 goes to review. Nothing here is inferred from a picture — the text layer
> is genuinely read."

7. Click **Thread** on the correction panel.

---

## 4 · Digital thread (90 s) — the spine

The thread graph renders for `FCV-101`.

1. Walk the nodes: `tag → drawing → extraction → equipment → zone → product →
   finding`.
2. Point at the edges and their relation labels.
3. Coverage bar: 93.8% (30/32).
4. Select `PI-101` from the dropdown → an **unmapped** node appears.
5. Choose an equipment record and click **Save mapping**.
   → `Coverage 93.8%` recomputes. The mapping is attributed to the operator.

> "This is the whole product in one screen. Bidirectional: 3D to P&ID, P&ID to
> 3D, register to product, finding back to the exact page."

---

## 5 · Agent centre (90 s) — deterministic first

Open **Agent Centre** → click **Run full P&ID audit workflow**.

1. A new run appears; seven steps execute.
2. Expand each step and read the metrics chips.
3. Point at `LLM off` on the run card.

> "Seven agents. Extraction, classification, matching, consistency, mapping,
> revision, reporting. The model is optional and it only writes prose — it
> cannot add a finding, change a severity, or approve anything. With no API key
> the run is deterministic-only, and the UI says so."

---

## 6 · Audit centre (90 s) — the findings

Open **Audit Centre**. Filter severity to **high**.

1. Open the `duplicate_tag` on `PT-101` → evidence, page, confidence, agent.
2. Open `missing_register_entry` on `AIT-101` →
   *"AIT-101 was added in Revision B but has no register row."*
3. Open `revision_removed` on `NRV-201`.
4. Change status to `under_review`, set reviewer, write a resolution.
   → `Finding FND-xxxx → under_review.`

> "Agents open findings. Humans close them. There is no code path where an agent
> sets status to accepted."

---

## 7 · Revisions (45 s)

Open **Revisions**.

> "The diff is computed from the two extraction sets, not typed by hand. Header
> changes, added tags, removed tags, changed descriptions. Twenty-six removals
> because Rev B dropped the automation register page — that's real, that's what
> the extractor saw."

---

## 8 · Simulator (90 s) — labelled simulation

Open **Simulator** → click **Pump trip**.

1. Trend chart drops to zero flow.
2. Alarm `P101_TRIP`, severity high, equipment `P-101A, P-101B`.
3. Final state panel shows tank level continuing to fall.
4. Click **Filter clogging** → `filter_dp_bar` climbs past the threshold, alarm
   fires.
5. Click **Transmitter drift** → `pt101_reading_bar` diverges from
   `pressure_raw_bar`.

> "Every value on this page is simulated. It's a lumped-parameter model — useful
> for showing how a fault propagates to alarms and to the twin. It is not a
> validated process model and it sends nothing to a PLC."

---

## 9 · Reports (45 s)

Open **Reports** → generate all three.

1. PDF → download, open, show the cover, registers, findings section.
2. XLSX → open, show the nine sheets.
3. PPTX → open, show the deck.

> "Built from live records at click time. No number in these documents exists
> only in the document."

---

## 10 · Operations (45 s) — honest metrics

Open **Operations**.

> "Requests served, errors, p50 and p95 latency — measured in-process by the
> middleware, not estimated. Top request paths. Mapping coverage. Open findings.
> LLM status. And no uptime percentage, no cost saving, no productivity uplift
> claim anywhere, because we haven't measured one."

---

## 11 · Close (30 s)

Back to the dashboard.

> "One sentence: PlantTwin is the thread between the drawing and the plant.
> Every tag, every finding, every mapping, every report traces back to a stored
> row with an evidence pointer. The demo data is synthetic and says so. The
> agents are deterministic and can't approve anything. And the whole thing runs
> from `docker compose up`."

---

## Q&A — prepared answers

**"Is the AI doing the extraction?"**
The extraction is a deterministic text-layer read with regex classification.
The AI layer writes explanations and is optional. We chose that deliberately:
an extraction you can't audit is an extraction you can't use on a real plant.

**"What about scanned drawings?"**
The OCR path exists and is conditional. This build doesn't ship Tesseract, so a
raster page returns zero candidates plus a warning instead of guessing. That's
the honest failure mode.

**"How accurate is it?"**
On vector PDFs with a text layer, the native path is effectively exact and
confidence reflects that. On scans, it depends entirely on the OCR engine and
the scan quality. We don't quote a number we haven't measured.

**"Can it connect to our DCS?"**
Not in this build. There's no OPC-UA or Modbus connector. Adding one is a design
project, not a config flag, and we'd rather say that than imply otherwise.

**"What's next?"**
Symbol-level P&ID recognition (lines, valves, instrument bubbles), a real
identity provider with per-route authorisation, and Alembic migrations for the
Postgres path.
