# PlantTwin Enterprise 3.0 — Backend (FastAPI)

The backend lives here in `apps/api/`. It serves the REST API, the 1 Hz twin
engine, the simulation and commissioning routes, report generation and the
optional MongoDB Atlas telemetry archive. The GitHub Pages demo works
standalone; when this backend is reachable the demo attaches to it
automatically.

## Run locally

```bash
cd apps/api
python -m pip install -r requirements.txt -r requirements-mongo.txt
cp ../../.env.example .env        # then edit .env (never commit it)
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- Health: `GET http://127.0.0.1:8000/api/health` → `{"status":"ok","database":"ok","mongodb":"configured",...}`
- OpenAPI docs: `http://127.0.0.1:8000/docs`
- Live scan: `GET http://127.0.0.1:8000/api/projects/1/twin/live` (34 instruments, 1 Hz)
- All routers: `agents`, `audit`, `drawings`, `health`, `projects`, `registers`,
  `reports`, `revisions`, `simulation`, `thread`, `twin` (under `/api`).

## Environment (copy from root `.env.example`)

| variable | purpose |
|---|---|
| `DATABASE_URL` | SQLAlchemy primary store; default `sqlite:///./data/planttwin.db` |
| `CORS_ORIGINS` | comma list; must include `https://kongu11345-design.github.io` for the Pages demo |
| `MONGODB_URI` | MongoDB Atlas connection string — **secret, keep in `.env` only** |
| `MONGODB_DB` | database name, `rikash` for this deployment |
| `MONGODB_TELEMETRY_ENABLED` | `true` mirrors every forwarded `/twin/live` scan into `rikash.live_scans` |
| `MONGODB_TTL_SECONDS` | TTL for archived scans, default `604800` (7 days) |
| `UPLOAD_DIR`, `REPORT_DIR` | file storage, default `./data/uploads`, `./data/reports` |
| `LLM_*` | optional; leave `LLM_API_KEY` blank for deterministic-only agents |

Atlas connection for this deployment: cluster `cluster0.guwwnic.mongodb.net`,
database `rikash`, user `rikashks23eie_db_user` (password only in the
git-ignored `apps/api/.env`). Both the SRV string and the legacy multi-host
string work. Full setup and troubleshooting: [`docs/mongodb-setup.md`](../../docs/mongodb-setup.md).
Mongo is a best-effort sidecar: if it is slow or unreachable the API still
answers `/api/health` and `/twin/live` and the demo keeps showing data.

## MongoDB module

- `app/mongo.py` — lazy, guarded PyMongo client; `record_live_scan`,
  `record_simulation_run`, `ping`, `status`.
- `app/routers/twin.py` — `/twin/live` hands each scan to a daemon writer
  thread with a bounded queue so an Atlas latency spike never blocks the 1 Hz
  response.
- Python check: `python tools/mongo_check.py --write-test`
- Node driver wrapper for Node.js services: [`apps/mongo-node/`](../mongo-node/README.md)

## Tests

```bash
cd apps/api
python -m pytest -q
python smoke.py          # fresh temp DB, exercises every router, prints SMOKE OK
```
