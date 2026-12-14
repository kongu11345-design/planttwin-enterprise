# Assumptions and Limitations

This file exists so that nothing in the product has to be taken on trust.
Every limitation below is a real boundary of the current build.

---

## 1. The dataset is synthetic

Every drawing, tag, finding, revision and simulation value in the seeded
WTP-001 project is generated. The drawings are real vector PDFs with a real text
layer, which is why the extraction engine genuinely reads them — but the plant
does not exist.

The UI labels this continuously:
- the application header carries a `SYNTHETIC DEMO DATA` chip,
- drawings carry a synthetic watermark in the PDF itself,
- the dashboard states "metrics are measured from project records",
- simulation responses carry `simulated: true` and a note.

---

## 2. The 3D plant is a parametric twin, not CAD

Equipment geometry is generated procedurally from primitive solids in
`apps/web/src/viewer3d/equipmentModels.tsx`. Proportions and positions are
plausible and tag-addressed, not dimensionally accurate.

| Assumption | Value |
|---|---|
| Coordinate system | metres, +Y up, plant origin at Zone 01 centre |
| Tank TK-101 | Ø6 m × 8 m shell + dished top, 4 legs |
| Filter FLT-101 | Ø3.2 m × 5 m horizontal vessel, two saddles |
| Pump P-101A/B | 1.5 m motor, 0.6 m volute, skid-mounted |
| Piping | schematic routes at 1.0 m elevation |

These are demonstration values. The `dimensions_note` column on `Equipment`
records that they are assumed.

---

## 3. Extraction accuracy is bounded by the document

- Native text layer: high confidence (0.97), bbox-exact.
- Split-token strings: recovered, confidence 0.90.
- Scanned raster with no text layer: requires an OCR engine. **This build does
  not bundle `tesseract` or `pytesseract`.** When a raster page arrives, the
  extractor returns zero candidates plus an explicit warning rather than
  guessing. Installing `pytesseract` + the Tesseract binary enables the path;
  the code already calls it conditionally.
- Handwriting, rotated text, and text inside raster symbology are not handled.

Nothing is inferred from a low-confidence read. Uncertain tags go to the review
queue and are labelled as extraction-quality issues, not engineering defects.

---

## 4. Manufacturer data is reference-grade, not procurement-grade

The catalogue (`apps/api/app/catalog/equipment_catalog.py`) lists real product
families from real manufacturers, each with:

- `verification` — what was checked,
- `image_is_illustrative` — always true (no manufacturer imagery is bundled),
- `product_url` — the manufacturer's own page.

Product images are **not** included. Where a specification is not verified for
the family it is omitted; the UI renders missing values as `—` and the detail
panel states "values not listed are not asserted."

Do not use the catalogue to place an order. Use it to know which family to call
about.

---

## 5. Simulation is a lumped-parameter teaching model

The simulator integrates a small state vector (tank levels, filter dP, pump
flow, valve position, dosing rate) at 1 s steps. It is useful for demonstrating
how a fault propagates to alarms and to the twin. It is not a validated process
model and must not be used for design, relief sizing or control tuning.

No value produced by the simulator is written to a PLC.

---

## 6. No live plant integration exists

There is no OPC-UA, Modbus, EtherNet/IP, MQTT or historian connector in this
build. The application reads and writes only its own database, an upload
directory and a report directory. Any future integration would be a new,
explicitly designed surface — not something the current code implies.

---

## 7. Identity is a demonstration gate

`/login` captures an operator name and role, stored in browser local storage and
used to attribute corrections, mappings and finding updates. There is no
password store, no session token, no RBAC enforcement server-side.

For a real deployment this must be replaced with a proper identity provider and
server-side authorisation checks per route.

---

## 8. Measured metrics, honestly scoped

- Latency percentiles are computed in-process over the requests that process
  actually served. They are not Prometheus histograms and they reset on restart.
- Request counts and error counts are likewise in-process.
- No uptime percentage, SLA, cost saving, time saving or productivity uplift is
  claimed anywhere in the product, because none has been measured.

---

## 9. Deliberate scope boundaries

| In scope | Out of scope |
|---|---|
| P&ID tag extraction with evidence | Full P&ID symbol (line/valve) recognition |
| Register + thread + revision linkage | Piping isometrics and material take-off |
| Deterministic audit with human gate | Automated engineering change approval |
| Demonstration process simulation | Validated dynamic process simulation |
| Report packages (PDF/XLSX/PPTX) | Document control system integration |
| Single-project demonstration dataset | Multi-tenant, multi-site engineering |

Each out-of-scope line is a place where the product would need real engineering
input, not more code.
