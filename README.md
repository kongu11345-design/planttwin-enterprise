# PlantTwin Enterprise — P&ID Intelligence 3.0

**Experience the Plant. Understand the Process. Control the Simulation.**

PlantTwin Enterprise is an AI-assisted industrial digital engineering platform. It turns
engineering drawings into an interactive, traceable digital plant: every equipment tag is
linked to its drawing location, instrument/equipment register record, manufacturer
reference, 3D object, PLC channel, control loop, process relationship, simulation data,
audit findings and revision history — the **engineering digital thread**.

Version 3.0 adds the four-variable process simulation (flow, level, temperature,
pressure), four working PID loops, 15 fault scenarios, a virtual commissioning studio with
a software PLC, a 22-type instrument library, calibration and loop-check labs, and a
black/light industrial theme system.

> Decision-support and engineering documentation system. It does **not** certify safety,
> does **not** replace qualified engineering approval, and is **not** connected to any
> live PLC, DCS or SCADA system. All plant data and all test results are simulated.

---

## Live prototype

**Live telemetry page (all 34 instruments, 1 Hz, deltas, trends):** <https://kongu11345-design.github.io/planttwin-enterprise/live-data/>

<!-- LIVE-URL:START -->
**Permanent live demo (opens independently, no tunnel required):** <https://kongu11345-design.github.io/planttwin-enterprise/>

**Full live backend via the current tunnel:** <https://96b8fec1d715e2a9-103-170-161-11.serveousercontent.com/?serveo-skip-browser-warning=true>

Quick links: [Dashboard](https://kongu11345-design.github.io/planttwin-enterprise/dashboard/) | [Live data](https://kongu11345-design.github.io/planttwin-enterprise/live-data/) | [3D Simulator](https://kongu11345-design.github.io/planttwin-enterprise/simulator/) | [3D Plant](https://kongu11345-design.github.io/planttwin-enterprise/plant/) | [Sensor health](https://kongu11345-design.github.io/planttwin-enterprise/sensor-health/) | [Settings](https://kongu11345-design.github.io/planttwin-enterprise/settings/) | [Live backend dashboard](https://96b8fec1d715e2a9-103-170-161-11.serveousercontent.com/dashboard?serveo-skip-browser-warning=true) | [API docs](https://96b8fec1d715e2a9-103-170-161-11.serveousercontent.com/docs?serveo-skip-browser-warning=true)

*The GitHub Pages demo is a static build with a browser-side 1 Hz telemetry engine and bundled API fixtures: it opens and keeps ticking on its own, and connects to the live FastAPI backend automatically whenever the tunnel below is reachable. The Serveo quick tunnel runs the full FastAPI + SQLite stack from the operator's workstation, verified 2026-12-23 21:24; a watchdog (keep-live.ps1) restarts the API, web preview and tunnel if any of them stop, and rewrites this block + gh-pages pi-base.json when the tunnel URL changes. The free Serveo quick-tunnel hostname rotates on restart; if the tunnel link is stale, use the permanent demo or open the repo README.*
<!-- LIVE-URL:END -->

The **permanent demo** is a static GitHub Pages build of the full React SPA (29 routes) served
from the `gh-pages` branch. Live values live in the always-on header ticker (six key instruments
with per-scan deltas, visible on every route), the 1 Hz strip on the dashboard, the dedicated `/live-data`
page (all 34 instruments with per-scan deltas, 24-scan trends and a scan log) and on the
sensor-health, PLC and simulator pages: a browser-side port of the API's deterministic
telemetry generator advances every reading once per second from a captured plant snapshot, and
every other API call is answered from captured fixtures with in-memory mutation handlers. When
`gh-pages` `api-base.json` points at a reachable tunnel, the same demo forwards `/api/*` to the
real FastAPI backend and falls back to the in-browser engine if it disappears. Built with
`npm run build:static` (`dist-static/`) in `apps/web` and published with
`python scripts/publish_gh_pages.py`; the normal `npm run build` (`dist/`) is kept separate so
the preview server behind the tunnel always serves the full application.
- **Backend attach on the Pages demo:** the probe waits 4 s for `/api/health` (a cold quick tunnel
  can take 1-4 s) and retries at 4/8/15/30 s until the backend answers. The sidebar shows
  `backend: attached` with the host, or `backend: in-tab · retrying`. When attached, every
  forwarded `/twin/live` scan is mirrored into MongoDB Atlas (`rikash.live_scans`, TTL-indexed)
  by the API's optional sidecar (`MONGODB_TELEMETRY_ENABLED=true` in `apps/api/.env`).

The **tunnel URL** is the **full application** — React frontend + FastAPI backend + seeded SQLite
database — running on the operator's workstation. Verified through the public hostname with
headless Chrome: `/` redirects to `/dashboard`, `/sensor-health` shows the simulated audit
(PT-101, PT-102, LT-102 flagged), `/simulator` renders the WebGL canvas, 15 API calls answered
with 0 errors and 0 console errors.

- **How the permanent demo works:** `apps/web` builds with `--mode staticdemo` (`base`
  `/planttwin-enterprise/`, `404.html` and a directory per SPA route for direct deep links). `src/demo/staticDemo.ts` installs a
  `window.fetch` interceptor before React renders: `GET /api/projects/1/twin/live` is generated at
  1 Hz from the captured scan using the same per-tag noise/jitter as `apps/api/app/twin/live.py`;
  all other GETs, mutable lists and the simulator endpoints are served from the bundled fixtures
  in `public/demo/` (captured by `scripts/capture_demo_fixtures.py`) with in-browser state.
  When a backend is attached, each `/twin/live` poll is forwarded with a 700 ms deadline so the
  display keeps its 1 s cadence (a slow poll falls back to the in-tab engine for that tick); other
  calls get 2 s. Two consecutive misses open a circuit — 45 s for live polls (so a recovered
  backend re-attaches without a reload), 5 min for everything else.
- **How the tunnel works:** one tunnel points at the Vite preview server on port 4173, which
  proxies `/api/*` to FastAPI on 8000 (`preview.proxy` in `apps/web/vite.config.ts`), so the UI
  and the API share one origin. The free Serveo tunnel shows a click-through warning page to
  browsers; the `?serveo-skip-browser-warning=true` parameter sets the bypass cookie and
  redirects to the clean URL. If you ever land on **Serveo Browser Warning**, press
  **Continue to Site**.
- **What the tunnel is not:** a hosting deployment. The tunnel is alive only while the operator's
  machine and the tunnel process stay up, and a free tunnel URL changes when it restarts. The
  permanent Pages demo is independent of it; re-run `share-public.ps1` (under *Run the
  prototype*) to open a fresh tunnel, verify it, rewrite this section and push.
- **Permanent full-stack hosting:** deploy the `Dockerfile` / `docker-compose.yml` image to any
  container host — the app needs no external service and no API key.

---

## What is in this repository

| Path | Contents |
| --- | --- |
| `apps/api` | FastAPI backend: document engine, 7-agent orchestrator, twin package (process model, PID, PLC, commissioning, instrument library), reporting, observability; `tests/` pytest suite and `smoke.py` end-to-end check |
| `apps/web` | React 19 + TypeScript + Vite + React Three Fiber frontend (29 routes); `src/plant/layout.test.ts` vitest suite |
| `sample-data` | Generated on first boot: `pid-drawings/WTP-PID-001_RevA.pdf`, `_RevB.pdf`, `general-arrangement/WTP-GA-001.pdf` |
| `scripts` | `check_physics.py` headless physics regression |
| `docs` | Architecture, data model, agent workflow, assumptions, deployment, attribution, demonstration script |
| `Dockerfile`, `apps/*/Dockerfile`, `docker-compose.yml` | Container builds |
| `.github/workflows/planttwin-ci.yml` | CI at the repository root: backend tests, frontend build, compose build |

---

## Routes (29)

**Process** — `/landing` (public landing; `/` redirects to `/dashboard`) · `/dashboard` ·
`/live-data` (all 34 instruments at 1 Hz, with per-scan deltas, 24-scan trends and a scan
log) · `/plant` (3D twin) · `/simulator` (3D process simulator) · `/loops` (control loops and
PID lab) · `/alarms` (alarm investigation) · `/flow` (process flow tracer) · `/replay`
(trace replay) · `/efficiency` (plant efficiency)

**Engineering** — `/pid` (P&ID viewer) · `/registers` · `/library` (equipment library) ·
`/thread` (digital thread) · `/revisions` · `/documents` (document register)

**Commissioning** — `/commissioning` (studio) · `/plc` (virtual PLC) · `/calibration` ·
`/sensor-health` (replacement audit) · `/cause-effect` · `/maintenance` · `/training`

**Operations** — `/agents` · `/audit` · `/reports` · `/ops` · `/settings` · `/login`

### Sensor health & replacement audit

`GET /api/projects/{id}/twin/sensor-health` (page `/sensor-health`) ranks every field
device (transmitters, gauges, analysers, valves — 21 instruments) by:

- **as-found calibration error** from the same synthetic five-point record as the
  Calibration Lab, compared with the instrument's own accuracy tolerance;
- **simulated service age** from a deterministic vintage (2012–2024) against a nominal
  life (transmitter 10 y, analyser 8 y, gauge 8 y, valve 12 y);
- **register/document findings** already seeded for the tag (duplicate tag, missing
  manufacturer reference, unmapped 3D object, revision removed, …).

Rules: `replace` (error > tolerance and > 2× tolerance), `recalibrate` (error > tolerance,
within 2×), `plan_replacement` (in tolerance but aged past service life), `ok`. Every
number is labelled **simulated** — the vintage is a stand-in for an asset register the
demonstration does not have. Each item lists the replacement description and can raise a
work order directly.

### Interface colour and theme

Dark (default) and light themes are persisted in `localStorage` (`pt_theme`). The accent
colour is independent: six presets (Ultraviolet default `#8B5CF6`, Signal amber, Ice teal,
Hot rose, Acid lime, Molten orange) plus any custom `#RRGGBB` in **Settings → Appearance**
or the header swatches. `AppContext` derives a 300/400/500/600 ramp and an ink colour
(white or near-black by luminance) into CSS variables, persisted as `pt_accent`, so
buttons, links, focus rings, charts, SVG instrument art and the 3D selection highlight
all follow the choice. Status colours (green / amber / orange / red) stay fixed so alarm
meaning never changes.

### 3D material replicas

`src/plant/materials.ts` maps each `equipment.material` value recorded in the register to
a PBR descriptor: SS316 (wetted pipework, valves, instrument housings), SS304 (cabinets,
HMI), painted cast iron (pump/motor frames, blower), CS + epoxy liner (TK-101, TK-102,
FLT-101 — translucent shell showing the green liner), HDPE (TK-201 natural translucent),
PVDF (DP-201/FT-201/NRV-201 off-white), SS316 tubes / CS shell (HX-101, shell tints with
temperature), concrete with acid-resistant coating (CIV-001). The scene adds in-scene
image-based lighting built from lightformers (no external HDR download), a soft key light
with shadows, contact shadows and a procedural concrete yard texture. Shapes remain
original parametric replicas, not vendor CAD; the material legend is in the `/plant`
sidebar and the material + designation + note appear in the equipment properties panel.

---

## Reference facility

**WTP-001 Industrial Water Treatment Demonstration Plant** — raw water intake → storage →
pumping → filtration → chemical dosing → temperature skid → treated water storage →
distribution. Seven zones (A–G), ISA-5.1 instrument tags (`PT-101`, `FT-102`, `FCV-101`,
`TCV-101`, …), a PLC/RIO/HMI/SCADA automation zone and supporting civil infrastructure.

| Zone | Contents | Equipment |
|---|---|---|
| 01 Raw Water Intake | TK-101, P-101A/B, ST-101, FT-101, PT-101, PI-101, FV-101, NRV-101 | 9 |
| 02 Filtration | FLT-101, FCV-101, FT-102, DPT-101, FV-102, PI-102 | 6 |
| 03 Chemical Dosing | TK-201, DP-201, LT-201, FT-201, NRV-201 | 5 |
| 04 Temperature Skid | HX-101, TCV-101, TT-101, TI-101, TIC-101, P-101C | 6 |
| 05 Treated Water Storage | TK-102, LT-102, PT-102, P-102, FT-103, FCV-102 | 6 |
| 06 Control Room | PLC-001, RIO-001, HMI-001, SCADA-001, SW-001, JB-101 | 6 |
| 07 Infrastructure | CIV-001..003 (pipe rack, platform, cable tray) | 3 |

41 equipment records, 38 tags, 35 mapped to 3D → **92.1 %** mapping coverage.

---

## The four-variable process model

One state vector, four coupled variables, integrated at 1 s steps in
`apps/api/app/twin/process.py`.

| Variable | Model | Instruments |
|---|---|---|
| **Flow** (m³/h) | pump curve `Q² = (8.5·speed²·health − 0.5)/(0.0008 + R)`, with `R` from pipe friction, valve position, strainer and filter dP; recirculation splits off `q_process = q_pump·(1 − 0.45·pcv/100)` | FT-101, FIC-101, FCV-101, FT-102, FT-103 |
| **Level** (% and m) | `dV/dt = Qin − Qout` on an 8 m × 400 m³ tank; LSLL-101 below 8 % trips P-101A | LT-101, LI-101, LIC-101, LCV-101 |
| **Temperature** (°C) | energy balance across HX-101 with `UA_MAX_KW_PER_K = 60`, ambient loss and a cooling-failure decay to a 30 °C floor at 0.35 °C/s | TT-101, TI-101, TIC-101, TCV-101, HX-101 |
| **Pressure** (bar, gauge) | pump discharge minus line, valve and filter losses; PIC-101 opens PCV-101 to recirculation to hold 6.2 bar | PT-101, PI-101, DPT-101, PIC-101, PCV-101 |

**Normal operating point** after the 600-step priming run: 55.0 m³/h · 53.3 % · 34.3 °C ·
6.08 bar · FCV 59.2 % · TCV 31.8 % · filter dP 0.17 bar · 0 alarms.

### Control loops

| Loop | Chain | Direction |
|---|---|---|
| FIC-101 | FT-101 → FIC-101 → FCV-101 | direct (`error = SP − PV`) |
| LIC-101 | LT-101 → LIC-101 → LCV-101 | direct |
| TIC-101 | TT-101 → TIC-101 → TCV-101 → HX-101 | direct |
| PIC-101 | PT-101 → PIC-101 → PCV-101 | reverse (recirculation opens to lower pressure) |

Each loop has positional-form PID with integral anti-windup, output clamping, MAN/AUTO
bumpless transfer, and step metrics (rise, overshoot, settling time, steady-state error).
A `DEV-{loop}` alarm is raised when a loop output saturates while PV is more than 8 % of
span off setpoint.

### 15 scenarios

`normal` · `fcv_stuck` (30 %) · `pump_trip` · `high_level` · `low_level` · `pipe_blocked`
· `pt_drift` · `pressure_rise` · `tcv_fail` (frozen at 12 %) · `cooling_loss` ·
`ft_disconnect` · `filter_dp_rise` · `dosing_low` · `lt_stuck` · `pump_decay`

---

## Virtual commissioning

`apps/api/app/twin/plc.py` and `commissioning.py` implement a **software** controller, not a
connection to one.

- **Racks** — main process rack and dosing/temperature rack; CPU, power supply, AI, AO, DI,
  DO and comms modules with configurable channels.
- **Tag database** — `PT101_AI`, `LT101_AI`, `FT101_AI`, `TT101_AI`, `FCV101_AO`,
  `P101_START_DO`, `P101_RUN_DI`, `P101_TRIP_DI`, mapped to 11 AI / 6 AO / 8 DO channels.
- **Scaling** — 4–20 mA ↔ 0..27648 raw counts, derived from each instrument's configured
  range, not a fixed span.
- **Logic** — 10 executable blocks (AND/OR/NOT, rising/falling edge, TON/TOF, counters,
  comparisons, analog scaling). An expression that fails to parse is reported as
  `ExprError` against that block and de-energises its output — the engine never guesses.
- **Sequences** — 8-step startup and shutdown SFC-style sequences with entry, action,
  transition, timeout and failure response.
- **Loop check lab** — 10 signal faults (open circuit, short, reversed polarity, wrong
  scaling, stuck at 4 mA, ground loop, drift, wrong sensor type, intermittent, spike).
- **Valve stroke** — 10 positions up and down, position error measured.
- **Pump commissioning** — start permissive, run feedback, standby auto-start, dry-run
  protection.
- **Acceptance suite** — 16 tests over AI scaling, AO scaling, stroke, step response and
  alarm behaviour. **16/16 PASS**, computed by execution.

Every record carries `simulated: true` and a note stating it is a virtual commissioning
record, not a witnessed FAT/SAT.

---

## Quickstart (local)

```bash
# Backend
cd apps/api
python -m venv .venv && .venv\Scripts\activate      # Windows
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Frontend (second terminal)
cd apps/web
npm install
npm run dev            # http://localhost:5173  (proxies /api to :8000)
```

The API seeds the WTP-001 demo project on first boot. Open the web app and the dashboard
loads with real seeded metrics.

---

## Tests

```bash
cd apps/api && python -m pytest -q            # tag rules, extraction on real PDFs, simulator
cd apps/api && python smoke.py                # fresh temp DB, exercises every router, prints SMOKE OK
cd apps/web && npm test                       # plant layout invariants
cd apps/web && npm run build                  # tsc --noEmit + vite build
python scripts/check_physics.py               # headless physics regression across all scenarios
```

---

## Verified in this build

Measured against a live `uvicorn` instance and a built bundle, not asserted.

| Check | Result |
|---|---|
| `GET /api/health` | `{"status":"ok","database":"ok","llm_enabled":false,"version":"3.0.0"}` |
| Seed | 1 project, 3 drawings, 8 pages, 38 tags, 41 equipment, 35 mapped → 92.1 % coverage |
| Extraction | Rev A 57 candidates, Rev B 23, all native text at 0.97 confidence, 0 in review |
| Agent workflow | 7 steps, status `completed` |
| Findings | 35 across 6 categories: `missing_manufacturer_reference` 22, `revision_removed` 6, `unmapped_3d_object` 3, `duplicate_tag` 2, `missing_register_entry` 1, `description_mismatch` 1 |
| Revisions | 19 computed changes Rev A → B |
| Twin instruments | 34 instruments, 22 library types, 25 PLC channels (11 AI / 6 AO / 8 DO), 10 logic blocks |
| Acceptance suite | 16/16 PASS, executed live |
| Loop check / stroke / pump | 10 fault cases, 10 stroke positions PASS, 4 pump checks |
| Calibration | 5 points, as-found `ADJUST`, as-left record issued |
| Twin health | 63.5 % completeness from transparent rules |
| Reports | PDF 8.8 KB · XLSX 20.4 KB · PPTX 43.3 KB |
| Simulation | primed at 55.0 m³/h, run IDs `SIM-…`, fault run raises `DEV-FIC-101` at 90 s |
| Frontend | `tsc --noEmit` clean, `vite build` succeeds, 8 vitest tests pass |
| Browser | headless Chrome loaded all 29 routes: 0 console errors, 0 page errors, WebGL canvas on `/plant` and `/simulator` |
| Physics | `check_physics.py` green across all 15 scenarios |

---

## Screenshots

Captured from the built bundle against the live API by headless Chrome, committed in
`docs/screenshots/`.

| Dashboard (dark, Ultraviolet accent) | 3D Process Simulator running |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![3D process simulator](docs/screenshots/simulator-running.png) |

| Fault injection + investigation | Sensor health & replacement audit |
| --- | --- |
| ![Simulator fault](docs/screenshots/simulator-fault.png) | ![Sensor health](docs/screenshots/sensor-health.png) |

| 3D plant — material replicas | Heat exchanger (SS316 tubes / CS shell) |
| --- | --- |
| ![3D plant materials](docs/screenshots/plant3d-materials.png) | ![HX-101](docs/screenshots/plant3d-hx.png) |

| Accent colour picker (any `#RRGGBB`) | Light theme |
| --- | --- |
| ![Settings accent](docs/screenshots/settings-accent.png) | ![Light theme](docs/screenshots/theme-light.png) |

More captures in `docs/screenshots/`: `landing` · `login` · `plant` · `plant3d-hdpe` ·
`simulator` · `loops` · `alarms` · `pid` · `registers` · `library` · `thread` ·
`revisions` · `documents` · `commissioning` · `plc` · `calibration` · `cause-effect` ·
`process-flow` · `process-flow-fault` · `replay` · `efficiency` · `agents` · `audit` ·
`maintenance` · `training` · `reports` · `operations` · `settings` · `theme-dark` ·
`theme-light-efficiency` · `accent-rose`.

## Run the prototype

The GitHub link is the source and documentation; the live app runs locally (the FastAPI
backend is a process, not a static site):

```powershell
# from a clone of the repository root (the folder containing START.bat)
cd apps\api; python -m pip install -r requirements.txt; cd ..
cd apps\web; npm install; npm run build; cd ..
.\START.bat
# web http://localhost:4173  ·  api http://localhost:8000/docs
```

The database seeds itself on first API start (41 equipment records, 38 tags, 35 findings,
loop configuration, agent runs) — no migration step and no external service required.

Manual start:

```powershell
# terminal 1
cd apps\api
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
# terminal 2
cd apps\web
npm install
npm run build
npm run preview -- --port 4173
```

Requires Python 3.11+ and Node 20+. No API keys are needed; the LLM agents fall back to
their deterministic local logic and the UI labels that state.

### Share the prototype on a public URL

```powershell
powershell -ExecutionPolicy Bypass -File .\share-public.ps1
```

`share-public.ps1` starts the API and the web preview if they are not running, opens a public
tunnel to port 4173 (serveo.net first, then cloudflared quick tunnel with retries, then
localhost.run), waits until `<tunnel>/api/health` returns `{"status":"ok"}`, rewrites the
**Live prototype** block above and `LIVE_DEMO.md`, commits, and - when `GITHUB_TOKEN` is set
(or `-Token` is passed) - pushes the PlantTwin-only history to GitHub as `main`. Use
`-NoPush` to only print the URL, `-Provider serveo|cloudflared|lhr` to pick the tunnel.
Keep the window open while the link is shared; closing it ends the public URL. Free tunnels
rotate their hostname on restart.

### Keep the public link alive (watchdog)

```powershell
powershell -ExecutionPolicy Bypass -File .\keep-live.ps1
```

`keep-live.ps1` is a resident watchdog: every 15 s it checks the API (`:8000`), the web
preview (`:4173`) and the serveo tunnel from the public side (`<tunnel>/api/health`), and
restarts whichever one stopped. The tunnel is only rotated after 3 consecutive failed public
checks (or a dead ssh process), so a slow page load through the free tunnel never triggers a
restart. When the tunnel returns with a new hostname it rewrites the
**Live prototype** block above and `LIVE_DEMO.md`, commits, and pushes (`main`). It is
idempotent and single-instance (named mutex), logs to
`%LOCALAPPDATA%\planttwin-live\keep-live.log` and keeps its state in `state.json` there.
The GitHub token is read from `%LOCALAPPDATA%\planttwin-live\config.json`
(`{ "githubToken": "ghp_...", "branch": "main" }`) and is never stored in the repository.
While it runs it also asks Windows to stay out of idle sleep (`SetThreadExecutionState`,
`ES_SYSTEM_REQUIRED`); the display may still turn off, and a manual Sleep or closed lid
still suspends the machine.

To survive reboot/logoff on Windows, register it as a logon task (the workstation used for
the live demo has this task installed as **PlantTwin Keep Live**):

```powershell
$action  = New-ScheduledTaskAction -Execute "powershell.exe" -Argument '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $PWD 'keep-live.ps1') + '"'
$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -Hidden
Register-ScheduledTask -TaskName "PlantTwin Keep Live" -Action $action -Trigger $trigger -Settings $settings -Principal (New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited) -Force
Start-ScheduledTask -TaskName "PlantTwin Keep Live"
```

A free tunnel rotates its hostname when it reconnects; the watchdog follows it and republishes
the README so the GitHub link always points at the current tunnel. For a URL that never
changes, deploy the `Dockerfile` to a host, or reserve a serveo subdomain (register the SSH
key from `~/.ssh/planttwin_serveo.pub` at console.serveo.net, then forward
`-R planttwin:80:127.0.0.1:4173`).

---

## Docker

```bash
docker compose up --build
# web http://localhost:5173, api http://localhost:8000/docs
```

The Dockerfile, `docker-compose.yml`, `apps/api/Dockerfile` (with `HEALTHCHECK`) and
`apps/web/Dockerfile` + `nginx.conf` are authored and wired; the image build itself was
**not executed on this workstation** because Docker is not installed there. CI runs the
compose build on every push.

---

## Environment

Copy `.env.example` to `.env`. The LLM provider is optional; without a key the agent
pipeline runs deterministic validation only and reports `llm: disabled` in every run —
never a fabricated AI result. Every simulation, commissioning and control feature works
without a model provider.

**MongoDB (optional sidecar).** The core store stays SQLAlchemy (SQLite by default).
An optional MongoDB Atlas sidecar can archive 1 Hz live scans and simulation run
documents; leave `MONGODB_URI` blank to disable it. The step-by-step setup — Atlas
signup, cluster, database user, IP access list, connection string (SRV or legacy
multi-host), `.env`, optional `pymongo[srv]` install, `tools/mongo_check.py` and the
`/api/health` `mongodb` field — is in [`docs/mongodb-setup.md`](docs/mongodb-setup.md).
To read the data in Atlas: **Database → Data Explorer → Cluster0 → `rikash` →
`live_scans`** (`_healthcheck` is a temporary canary and always shows 0 documents;
see [section 9b](docs/mongodb-setup.md#9b-viewing-live-data-in-atlas-data-explorer)).
A Node.js driver wrapper (official `mongodb` package) lives in
[`apps/mongo-node/`](apps/mongo-node/README.md).

---

## Deployment (Infriqa)

See `docs/deployment-guide.md`. The repo declares framework, start commands, ports, health
endpoints, persistent storage and model-endpoint configuration so Infriqa Managed / Studio
can discover the architecture. The **Live prototype** section lists the currently provisioned
public tunnel URL (temporary, served from the operator's workstation); a permanent hosting
URL has not been provisioned yet, and no Infriqa API is invented or called.

---

## Honesty contract

- Verified manufacturer specifications only; unknown values render as `—`, never invented.
- Instrument illustrations are drawn SVG technical art, labelled illustrative, never passed
  off as manufacturer CAD or photography.
- OCR/AI uncertainties are flagged for human verification.
- Simulator values, commissioning records, FAT/SAT results and calibration certificates are
  labelled **SIMULATED** everywhere they appear.
- Every acceptance criterion is evaluated by running the model; no PASS is written by hand.
- Operational metrics are measured, not decorative.
- No uptime, savings, carbon or performance figure is claimed anywhere it was not measured.
- Synthetic drawings are watermarked `SYNTHETIC DEMONSTRATION DOCUMENT`.

---

## Licence

MIT — see `LICENSE`.
