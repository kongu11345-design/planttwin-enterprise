# PlantTwin Enterprise — P&ID Intelligence 2.0

**From P&ID to Reality — Intelligent Engineering for the Next Generation of Industrial Plants.**

PlantTwin Enterprise is an AI-powered industrial digital engineering platform. It turns
engineering drawings into an interactive, traceable digital plant: every equipment tag is
linked to its drawing location, instrument/equipment register record, manufacturer
reference, 3D object, process relationship, simulation data, audit findings and revision
history — the **engineering digital thread**.

> Decision-support and engineering documentation system. It does **not** certify safety and
> does not replace qualified engineering approval. All sample plant data is synthetic.

---

## What is in this repository

| Path | Contents |
| --- | --- |
| `apps/api` | FastAPI backend: document engine, 7-agent orchestrator, simulation, reporting, observability; `tests/` pytest suite and `smoke.py` end-to-end check |
| `apps/web` | React 19 + TypeScript + Vite + React Three Fiber frontend (15 routes); `src/plant/layout.test.ts` vitest suite |
| `sample-data` | Generated on first boot: `pid-drawings/WTP-PID-001_RevA.pdf`, `_RevB.pdf`, `general-arrangement/WTP-GA-001.pdf` |
| `docs` | Architecture, data model, agent workflow, assumptions, deployment, attribution, demonstration script |
| `Dockerfile`, `apps/*/Dockerfile`, `docker-compose.yml` | Container builds |
| `.github/workflows/planttwin-ci.yml` | CI at the repository root: backend tests, frontend build, compose build |

## Routes (15)

`/` landing · `/login` · `/dashboard` · `/plant` · `/pid` · `/registers` · `/library` ·
`/thread` · `/agents` · `/audit` · `/revisions` · `/simulator` · `/reports` · `/ops` · `/settings`

## Reference facility

**WTP-001 Industrial Water Treatment Demonstration Plant** — raw water intake → storage →
pumping → filtration → chemical dosing → treatment → treated water storage → distribution.
Six zones, ISA-5.1 instrument tags (`PT-101`, `FT-102`, `FCV-101`, …), PLC/RIO/HMI/SCADA
automation zone and supporting infrastructure (pipe racks, platforms, cable trays).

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

## Tests

```bash
cd apps/api && python -m pytest -q      # 5 tests: tag rules, extraction on real PDFs, simulator
cd apps/api && python smoke.py          # fresh temp DB, exercises every router, prints SMOKE OK
cd apps/web && npm test                 # 4 tests: plant layout invariants
cd apps/web && npm run build            # tsc --noEmit + vite build
```

## Verified in this build

Measured against a live `uvicorn` instance, not asserted:

| Check | Result |
|---|---|
| `GET /api/health` | `{"status":"ok","database":"ok","llm_enabled":false,"version":"2.0.0"}` |
| Seed | 1 project, 3 drawings, 8 pages, 32 tags, 32 equipment records, 30 mapped → 93.8% coverage |
| Extraction | 23 candidates on Rev B (native text, 0.97 confidence) |
| Agent workflow | 7 steps, status `completed`, 27 findings across 6 categories |
| Findings | `duplicate_tag` 2, `missing_register_entry` 1, `missing_manufacturer_reference` 15, `description_mismatch` 1, `unmapped_3d_object` 2, `revision_removed` 6 |
| Revisions | 19 computed changes Rev A → B |
| Simulation | `normal` no alarms · `valve_stuck` FCV101_DEV · `transmitter_drift` PT101_DRIFT · `pump_trip` P101_TRIP · `filter_clogging` DPT101_HI |
| Reports | PDF 7.5 KB · XLSX 18.8 KB · PPTX 43.3 KB, all downloadable with correct MIME types |
| Upload | vector PDF ingested (3 pages, 23 extractions); non-PDF rejected `400` |
| Persistence | extraction correction, finding status change, 3D mapping all persist and write `AuditLog` rows |
| Frontend | `tsc --noEmit` clean, `vite build` succeeds, 4 vitest tests pass |
| Browser | headless Chrome loaded all 15 routes: 0 console errors, 0 page errors, WebGL canvas present on `/plant` |

## Screenshots

Captured from the built bundle against the live API, committed in `docs/screenshots/`:

`landing` · `login` · `dashboard` · `plant` · `pid` · `registers` · `library` · `thread` ·
`agents` · `audit` · `revisions` · `simulator` · `reports` · `operations` · `settings`

## Docker

```bash
docker compose up --build
# web http://localhost:5173, api http://localhost:8000/docs
```

The Dockerfile, `docker-compose.yml`, `apps/api/Dockerfile` (with `HEALTHCHECK`) and
`apps/web/Dockerfile` + `nginx.conf` are authored and wired; the image build itself was
**not executed on this workstation** because Docker is not installed there. CI runs the
compose build on every push.

## Environment

Copy `.env.example` to `.env`. The LLM provider is optional; without a key the agent
pipeline runs deterministic validation only and reports `llm: disabled` in every run —
never a fabricated AI result.

## Deployment (Infriqa)

See `docs/deployment-guide.md`. The repo declares framework, start commands, ports, health
endpoints, persistent storage and model-endpoint configuration so Infriqa Managed / Studio
can discover the architecture. No public URL is claimed by this repository until one is
actually provisioned.

## Honesty contract

- Verified manufacturer specifications only; unknown values render as `—`, never invented.
- OCR/AI uncertainties are flagged for human verification.
- Simulator values are labelled **SIMULATED** everywhere.
- Operational metrics are measured, not decorative.
- Synthetic drawings are watermarked `SYNTHETIC DEMONSTRATION DOCUMENT`.

## Licence

MIT — see `LICENSE`.
