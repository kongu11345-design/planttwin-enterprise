# Demonstration Script

**Duration:** 14–16 minutes (short form at 8 minutes, marked ✂)
**Setup:** backend on `:8000`, frontend on `:5173`, fresh database (delete
`data/planttwin.db` to reset). Dark theme is the default.

---

## 0 · Cold open (30 s) — Landing

Open <http://localhost:5173>.

> "PlantTwin turns P&IDs into a traceable digital plant, then runs that plant.
> Every tag knows its drawing location, its register record, its manufacturer
> family, its 3D object, its PLC channel and its control loop. Let me show you
> the thread, then let me show you the process."

Click **Open platform**.

---

## 1 · Dashboard (60 s) — measured, not asserted

Point at the metric row.

> "Not marketing numbers. 3 drawings, 8 pages, 38 tags extracted, 41 equipment
> records, 35 mapped to 3D — 92.1 % coverage, computed as mapped over total. 35
> audit findings, one seven-step agent run. Every one of these is a row count you
> can query."

Point at the header chip: **SYNTHETIC DEMO DATA**.

> "Synthetic plant. That chip stays on screen the whole time."

---

## 2 · 3D plant (2 min) — the twin

Open **3D Plant**.

1. Orbit. Seven zones A–G with labelled pads and process piping.
2. Click **TK-101** → category, position in metres, register category, PLC
   channel, product link status.
3. Note the badge on `PI-101`: **unmapped**.
4. Click **Navigate** to `FLT-101`. View preset to **top**.
5. Filter to **Zone 04 Temperature Skid** → only HX-101, TCV-101, TT-101,
   TI-101, TIC-101 and P-101C render.

> "Parametric geometry, built from primitives. Not manufacturer CAD. It's a
> tag-addressed twin whose job is to make the engineering relationships spatial."

✂ Click **Open P&ID location →**, then jump to §5.

---

## 3 · 3D process simulator (3 min) — the main event

Open **3D Process Simulator**.

1. The operator bar shows a run id (`SIM-…`), a **SIMULATED** chip, scenario
   selector, speed 1×/2×/5×, Start / Pause / Resume / Reset / E-stop.
2. Read the four variables: **55.0 m³/h**, **53.3 %**, **34.3 °C**, **6.08 bar**,
   FCV 59.2 %, TCV 31.8 %, filter dP 0.17 bar.
3. Point at the 3D: liquid at 53 % in TK-101, pump rotor turning, FCV stem at
   59 %, the pressure gauge needle on the discharge header.
4. Change **FIC-101 setpoint** to 62 → the valve opens, particles speed up, the
   flow trend climbs and settles.
5. Switch **FIC-101 to MANUAL**, set output 30 → flow drops, level starts to
   fall, temperature drifts. Switch back to AUTO → it recovers.
6. Change view mode: **Full plant** → **Process flow** → **Instrumentation** →
   **Alarm investigation**. Toggle labels off.

> "The 3D is not an animation. Every needle, every liquid surface, every rotor
> and every particle is driven by the same state vector the trends read."

7. Select scenario **FCV-101 stuck at 30 %**. Speed to 5×.
8. At ~90 s the alarm appears: **DEV-FIC-101** — output saturated, PV more than
   8 % of span off setpoint. The valve stem freezes at 30 % in the 3D.
9. Acknowledge the alarm. Open **Investigate** → ranked candidates with the
   evidence that produced each one.

> "The investigation is deterministic. The model produced the deviation, the
> evidence is the run's own snapshot, and the candidate list is ranked by that
> evidence. The AI writes the sentence, it does not invent the fault."

10. Click **Reset** → back to the primed operating point, alarms cleared.

---

## 4 · Control loops and PID lab (2 min)

Open **Control Loops**.

1. Four loops: FIC-101, LIC-101, TIC-101, PIC-101. Each shows PV / SP / CO,
   MAN/AUTO, limits and trend.
2. Note the direction badge on **PIC-101**: reverse — the recirculation valve
   opens to *lower* pressure.
3. Open the **PID Lab**. Load preset *sluggish* for FIC-101 → run 180 s.
   Read rise time, overshoot, settling time, steady-state error.
4. Load preset *aggressive* → overshoot climbs.
5. **A/B compare**: A = 0.9 / 0.08, B = 3.2 / 0.5. Both traces on one axis.
6. Save the tuning you prefer → it persists per loop.

> "These metrics are measured from the response we just integrated, not quoted
> from a textbook. And no configuration is called 'optimal' — we show you the
> numbers and you choose."

---

## 5 · P&ID viewer (90 s) — evidence, not guesses

Open **P&ID Viewer**, Revision B, `PT-101` selected.

1. Point at the highlighted boxes over the drawing.
2. Set **min conf** to 0.95 → the review queue shrinks. Back to 0.50.
3. Click the second `PT-101` box → **two occurrences of the same tag**.
4. Click `FCV-101` on page 2 → description differs from page 1.
5. Correct the description, **Save correction** → attributed to the operator,
   original preserved server-side.

> "Every box is a stored row with a page and a bounding box. Below 0.80 goes to
> review. The text layer is genuinely read."

---

## 6 · Digital thread (60 s) — the spine

Open **Digital Thread** for `FCV-101`.

1. Walk the nodes: tag → drawing → extraction → equipment → zone → product →
   finding.
2. Coverage bar: 92.1 % (35/38).
3. Select `PI-101` → an **unmapped** node appears. Save a mapping → coverage
   recomputes, attributed.

> "Bidirectional: 3D to P&ID, P&ID to 3D, register to product, finding back to
> the page."

---

## 7 · Instrument library (2 min) — every picture identified

Open **Equipment Library**.

1. 22 types in the grid. Point at the label under each drawing: name, tag,
   manufacturer, model where verified, category.
2. Open **Pressure transmitter**. The identification sits directly under the
   illustration — not on another page.
3. Read the **UNDERSTAND THE INSTRUMENT** panel: function, working principle,
   range, unit, location, signal, PLC connection, controller, actuator, P&ID
   reference, 3D model, common failure symptoms, verification, datasheet.
4. Point at the distinction block: gauge ≠ transmitter ≠ switch ≠ controller ≠
   control valve.
5. Point at the **illustrative** label.

> "These are drawn technical illustrations, not manufacturer photography — we
> don't bundle copyrighted product images. The manufacturer link takes you to
> the real datasheet. What's on screen is a diagram of the device class."

---

## 8 · Virtual PLC (2 min)

Open **Virtual PLC**.

1. Two racks: main process rack, dosing and temperature rack. Modules: CPU,
   power supply, AI, AO, DI, DO, comms.
2. Channel table: 25 channels — 11 AI, 6 AO, 8 DO. Show **raw counts** next to
   the scaled value: FT-101 at 4.00 mA / raw 0 / 0 m³/h; at 20 mA / raw 27648 /
   80 m³/h.
3. Open the **logic program**: 10 blocks. Point at a TON and a comparison.
4. Point at the **errors** panel — empty. Then explain: a block that fails to
   parse reports `ExprError` against itself and de-energises its output.
5. Open **Sequences** → 8-step startup. Step through: entry condition, action,
   transition.

> "This is a software controller, not an emulator of any vendor's runtime. The
> 0..27648 convention is borrowed because it's the convention engineers read.
> There is no OPC-UA or Modbus driver in this build, and nothing leaves the
> process."

---

## 9 · Commissioning studio (2 min)

Open **Virtual Commissioning**.

1. **Workflow** tab: 13 steps from document review to acceptance sign-off, with
   status derived from records.
2. **FAT/SAT** tab: run the acceptance suite → **16/16 PASS**. Expand a test:
   expected, actual, evidence, status.
3. Point at the banner: **SIMULATED — virtual commissioning evidence, not a
   witnessed FAT/SAT**.
4. **Loop check** tab, `FT-101` → 10 signal fault cases: open circuit, short,
   reversed polarity, wrong scaling, stuck at 4 mA, ground loop, drift, wrong
   sensor type, intermittent, spike.
5. **Valve stroke** tab, `FCV-101` → 10 positions up and down, max deviation
   2.83 %, PASS.
6. **Pump** tab, `P-101A` → start blocked below low-low level, run feedback
   within 3 s, standby auto-start on duty trip, dry-run protection.
7. **Punch list** tab → derived items from outstanding records, plus any you
   raise. Mark one resolved.

> "Every PASS here was computed by running the model against the criterion.
> There is no code path that writes PASS without the test array that produced
> it."

---

## 10 · Calibration, cause & effect, alarms (2 min)

Open **Calibration**, `PT-101`.

1. Range 0–10 bar, 4–20 mA. Five points: 0 / 25 / 50 / 75 / 100 %.
2. Reference, expected mA, simulated output, error, tolerance, pass/fail.
3. Switch phase to **as-left** → a certificate is issued
   (`CAL-PT-101-AL-…`), labelled simulated.

Open **Cause & Effect**. Eight causes across seven effects; every cause has at
least one effect — that invariant is asserted in the smoke test.

Open **Alarm Investigation**.

1. Run `fcv_stuck` headless. First-out is the earliest event, not the first one
   the UI happened to receive.
2. Grouped incident view: valve → flow → level → alarms.
3. Event timeline with timestamps.

> "First-out analysis is the difference between fixing the valve and chasing the
> level alarm it caused."

---

## 11 · Reports (45 s)

Open **Reports** → generate all three.

1. PDF 8.8 KB → cover, registers, findings, coverage.
2. XLSX 20.4 KB → nine sheets.
3. PPTX 43.3 KB → 12-slide deck.

> "Built from live records at click time. No number in these documents exists
> only in the document."

---

## 12 · Operations (45 s) — honest metrics

Open **Operations**.

> "Requests served, errors, p50 and p95 latency — measured in-process by the
> middleware. Top paths. Mapping coverage. Twin health at 63.5 %, from
> transparent rules. No uptime percentage, no cost saving, no carbon claim
> anywhere, because none has been measured."

---

## 13 · Close (30 s)

> "PlantTwin is the thread between the drawing and the plant, and then the plant
> running. Every tag, every finding, every loop, every test result, every report
> traces back to a stored row with an evidence pointer. The data is synthetic and
> says so. The agents are deterministic and can't approve anything. The
> commissioning results are virtual and labelled. And the whole thing runs from
> `docker compose up`."

---

## Q&A — prepared answers

**"Is the AI doing the extraction?"**
No. Extraction is a deterministic text-layer read with regex classification.
The AI writes explanations and is optional. An extraction you can't audit is an
extraction you can't use on a real plant.

**"Is this a real PLC connection?"**
No. It's a software controller with a realistic channel image. There is no
OPC-UA, Modbus or EtherNet/IP driver in this build. Adding one is a design
project, not a config flag.

**"Did you actually run a FAT?"**
No. We ran a 16-test virtual acceptance suite against the process model and it
passed 16/16. Every record is labelled virtual commissioning evidence. We do not
claim a witnessed FAT or SAT.

**"How accurate is the process model?"**
It's a lumped-parameter teaching model with documented coefficients. It settles
at a realistic operating point and faults propagate the way they do in a real
train. It is not fitted to plant data and must not be used for design, relief
sizing or control tuning.

**"What about scanned drawings?"**
The OCR path exists and is conditional. This build doesn't ship Tesseract, so a
raster page returns zero candidates plus a warning instead of guessing.

**"Where's the AI?"**
Deterministic first, always. Fault investigation, what-if and the engineering
assistant all compute from the model and then explain. With no API key every
feature still works; the explanation is deterministic prose instead of model
prose.

**"What's next?"**
Symbol-level P&ID recognition (lines, valves, instrument bubbles), a real
identity provider with per-route authorisation, Alembic migrations for the
Postgres path, and a designed OPC-UA boundary if a real simulator endpoint is
ever provided.
