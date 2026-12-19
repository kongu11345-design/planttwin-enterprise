# PlantTwin Enterprise 3.0 - 5-Minute Presentation

**Topic name:** **PlantTwin Enterprise 3.0 - From P&ID Drawings to a Living Digital Twin**

**Tagline:** *Experience the Plant. Understand the Process. Control the Simulation.*

**Total time:** 5:00. The spoken script is about 690 words - at 135-145 words per
minute that is roughly 4:50, leaving a few seconds for tab clicks and breath.

**Separate document (deliberately NOT part of these 5 minutes):**
- Tools used (full list, versions, role of each)
- Advantages
- Disadvantages / limitations

They live in [`tools-advantages-disadvantages.md`](tools-advantages-disadvantages.md).

**Permanent links (work independently of the workstation):**
- Live demo (GitHub Pages, no tunnel needed): <https://kongu11345-design.github.io/planttwin-enterprise/>
- Source repo (public): <https://github.com/kongu11345-design/planttwin-enterprise>

**Before you walk on:** open the permanent demo in four tabs:
`/dashboard`, `/plant`, `/simulator`, `/sensor-health`. It loads and ticks at 1 Hz
on its own. When the workstation tunnel is reachable it automatically answers from
the live FastAPI backend; this is not required for the talk.

---

## Run sheet

| Time | Slide / tab | Beat |
| --- | --- | --- |
| 0:00 - 0:30 | Title (slide) | Hook and topic name |
| 0:30 - 1:15 | `/dashboard` | What it is: the engineering digital thread |
| 1:15 - 2:00 | `/plant` -> `/simulator` | 3D plant + 3D process simulator (run `P-101A trip`) |
| 2:00 - 2:40 | `/commissioning`, `/plc` | Virtual commissioning, software PLC, calibration |
| 2:40 - 3:25 | `/sensor-health` | Sensor health & replacement audit - the money moment |
| 3:25 - 4:05 | `/thread`, `/agents`, `/reports` | Agents, audit findings, reports, revisions |
| 4:05 - 4:35 | `/simulator` (running) | Live demo note + honesty (simulated, decision support) |
| 4:35 - 5:00 | Title (slide) | Close and links |

---

## 0:00 - 0:30 - Title and hook

**On screen:** title slide - *PlantTwin Enterprise 3.0 - From P&ID Drawings to a
Living Digital Twin*. Tagline. The permanent demo URL at the bottom.

> Every plant has the same problem in a different language. The truth about the
> plant is scattered across things that do not talk to each other. The P&ID lives
> in a PDF. The instrument register lives in a spreadsheet. Maintenance history
> lives in somebody's head. So when a pressure transmitter starts to drift, nobody
> finds out from the drawing - they find out from the alarm. Or from the leak.
>
> We fix that. This is **PlantTwin Enterprise 3.0**: we turn engineering drawings
> into an interactive, traceable digital plant.

---

## 0:30 - 1:15 - What it is: the engineering digital thread

**On screen: `/dashboard`.** Point at the metric row, then the live strip.

> This is WTP-001, a water-treatment demonstration plant. Three drawings, eight
> pages, thirty-eight tags extracted, forty-one equipment records, thirty-five
> mapped to 3D - ninety-two point one percent coverage. Every figure is a row
> count you can query, not a marketing number. The readings at the top tick once
> per second.
>
> Every tag is a thread. One tag on the drawing links to its register record, its
> manufacturer reference, its 3D object, its PLC channel, its control loop, its
> process relationships, its simulation data, its audit finding and its revision
> history. Click one tag and you walk the whole **engineering digital thread**.
> No more "which revision is this?" No more "is this the transmitter on sheet
> three?"

---

## 1:15 - 2:00 - 3D plant and 3D process simulator

**On screen: `/plant`, then `/simulator` - pick "P-101A trip" and press Start.**

> Now walk that thread into the plant. These are **material replicas**, not vendor
> CAD: the register says TK-201 is HDPE, so it renders as HDPE; HX-101 has
> stainless tubes and a carbon-steel shell, and the model shows you exactly that.
>
> Then we make it behave. Four coupled process variables - flow, level,
> temperature, pressure. Four working PID loops. Fifteen fault scenarios. Watch:
> pump P-101A trips. [Start] The tank level starts to climb, discharge pressure
> falls, the controller reacts - every needle, every liquid surface, every rotor
> is driven by the same state vector the trends read. When the deviation hits, the
> alarm fires and the investigation ranks candidate causes by the evidence behind
> each one. Try FCV-101 stuck at thirty percent, or a transmitter zero drift. You
> are not reading about the plant. You are watching the plant.

---

## 2:00 - 2:40 - Virtual commissioning and calibration

**On screen: `/commissioning` and `/plc`, then `/calibration`.**

> Before anything goes in front of an operator, you commission it. The virtual
> commissioning studio runs a **software PLC** - clearly labelled virtual - with
> ten executable logic blocks, 4-20 mA scaling to raw counts, and eight-step
> startup and shutdown sequences. It ships a twenty-two-type instrument library,
> a loop-check lab with ten signal faults, and an acceptance suite that comes out
> **16 out of 16 PASS** - every PASS executed by the model, never typed in by
> hand. You can prove a loop, break it and fix it without a shutdown window,
> without a real PLC, and without touching a live plant.

---

## 2:40 - 3:25 - Sensor health and replacement audit

**On screen: `/sensor-health`.**

> This is the page that pays for the platform. The audit takes real field devices
> - twenty-one of them - and applies deterministic engineering rules: as-found
> calibration error against the instrument's own tolerance, error ratio against
> two times tolerance, and simulated service age against nominal life. It does
> not just say "something is wrong". It sorts the whole plant: replace PT-101,
> PT-102 and LT-102. Plan DPT-101. Recalibrate eleven. Six are fine. Eight tags
> are recorded as fourteen defect rows - and a work order, **WO-4236**, is
> already raised for the PI-102 loop. No black box, no model to trust: the page
> shows the rule and the numbers behind every verdict. A technician walks out
> with Monday's list.

---

## 3:25 - 4:05 - Agents, audit findings and reports

**On screen: `/thread`, `/agents`, `/reports`.**

> Behind the pages, a seven-step agent workflow reads the drawings and the
> register and records what it finds: thirty-five findings across six categories
> - missing manufacturer references, revision-removed items, unmapped 3D objects,
> duplicate tags. Revisions are computed, not guessed: nineteen changes between
> Rev A and Rev B. Where the extraction is uncertain, the item is flagged for
> human review with a confidence score, and a correction is attributed to whoever
> made it while the original is preserved. And it all comes out as a report
> package: PDF, spreadsheet and slide deck, in one click.

---

## 4:05 - 4:35 - Live demo and honesty

**On screen: back to `/simulator`, still running; or the demo URL.**

> One note on the demo: the link on screen is a permanent GitHub Pages build. It
> opens on its own, runs a browser-side 1 Hz telemetry engine, and every other
> answer comes from a captured snapshot of the real API - and when the live
> backend is reachable, it transparently uses the real backend instead. No
> install, no tunnel required.
>
> And let me be precise about what this is. It is **decision support**, not a
> safety certification. The PLC is virtual. The data is synthetic, and the
> interface says simulated on every page that shows it. The findings are flagged
> for human verification; the acceptance results are executed, not asserted.

---

## 4:35 - 5:00 - Close

**On screen: title slide with the two links.**

> Plants do not need another dashboard. They need the engineering thread to
> survive the handover - from drawing, to simulation, to commissioning, to the
> technician on the floor. PlantTwin Enterprise 3.0 gives you that thread, a
> plant that behaves, and a list of what to fix first.
>
> Experience the plant. Understand the process. Control the simulation.
> The repo and the live demo are on screen. Thank you.

---

## Delivery notes

- **Pace:** 0:00-0:30 is yours; then one tab, one idea, one number. Do not rush
  the sensor-health list - the three replaces, the work order ID and "Monday's
  list" are what the audience remembers.
- **Clicks are cues.** Start the simulator scenario *before* the sentence ends so
  the numbers are already moving while you say "You are watching the plant."
- **One number per claim.** If asked "how many?": 3 drawings, 8 pages, 38 tags,
  41 equipment records, 92.1 % mapping coverage, 35 audit findings, 19 revision
  changes, 16/16 acceptance tests, 15 scenarios.
- **If the projector has no internet:** the same bundle runs locally from the
  repo (`START.bat`, web on `:4173`, API on `:8000`).
- **Questions about tools, advantages or limitations:** do not improvise a list -
  answer from `tools-advantages-disadvantages.md`, which is kept separate from
  this script on purpose.
