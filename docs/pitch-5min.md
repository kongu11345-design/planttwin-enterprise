# PlantTwin Enterprise 3.0 — 5-minute pitch

**Total: 5:00.** Spoken text is ~700 words — at a calm 140–145 words per minute that is
about 4:50, leaving room for breath and clicks. Bracketed lines are stage directions,
not spoken. Keep the live prototype open in four tabs before you walk on:
`/dashboard`, `/plant`, `/simulator`, `/sensor-health` (all links in the README's
**Live prototype** block; first load through the tunnel takes ~10–20 s, so pre-load them).

---

## 0:00 – 0:30 · Hook — no slide, just you

> Every plant I have ever walked into has the same problem in a different language.
> The truth about the plant is scattered across things that do not talk to each other.
> The P&ID lives in a PDF. The instrument register lives in a spreadsheet. And the
> maintenance history lives in somebody's head. So when a pressure transmitter starts
> to drift, nobody finds out from the drawing — they find out from the alarm. Or from
> the leak.
>
> We fix that. This is **PlantTwin Enterprise**: we turn engineering drawings into an
> interactive, traceable digital plant.

---

## 0:30 – 1:15 · What it is — [tab: Dashboard]

> This is WTP-001, a water treatment plant: three drawings, eight pages, thirty-eight
> tags extracted, forty-one equipment records, ninety-two percent mapping coverage —
> every one of those is a row count you can query.
>
> And every tag is a thread. One tag on the drawing is linked to its register record,
> its manufacturer reference, its 3D object, its PLC channel, its control loop, its
> process relationships, its simulation data, its audit finding, and its revision
> history. Click one tag and you walk the entire **engineering digital thread**.
> No more "which revision is this?" No more "is this the transmitter on sheet three?"
>
> And where the drawing is ambiguous, you do not guess: click the box, see its confidence,
> correct the description — and the correction is attributed to you, with the original
> preserved.

---

## 1:15 – 2:00 · The plant — [tab: 3D Plant]

> Now walk that thread into the plant. These are **material replicas**, not vendor CAD.
> The register says TK-201 is HDPE — so it renders as HDPE. It says HX-101 has stainless
> tubes and a carbon-steel shell — so the model shows you exactly that, with real
> materials, lighting and contact shadows. A digital twin that reads like equipment,
> not clip art.

---

## 2:00 – 2:50 · The process — [tab: 3D Process Simulator → pick "P-101A trip" → Start]

> Then we make it behave. Four process variables — flow, level, temperature, pressure.
> Four working PID loops. Fifteen fault scenarios. Let me pick one: pump P-101A trips.
> [Start] Watch what happens. The level in the tank starts to climb. Discharge pressure
> falls. The controller reacts — and every needle, every liquid surface, every rotor is
> driven by the same state vector the trends read. When the deviation hits, the alarm
> fires and the investigation ranks the candidate causes by the evidence that produced
> each one — the AI writes the sentence, it never invents the fault. Now try FCV-101
> stuck at thirty percent, or a pressure transmitter zero drift. You are not reading
> about the plant. You are watching the plant.

---

## 2:50 – 3:30 · Commissioning — [tab: Virtual Commissioning / Calibration]

> And before anything goes in front of an operator, you commission it. The virtual
> commissioning studio runs a software PLC — clearly labelled virtual — with
> cause-and-effect logic, a calibration lab, a loop-check lab, and a twenty-two-type
> instrument library. You can prove the loop, break it, and fix the logic without a
> shutdown window, without a real PLC, and without any risk to the plant.

---

## 3:30 – 4:20 · Sensor health — [tab: Sensor Health] — the money moment

> This is the page that pays for the platform. The sensor audit takes the instrument
> register — twenty-one instruments — and applies deterministic engineering rules:
> is the error outside tolerance, how does it compare with the calibration ratio, how
> does the age compare with service life. It does not just say "something is wrong."
> It sorts the whole plant: replace PT-101, PT-102 and LT-102. Plan DPT-101.
> Recalibrate eleven. Six are fine. Eight tags recorded as fourteen defect rows — and
> a work order, **WO-4236**, already raised for the PI-102 loop. No black box, no model
> to trust — the page shows the rule and the numbers behind every verdict. A technician
> walks out with Monday's list.

---

## 4:20 – 4:45 · The honesty beat

> Let me be precise about what this is. It is decision support — not a safety
> certification. The PLC is virtual. The data is synthetic, and the interface says
> simulated on every page that shows it. No API keys. It runs on a laptop. The tests
> are green. And the source is on GitHub.

---

## 4:45 – 5:00 · Close

> Plants do not need another dashboard. They need the engineering thread to survive the
> handover — from drawing, to simulation, to commissioning, to the technician on the
> floor. Experience the plant. Understand the process. Control the simulation.
> Thank you.

---

## Delivery notes

- **Pace:** 0:00–0:30 is yours; then one tab, one idea, one number. Do not rush the
  sensor-health list — the three replaces, the work order ID, and "Monday's list" are
  what the judges remember.
- **Clicks are cues.** Start the simulator scenario *before* the sentence ends so the
  numbers move while you say "You are watching the plant."
- **One number per claim.** If a judge asks "how many?", the dashboard has it: 3
  drawings, 8 pages, 38 tags, 41 equipment records, 92.1 % coverage, 35 audit findings,
  19 revision changes.
- **If the live link fails on stage:** open the GitHub README (screenshots of every
  page are embedded: 3D plant, simulator, sensor health audit, accent colour, light
  theme). Say "the tunnel is reconnecting, here is the same build from the repo" and
  keep moving — never stand silent. If you have the laptop, `START.bat` runs the app
  locally on `:5173` / `:8000`.
- **Before you walk on:** confirm `<tunnel>/api/health` returns `{"status":"ok"}`, keep
  the laptop on mains power, and do not close the terminal/hidden window running the
  watchdog (`keep-live.ps1` restarts the API, the preview and the tunnel automatically).

## Q&A ammunition (one line each)

| question | answer |
| --- | --- |
| Is the PLC real? | It is a virtual software PLC inside the app, labelled virtual; nothing connects to a live PLC, DCS or SCADA. |
| How do we know the audit is right? | The rules are explicit and deterministic on the page: error vs tolerance, ratio ≥ 2.0 for replace, age vs service life for planning; same input always gives the same output. |
| Is the 3D real CAD? | No — material replicas generated from the register's material field: HDPE tank, stainless tubes with carbon-steel shell for the exchanger. |
| Does it need AI or a cloud key? | No. The agent pipeline falls back to deterministic validation; `/api/health` reports `llm_enabled:false` and everything works without a key. |
| How would you deploy it? | The repo ships a `Dockerfile` and `docker-compose.yml`; locally it is Python + Node, no external service, seeded SQLite. |
| Does it scale beyond this plant? | Everything is database-driven — tags, equipment, loops, scenarios, audit rules — the 38-tag plant is just the demo dataset. |
| What about safety? | Decision support only: it does not certify safety and does not replace qualified engineering approval; the UI says so. |
