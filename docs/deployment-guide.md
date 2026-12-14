# Deployment Guide

## 1. Requirements

| Component | Version used |
|---|---|
| Python | 3.11 – 3.13 recommended (3.15 works; wheels are newer) |
| Node.js | 20 LTS or newer |
| npm | 10+ |
| Docker | 24+ (optional) |

---

## 2. Local development

### Backend

```bash
cd planttwin/apps/api
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

On first start the app creates the schema and seeds the synthetic WTP-001
project: it generates the Rev A / Rev B P&ID PDFs and the GA drawing, runs the
extraction pipeline over them, registers 38 tags and 41 equipment records across
seven zones, diffs the revisions, executes the agent workflow once, and seeds
the twin layer (instrument table, PLC racks and channels, loop configuration,
work orders, training levels).

First boot takes a few seconds. Subsequent boots reuse the database. The seeder
is idempotent on `WTP-001`: to re-seed, delete `apps/api/data/planttwin.db` and
restart.

Verify:

```bash
curl http://localhost:8000/api/health
# {"status":"ok","database":"ok","llm_enabled":false,"version":"3.0.0"}
curl http://localhost:8000/health     # same payload, unprefixed alias for platform probes
```

Interactive API docs: <http://localhost:8000/docs>

### Frontend

```bash
cd planttwin/apps/web
npm install
npm run dev
# http://localhost:5173
```

Vite proxies `/api` to `http://localhost:8000`, so no CORS configuration is
needed in development.

---

## 3. Environment variables

Copy `planttwin/.env.example` to `planttwin/.env` (or export in the shell).

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./data/planttwin.db` | SQLAlchemy URL |
| `UPLOAD_DIR` | `./data/uploads` | stored drawings |
| `REPORT_DIR` | `./data/reports` | generated packages |
| `MAX_UPLOAD_MB` | `25` | upload size limit |
| `CORS_ORIGINS` | `http://localhost:5173` | comma-separated allowed origins |
| `LLM_API_KEY` | *(empty)* | optional; enables agent explanations |
| `LLM_MODEL` | `gpt-4o-mini` | optional |
| `LLM_BASE_URL` | *(empty)* | optional OpenAI-compatible endpoint |
| `SEED_ON_STARTUP` | `true` | seed when the database is empty |

With no `LLM_API_KEY` the system runs deterministic-only and says so in the UI.

---

## 4. Docker Compose

```bash
cd planttwin
docker compose up --build
```

- API: <http://localhost:8000>
- Web: <http://localhost:5173>

The API writes to the named volume `planttwin-data`, so the seeded database and
generated PDFs survive container restarts.

Health check runs inside the API container:

```bash
docker compose exec api python -c "import urllib.request;print(urllib.request.urlopen('http://localhost:8000/api/health').read())"
```

---

## 5. PostgreSQL in production

```bash
pip install "psycopg[binary]"
export DATABASE_URL="postgresql+psycopg://planttwin:secret@db:5432/planttwin"
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Tables are created from the same SQLAlchemy metadata; JSON columns map to
PostgreSQL `JSON` cleanly. For a managed migration path, add Alembic and
generate an initial revision from `Base.metadata`.

---

## 6. Production checklist

1. Replace the demonstration identity gate with a real identity provider.
2. Add server-side authorisation per route (register writes, mappings, findings).
3. Serve the web build behind TLS; terminate at the proxy.
4. Set `CORS_ORIGINS` to the exact production origin — never `*` with credentials.
5. Set `SEED_ON_STARTUP=false` once real data exists.
6. Mount `UPLOAD_DIR` and `REPORT_DIR` on persistent storage.
7. Obtain a PyMuPDF commercial licence if the deployment is closed-source.
8. Point structured logs at the platform's log sink; keep the request id.
9. Add a reverse-proxy body limit matching `MAX_UPLOAD_MB`.
10. Back up the database and the upload directory on a schedule.

---

## 7. Test suites

```bash
# backend
cd planttwin/apps/api && python -m pytest -q

# frontend
cd planttwin/apps/web && npm test

# full stack smoke (fresh temp DB, exercises every router)
cd planttwin/apps/api && python smoke.py
```

`smoke.py` prints the health payload, dashboard metrics, extraction counts,
agent step list, thread node/edge counts, simulation alarms, catalogue size,
generated report byte counts and ops metrics, then `SMOKE OK`.

---

## 8. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `database: degraded` in health | DB file not writable | check `DATABASE_URL` path permissions |
| Zero extractions on upload | page has no text layer and no OCR engine | install `pytesseract` + Tesseract, or upload a vector PDF |
| `MissingGreenlet` / async error | SQLAlchemy session used across threads | keep sessions request-scoped |
| CORS error in browser | origin not in `CORS_ORIGINS` | add the exact origin, restart |
| 3D scene blank | WebGL unavailable | enable hardware acceleration; the app still functions without 3D |
| Agent run `failed` | exception text is in `AgentRun.error` | read it; `GET /api/projects/{id}/agents/runs` |
