# PlantTwin Enterprise 3.0 - Tools Used, Advantages and Disadvantages

**Companion to:** [`presentation-5min.md`](presentation-5min.md).
This document is intentionally **separate from the 5-minute script** and has no
time limit. It is the reference for Q&A, technical review and planning.

**Project:** PlantTwin Enterprise 3.0 - P&ID Intelligence / digital twin
**Repo:** <https://github.com/kongu11345-design/planttwin-enterprise>
**Permanent demo:** <https://kongu11345-design.github.io/planttwin-enterprise/>

---

## 1. Tools used

Versions are the pinned ones in `apps/web/package.json` and
`apps/api/requirements.txt` at the time of writing.

### 1.1 Frontend (`apps/web`)

| Tool | Version | What it is used for |
| --- | --- | --- |
| React + React DOM | 19.1 | Component UI for all 29 application routes |
| TypeScript | 5.8 | Type-safe code; `tsc --noEmit` is part of every build |
| Vite | 6.3 | Dev server, production build, preview server; `@vitejs/plugin-react` 4.4 |
| Vite preview proxy | built into Vite | Proxies `/api/*` on port 4173 to FastAPI on port 8000 so one origin serves UI + API |
| React Router DOM | 7.1 | Client-side routing; `BrowserRouter` with `basename` for the GitHub Pages subpath |
| Three.js | 0.170 | WebGL 3D rendering engine |
| React Three Fiber | 9 | React renderer for Three.js - 3D plant and 3D process simulator |
| Drei | 10 | 3D helpers: camera/controls, environment lightformers, contact shadows |
| Tailwind CSS + PostCSS + Autoprefixer | 3.4 / 8.4 / 10.4 | Styling, dark/light industrial theme, accent colour CSS variables |
| Vitest | 2.1.8 | Frontend unit tests (`src/plant/layout.test.ts`, 8 tests) |

### 1.2 Backend (`apps/api`)

| Tool | Version | What it is used for |
| --- | --- | --- |
| Python | 3.11+ | Runtime |
| FastAPI | 0.115.6 | REST API, OpenAPI docs at `/docs` |
| Uvicorn (standard) | 0.34.0 | ASGI server |
| Pydantic + pydantic-settings | 2.10.4 / 2.7.0 | Schemas, validation, environment settings |
| SQLAlchemy | 2.0.36 | ORM / database access |
| SQLite | built-in | Primary database (`data/planttwin.db`), auto-seeded on first boot |
| PyMuPDF | 1.25.1 | Extracts native text/candidates from P&ID PDF drawings |
| Pillow | 11.1.0 | Renders drawing pages to PNG for the P&ID viewer |
| ReportLab | 4.2.5 | PDF report generation (engineering package) |
| openpyxl | 3.1.5 | XLSX report generation |
| python-pptx | 1.0.2 | PPTX report generation |
| httpx | 0.28.1 | HTTP client |
| python-multipart | 0.0.20 | Form/file upload handling |
| pytest + pytest-asyncio | 8.3.4 / 0.25.0 | Backend test suite (12 tests) |

### 1.3 Data and optional services

| Tool / service | Role |
| --- | --- |
| SQLite (via SQLAlchemy) | Primary store for projects, drawings, tags, equipment, findings, loops, PLC, simulations, reports. No external service required. |
| MongoDB Atlas + Compass (optional sidecar) | `pymongo` client; Cluster0 database `rikash` with `_healthcheck`, `live_scans`, `simulation_runs`. Archives 1 Hz live scans and simulation run documents. Purely optional - if unset or down, `/api/health` still reports `status: ok` and nothing breaks. |
| LLM provider (optional) | Agent pipeline uses a configured model when present; without a key it falls back to deterministic validation and reports `llm_enabled: false`. No fabricated AI output. |

### 1.4 Delivery, demo and operations

| Tool | Role |
| --- | --- |
| Git + GitHub (public repo) | Source control; `main` branch is the application/planttwin subtree |
| GitHub Pages (orphan `gh-pages` branch) | Serves the static demo at `/planttwin-enterprise/`; `404.html` handles deep links, `.nojekyll` preserves hashed assets |
| `npm run build:static` (`vite build --mode staticdemo`) | Builds the standalone Pages bundle with `base: /planttwin-enterprise/` |
| `src/demo/staticDemo.ts` | In-browser backend for the static demo: `window.fetch` interceptor, 1 Hz telemetry engine ported from `live.py`, in-memory mutable state, simulator handling, optional backend forwarding |
| `scripts/capture_demo_fixtures.py` | Captures live API fixtures (400 keys incl. drawings, registers, loops, scenarios) and report/drawing assets into `apps/web/public/demo/` |
| `scripts/publish_gh_pages.py` | Pushes the built `dist/` to the orphan `gh-pages` branch and ensures/enables GitHub Pages through the REST API |
| Cloudflare quick tunnel (`cloudflared`) | Public HTTPS URL to the Vite preview (port 4173) -> `/api/*` to FastAPI (8000) for the **full live backend** |
| `keep-live.ps1` (PowerShell watchdog) | Resident loop: health-checks API, preview and tunnel; restarts whichever stops; rotates the tunnel only after 3 failures; rewrites README/LIVE_DEMO and updates `gh-pages` `api-base.json` via GitHub Contents API on URL changes |
| GitHub Actions | CI workflow `.github/workflows/planttwin-ci.yml`: backend tests, frontend build, Docker Compose build |
| Docker / docker-compose | `Dockerfile`, `apps/api/Dockerfile` (with healthcheck), `apps/web/Dockerfile` + `nginx.conf`, `docker-compose.yml` for portable deployment (CI builds; not executed on the author's workstation) |
| Headless Chrome + Puppeteer | Automated audits: all 29 routes, console/page errors, NaN/undefined, live ticking, theme/accent persistence, asset loads, standalone and backend-attached modes |

### 1.5 Engineering domain models inside the app

| Concept | Details |
| --- | --- |
| Reference plant | WTP-001 industrial water treatment plant; 7 zones (A-G); 41 equipment records, 38 tags, 35 mapped to 3D (92.1 %) |
| Process model | 4 coupled variables (flow, level, temperature, pressure) integrated at 1 s steps |
| Control | 4 PID loops (FIC-101, LIC-101, TIC-101, PIC-101) with anti-windup, MAN/AUTO bumpless transfer, step metrics |
| Fault library | 15 scenarios (pump trip, FCV stuck, cooling loss, filter dP rise, transmitter drift, etc.) |
| Virtual commissioning | Software PLC: 2 racks, 25 mapped channels (11 AI / 6 AO / 8 DO), 10 logic blocks, 8-step sequences, 10 signal faults, 10 valve-stroke positions; acceptance suite 16/16 PASS computed by execution |
| Instrument library | 22 instrument types |
| Audit | 35 findings across 6 categories; 19 revision changes (Rev A -> B) |
| Reports | Engineering package as PDF, XLSX and PPTX |

---

## 2. Advantages

1. **One engineering digital thread instead of scattered files.**
   Every tag links drawing location, register record, manufacturer reference, 3D
   object, PLC channel, control loop, process relationship, simulation data,
   audit finding and revision history. Cross-referencing between a PDF, a
   spreadsheet and a technician's memory becomes one click.

2. **Transparent, deterministic logic - no black box.**
   Findings, replacement verdicts and acceptance results come from explicit rules
   shown with their numbers (error vs tolerance, age vs service life, executed
   test results). The same input always yields the same output, and the system
   works with no LLM key and no external API.

3. **The plant actually behaves.**
   The 3D simulator couples flow, level, temperature and pressure with four
   working PID loops and 15 fault scenarios. Every gauge, liquid surface and
   rotor is driven by the same state vector the trends read, so the audience sees
   cause and effect rather than static mock-ups.

4. **Virtual commissioning with no shutdown window and no hardware risk.**
   Software PLC logic, 4-20 mA scaling, sequences, loop-check faults, valve
   stroke and pump checks can be rehearsed and proven on a laptop before touching
   real equipment. The 16-test acceptance suite is executed live, not hand-written.

5. **Sensor health that produces an action list.**
   The audit ranks field devices into replace / plan replacement / recalibrate /
   ok using calibration error, tolerance ratio and service age, and raises work
   orders directly (e.g. WO-4236). It converts a register into Monday's work list.

6. **Complete reporting and traceability.**
   Findings, revisions, agents and reports are linked; the engineering package is
   exportable as PDF, XLSX and PPTX. OCR/AI uncertainties are flagged for human
   verification, corrections are attributed, and originals are preserved.

7. **A permanent demo that needs no server.**
   The GitHub Pages build opens from a fixed public URL, deep links work, and an
   in-browser 1 Hz telemetry engine plus bundled fixtures keep every page alive.
   When the real backend is reachable through the tunnel it automatically attaches
   to it and falls back to the local engine if the tunnel dies. This is a
   zero-cost, always-available showcase.

8. **Very low operational footprint.**
   One SQLite file, auto-seeded on first boot; no API keys required; optional
   MongoDB sidecar for 1 Hz scan/timeline archiving that never becomes a hard
   dependency. Runs on an ordinary workstation; Docker files are included for
   portable hosting.

9. **Standard, readable stack.**
   React + TypeScript + Vite + Three.js on the front, FastAPI + SQLAlchemy on the
   back. Easy to staff, easy to audit, and everything plant-specific is
   database-driven rather than hard-coded.

10. **Honesty is built into the product.**
    Synthetic/simulated labels appear everywhere simulated data is shown;
    unknown manufacture values render as "-" and are never invented; specs are
    attributed; the app states it is decision support, not safety certification.

---

## 3. Disadvantages and limitations

1. **Not a certified safety or engineering system.**
   PlantTwin is decision support and engineering documentation. It does not
   certify safety, does not replace qualified engineering approval and is not
   connected to any live PLC, DCS or SCADA. Nothing it shows can be used as a
   substitute for signed engineering review.

2. **All data is synthetic / simulated.**
   The WTP-001 dataset is generated and every simulator value, calibration record,
   commissioning result and FAT/SAT-style test is labelled simulated. It
   demonstrates method, not a live plant. Real-world performance on real drawings
   and scans is not proven here (OCR on scanned drawings would need the
   human-review workflow).

3. **3D views are parametric replicas, not vendor CAD.**
   Geometry is built from primitives with material descriptions taken from the
   equipment register. It communicates layout and material intent but is not
   fabrication-grade CAD geometry and does not match every vendor model.

4. **The static GitHub Pages demo is a snapshot, not the live backend.**
   On Pages, `/twin/live` is generated in-browser from a captured baseline and
   other answers come from captured fixtures with in-memory mutations: state is
   lost on page reload, reports are limited to bundled samples, and data does not
   update from the real API unless the tunnel is reachable. The Pages site is a
   demonstration, not multi-user persistence.

5. **The full live backend depends on the workstation and a free tunnel.**
   The FastAPI + SQLite instance runs on the operator's machine behind a
   Cloudflare quick tunnel whose `trycloudflare.com` hostname rotates when it
   restarts. Up time depends on the machine staying awake and the `keep-live.ps1`
   watchdog running. For a URL that never changes, the Docker image must be
   deployed to a real host. (The Pages demo removes this dependency for viewing,
   but it is the static snapshot described above.)

6. **Single demo plant, unproven scale.**
   The seeded dataset (41 equipment records, 38 tags) is small and tidy. SQLite is
   single-node and there is no load/scale testing on large plants (thousands of
   tags, many concurrent users), no multi-tenant isolation and the login screen is
   a role picker for demonstration, not real authentication/authorisation.

7. **No real AI reasoning without an external LLM key.**
   With `llm_enabled: false`, the agent pipeline runs deterministic validation
   only. The "AI" part is honest about being disabled; no fabricated narrative is
   produced, and the user must configure a provider to get LLM-assisted
   explanations.

8. **MongoDB is optional and secondary.**
   The Atlas sidecar (database `rikash`) archives live scans and simulation runs
   but is not the primary store; if it is not configured or unreachable its
   features simply stay off. Teams expecting MongoDB as the source of truth would
   need additional work.

9. **Docker deployment authored but not locally verified.**
   Docker was not installed on this workstation, so the image/compose build was
   not run locally; it is only exercised by CI. First-time deployers should
   expect to test the container path themselves.

10. **Static demo and tunnel carry free-tier hosting limits.**
    GitHub Pages has soft usage/bandwidth limits, and free quick tunnels can be
    rate-limited, slow on large transfers, or simply offline when the machine
    sleeps. The Pages repo link itself works indefinitely while the GitHub public
    repository and Pages setting remain in place; the free tunnel URL and the
    workstation side do not.

11. **This is a web app - no offline desktop or mobile build.**
    It is a browser application (desktop-first, 3D needs WebGL). A phone browser
    can open it, but the 3D and dense engineering tables are designed for a
    desktop layout, and there is no native mobile or desktop package.

12. **Full-fat browser bundle.**
    Three.js and React Three Fiber make the frontend bundle large (~1.5 MB JS),
    so the first load over a slow tunnel takes noticeable time even though the
    Pages CDN is fast.

---

## 4. How to phrase the trade-off

- **In the 5-minute talk:** say what it is (digital thread + behaving twin +
  virtual commissioning + honest decision support) and stop. Do not read this
  document aloud.
- **In Q&A:** use section 2 for strengths and section 3 for limits; pair each
  limitation with its mitigation (Pages demo for no-tunnel viewing, Docker for
  permanent hosting, deterministic fallback for no-LLM runs, MongoDB optional by
  design, logs/tests for verification).
