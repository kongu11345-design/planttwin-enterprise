# Assumptions and Limitations

This file exists so that nothing in the product has to be taken on trust.
Every limitation below is a real boundary of the current build.

---

## 1. The dataset is synthetic

Every drawing, tag, finding, revision, process value, PLC channel and test
result in the seeded WTP-001 project is generated. The drawings are real vector
PDFs with a real text layer, which is why the extraction engine genuinely reads
them — but the plant does not exist.

The UI labels this continuously:
- the application header carries a `SYNTHETIC DEMO DATA` chip,
- drawings carry a synthetic watermark in the PDF itself,
- the dashboard states "metrics are measured from project records",
- simulation responses carry `simulated: true` and a note,
- every commissioning, calibration and acceptance record carries
  `simulated: true` and a note stating it is virtual.

---

## 2. The 3D plant is a parametric twin, not CAD

Equipment geometry is generated procedurally from primitive solids in
`apps/web/src/viewer3d/equipmentModels.tsx`. Proportions and positions are
plausible and tag-addressed, not dimensionally accurate.

| Assumption | Value |
|---|---|
| Coordinate system | metres, +Y up, plant origin at Zone 01 centre |
| Tank TK-101 | Ø6 m × 8 m shell + dished top, 4 legs, 400 m³ nominal |
| Filter FLT-101 | Ø3.2 m × 5 m horizontal vessel, two saddles |
| Pump P-101A/B | 1.5 m motor, 0.6 m volute, skid-mounted |
| Piping | schematic routes at 1.0 m elevation |
| Zones | seven, A–G, positioned in `apps/web/src/plant/layout.ts` |

These are demonstration values. The `dimensions_note` column on `Equipment`
records that they are assumed. No GLB/GLTF asset from any manufacturer is
bundled; every model is drawn from Three.js primitives.

---

## 3. Instrument images are drawn, not photographed

The 22-type instrument library uses inline SVG technical illustrations
(`apps/web/src/components/instrumentArt.tsx`), not manufacturer photography.
No copyrighted product image is bundled, downloaded or hot-linked.

Every card therefore carries an explicit `illustrative` label, and the
`is_illustrative` flag travels with the record. A manufacturer product page URL
is given so a reader can reach the real datasheet; the drawing on screen is a
technical diagram of the device class, not a photograph of that part number.

---

## 4. Extraction accuracy is bounded by the document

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

## 5. Manufacturer data is reference-grade, not procurement-grade

The catalogue (`apps/api/app/catalog/equipment_catalog.py`) lists real product
families from real manufacturers, each with:

- `verification` — what was checked,
- `image_is_illustrative` — always true,
- `product_url` — the manufacturer's own page.

Where a specification is not verified for the family it is omitted; the UI
renders missing values as `—` and the detail panel states "values not listed are
not asserted."

Three tags deliberately carry **no** catalogue product id: `TT-101`, `TI-101`,
`TIC-101` and `HX-101`. The v2 product catalogue has no temperature transmitter
family, so assigning one would fabricate a datasheet. The instrument still
exists in the twin, with its range, channel and loop — it simply has no
manufacturer claim attached.

Do not use the catalogue to place an order. Use it to know which family to call
about.

---

## 6. The process model is a teaching model

The simulator integrates a documented state vector at 1 s steps. The
coefficients are chosen so the plant settles at a realistic operating point and
so faults propagate the way they do in a real water-treatment train. They are
**not** fitted to plant data and are not a validated dynamic model.

| Assumption | Value | Basis |
|---|---|---|
| Tank volume | 400 m³ over 8 m | demonstration geometry |
| Pump shut-off head | 8.5 bar at 100 % speed | typical multistage transfer pump |
| Pump curve exponent | 2 (affinity-law form) | textbook simplification |
| Filter loading | `dP/dt = q · 2.2e-6` bar/s per m³/h | tuned for a visible trend |
| HX overall UA | 60 kW/K maximum | tuned for a controllable loop |
| Ambient loss | linear in (T − 25 °C) | simplification |
| Cooling-failure floor | 30 °C at 0.35 °C/s | tuned for scenario legibility |
| Inlet capacity | `85 · pos · √(supply_dP/1.6)` | tuned to match the pump curve |
| Pressure | gauge, not absolute | stated in the UI |

Not usable for design, relief sizing, equipment selection or control tuning.
Every value is labelled simulated and carries a run id.

---

## 7. PID loops are a discrete simulation of a controller

The four loops implement positional-form PID with integral anti-windup, output
clamping and bumpless MAN/AUTO transfer. They run at the simulation step, not at
a real scan rate, and they are not a model of any specific DCS or PLC vendor's
algorithm.

Loop direction is explicit: `direct=True` means `error = SP − PV` (FIC, LIC,
TIC); `direct=False` means `error = PV − SP` (PIC-101, whose recirculation valve
opens to lower pressure). Reversing a loop's direction in configuration will
destabilise it, which is the correct and intended behaviour.

---

## 8. The PLC is software, and says so

`twin/plc.py` implements a virtual controller: racks, modules, a channel image
using the 0..27648 raw counts convention for 4–20 mA, an expression engine and
an SFC-style sequence engine.

- No Siemens, Allen-Bradley, Schneider or other runtime is emulated. The
  channel convention is borrowed; the execution is not a vendor emulator.
- No protocol driver exists. There is no OPC-UA, Modbus, EtherNet/IP or MQTT
  client in this build.
- A logic block that fails to parse reports `ExprError` against that block and
  de-energises its output. It does not fall back to a plausible value.
- No output ever leaves the process. Every write terminates in the model.

---

## 9. Acceptance, FAT/SAT and calibration results are virtual

The 16-test acceptance suite, the 10-case loop check, the 10-position valve
stroke and the 5-point calibration all **execute against the model** and report
what they computed. They are not witnessed tests and they do not constitute a
factory or site acceptance test.

- Each record carries `simulated: true` and a `FAT_NOTE`-style note.
- Calibration records state they are generated from a simulated instrument
  response, not from a recorded bench calibration.
- The per-loop acceptance tolerance carries a `max_remaining` fraction
  (FIC 0.15, LIC 0.60, TIC 0.40, PIC 0.40) because a 400 m³ tank is
  residence-time limited. That tolerance is an engineering choice, stated in the
  record, not a standard.
- Nothing in the product certifies commissioning readiness or declares a plant
  safe. The punch list and readiness figures are derived from records, and the
  report says so.

---

## 10. No live plant integration exists

There is no OPC-UA, Modbus, EtherNet/IP, MQTT or historian connector in this
build. The application reads and writes only its own database, an upload
directory and a report directory. Any future integration would be a new,
explicitly designed surface — not something the current code implies.

An OPC-UA adapter is *designed for* in the sense that the channel image is
already a clean boundary; it is **not implemented**, and no endpoint is assumed
to exist.

---

## 11. Identity is a demonstration gate

`/login` captures an operator name and role, stored in browser local storage and
used to attribute corrections, mappings and finding updates. There is no
password store, no session token, no RBAC enforcement server-side.

For a real deployment this must be replaced with a proper identity provider and
server-side authorisation checks per route.

---

## 12. Measured metrics, honestly scoped

- Latency percentiles are computed in-process over the requests that process
  actually served. They are not Prometheus histograms and they reset on restart.
- Request counts and error counts are likewise in-process.
- Live simulation runs are held in an in-process registry capped at 12 runs.
  A restart ends them; the run ids remain traceable but the state does not
  survive a restart unless it was persisted.
- No uptime percentage, SLA, cost saving, time saving, carbon reduction or
  productivity uplift is claimed anywhere in the product, because none has been
  measured.
- The efficiency view computes specific energy only from inputs the user
  supplies; with no tariff or motor rating entered it reports the inputs as
  missing rather than estimating a saving.

---

## 13. Docker was not built on this workstation

The Dockerfile, compose file and nginx config are authored and wired, and CI runs
`docker compose build`. The image build has **not** been executed on the
development workstation because Docker is not installed there. Treat the
container build as CI-verified only.

---

## 14. Deliberate scope boundaries

| In scope | Out of scope |
|---|---|
| P&ID tag extraction with evidence | Full P&ID symbol (line/valve) recognition |
| Register + thread + revision linkage | Piping isometrics and material take-off |
| Deterministic audit with human gate | Automated engineering change approval |
| Four-variable teaching simulation | Validated dynamic process simulation |
| Virtual commissioning with a software PLC | Connection to a real PLC or DCS |
| Simulated FAT/SAT and calibration records | Witnessed acceptance testing |
| Report packages (PDF/XLSX/PPTX) | Document control system integration |
| Single-project demonstration dataset | Multi-tenant, multi-site engineering |

Each out-of-scope line is a place where the product would need real engineering
input, not more code.
