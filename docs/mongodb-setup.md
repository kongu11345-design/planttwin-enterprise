# MongoDB connection guide — PlantTwin Enterprise 3.0

Operator / account owner: **kongu11345@gmail.com**

PlantTwin stores its core engineering data (projects, drawings, tags, findings,
simulation records) in SQLAlchemy — SQLite by default, PostgreSQL for a hosted
deployment. MongoDB is supported as an **optional sidecar** for document-shaped
data: the 1 Hz live telemetry archive (`live_scans`), simulation run snapshots
(`simulation_runs`) and any report metadata you want to keep as documents.

Nothing breaks if MongoDB is left blank. The app starts, `/api/health` reports
`"mongodb": "not_configured"`, and all pages work against the SQL database.

## Current wiring on this workstation (2026-12-19)

- **Active API sidecar (the only MongoDB used by the backend):** MongoDB Atlas
  `Cluster0` at `cluster0.guwwnic.mongodb.net`, database `rikash`, user
  `rikashks23eie_db_user`. The password lives only in the git-ignored
  `apps/api/.env` (`MONGODB_URI=...`, `MONGODB_DB=rikash`). The active URI is
  the Atlas **legacy multi-host string**
  (`mongodb://<user>:<pass>@ac-l6xtfiq-shard-00-0{0,1,2}.guwwnic.mongodb.net:27017/?ssl=true&replicaSet=atlas-dc8sny-shard-0&authSource=admin&compressors=zlib`);
  the `mongodb+srv://...@cluster0.guwwnic.mongodb.net/?compressors=zlib` form
  works too and both connect to the same cluster. `mongo_check.py --write-test`,
  the FastAPI backend and the Node driver (`apps/mongo-node`) all pass on it.
- **Local fallback:** MongoDB Community 8.0.40 may run as a user-mode `mongod` on
  `127.0.0.1:27017` (supervised by `keep-live.ps1`, data in
  `%LOCALAPPDATA%\planttwin-live\mongodb-data`). The API does not point at it;
  Compass's `infra` connection uses it; section 4b below covers it.
- **`MONGODB_TELEMETRY_ENABLED=true`:** every forwarded `/api/projects/{id}/twin/live`
  scan is archived to `rikash.live_scans` by a background writer with a bounded
  queue (never blocks the 1 Hz response). The TTL index `stored_at_ttl` removes
  documents after `MONGODB_TTL_SECONDS` (604800 s = 7 days). If Atlas is slow or
  unreachable the API stays healthy and the demo keeps showing live data.
- **Verified:** `python tools/mongo_check.py --write-test` exits 0 against Atlas
  `/rikash`; forwarded scans from the Pages demo land in `rikash.live_scans`;
  indexes `live_scans.project_ts` and `live_scans.stored_at_ttl` exist;
  with an unreachable `MONGODB_URI` the API still answers `/api/health` and
  `/twin/live` in ~20 ms.

---

## 1. Create the Atlas account and cluster (kongu11345@gmail.com)

1. Go to <https://www.mongodb.com/cloud/atlas/register> and sign up with
   `kongu11345@gmail.com` (or sign in if the account already exists).
2. Create an **Organization** (for example `PlantTwin`) and a **Project**
   named `PlantTwin-Enterprise`.
3. Click **Create** → choose **M0 Free** (shared, 512 MB — plenty for a demo
   sidecar; the TTL index below keeps it from filling).
4. Pick the region closest to the machine running the API (for example
   `Mumbai (ap-south-1)` for India), name the cluster `planttwin-cluster`
   (any name works), and click **Create Deployment**.

The cluster takes 1–3 minutes to provision. Its hostname looks like
`planttwin-cluster.xxxxx.mongodb.net`.

## 2. Create the database user

1. In Atlas open **Database Access** → **Add New Database User**.
2. Authentication: **Password**.
3. Username: `planttwin_app`.
4. Password: use **Autogenerate Secure Password** and copy it somewhere safe
   (or type one with no `@ : / ? # [ ] %` characters to keep the URI simple —
   if you do use special characters, URL-encode them later).
5. Database User Privileges: **Specific Privilege** →
   role `readWrite`, database `planttwin`. (Least privilege; avoid Atlas admin.)
6. **Add User**.

## 3. Allow your network

1. Open **Network Access** → **Add IP Address**.
2. For local development click **Add Current IP Address**.
3. For a demo box / tunnel host whose IP changes, add `0.0.0.0/0`
   (allow from anywhere) and rely on the strong database user password.
   Remove this rule once you are on a fixed IP.
4. Wait until the rule status reads **Active** (usually under a minute).

## 4. Copy the connection string

1. Open **Database** → **Connect** on the cluster → **Drivers**.
2. Driver: **Python**, version **3.12 or later**.
3. Copy the string; it looks like:

   ```
   mongodb+srv://planttwin_app:<db_password>@planttwin-cluster.xxxxx.mongodb.net/?retryWrites=true&w=majority&appName=planttwin-cluster
   ```

4. Replace `<db_password>` and append the database name before the `?`:

   ```
   mongodb+srv://planttwin_app:YOUR_PASSWORD@planttwin-cluster.xxxxx.mongodb.net/planttwin?retryWrites=true&w=majority
   ```

   If the password contains `@`, `:`, `/`, `?`, `#`, `[`, `]` or `%`, encode
   it first:

   ```powershell
   & "C:\Python315\python.exe" -c "from urllib.parse import quote_plus; print(quote_plus('YOUR_PASSWORD'))"
   ```

## 4b. Local MongoDB on this workstation (`mongodb://localhost:27017/`)

Use this instead of sections 1–4 when MongoDB runs on the same machine as the
API. No Atlas account and no credentials are needed for a default local install.

1. Start a local MongoDB server on port 27017.

   **Already done on this workstation (2026-12-19, no admin needed).** The
   operator session is not elevated, so the MongoDB Community MSI service was
   not used. Instead the official Windows zip (`8.0.40`) is unpacked under
   `%LOCALAPPDATA%\planttwin-live\mongodb\mongodb-win32-x86_64-windows-8.0.40\bin\mongod.exe`,
   with data in `%LOCALAPPDATA%\planttwin-live\mongodb-data` and log in
   `%LOCALAPPDATA%\planttwin-live\mongod.log`. `keep-live.ps1` starts `mongod`
   when 127.0.0.1:27017 is not listening, so it comes back with the watchdog
   (and at logon through the `PlantTwin Keep Live` task). Manual start:

   ```powershell
   $live = Join-Path $env:LOCALAPPDATA "planttwin-live"
   Start-Process (Join-Path $live "mongodb\mongodb-win32-x86_64-windows-8.0.40\bin\mongod.exe") `
     -ArgumentList @("--dbpath", (Join-Path $live "mongodb-data"), "--bind_ip", "127.0.0.1", "--port", "27017", "--logpath", (Join-Path $live "mongod.log"), "--logappend") -WindowStyle Hidden
   Test-NetConnection 127.0.0.1 -Port 27017
   ```

   This is MongoDB with no auth bound to loopback only. In MongoDB Compass,
   edit the `infra` connection to
   `mongodb://127.0.0.1:27017/?directConnection=true` (without
   `directConnection=true` the driver may still try `localhost` -> `::1` and
   get `ECONNREFUSED ::1:27017`). Both `127.0.0.1:27017` and `[::1]:27017`
   refused in Compass means no `mongod` was running at all.

   **Alternative — Windows service (needs an elevated shell):**

   ```powershell
   winget install --id MongoDB.Server --accept-source-agreements --accept-package-agreements
   # or, with Chocolatey in an elevated shell:
   choco install mongodb -y
   ```

   The MSI installs a Windows service named `MongoDB` listening on
   `127.0.0.1:27017`. Check it with `Get-Service MongoDB` and
   `Test-NetConnection 127.0.0.1 -Port 27017`.

   If you prefer Docker on another machine:
   `docker run -d --name planttwin-mongo -p 127.0.0.1:27017:27017 -v planttwin-mongo:/data/db mongo:7`

2. Point the API at it in `apps/api/.env` (see section 5):

   ```dotenv
   MONGODB_URI=mongodb://127.0.0.1:27017/planttwin
   MONGODB_DB=planttwin
   MONGODB_TELEMETRY_ENABLED=false
   MONGODB_TTL_SECONDS=604800
   ```

   Use `127.0.0.1`, not `localhost`: on Windows `localhost` can resolve to IPv6
   `::1` first while mongod's default `net.bindIp` is `127.0.0.1` only, which
   shows up as a connection timeout. `mongodb://localhost:27017/` also works
   once `mongod` is running and reachable; `MONGODB_DB` selects the database.

3. If local auth is enabled (`security.authorization: enabled`), create a user
   in the `admin` database with `readWrite` on `planttwin`, then use:

   ```dotenv
   MONGODB_URI=mongodb://planttwin_app:PASSWORD@127.0.0.1:27017/planttwin?authSource=admin
   ```

4. Install the driver (already installed in this workspace's Python 3.15 on
   2026-12-19: `pymongo 4.20.3`, `dnspython 2.9.2`), run the check, restart the
   API and confirm `/api/health`:

   ```powershell
   cd C:\Users\rikas\OpenCode-Test\planttwin\apps\api
   & "C:\Python315\python.exe" -m pip install -r requirements-mongo.txt
   & "C:\Python315\python.exe" tools\mongo_check.py --write-test
   ```

   Exit 0 means the connection and the write canary succeeded. Exit 4 with
   `ServerSelectionTimeoutError` means `mongod` is not accepting connections on
   27017 yet — for the bundled user-mode server start it with the command
   above (or wait up to 15 s for the watchdog to do it); for the MSI service
   run `Start-Service MongoDB` (elevated shell) and retry. Then set
   `MONGODB_TELEMETRY_ENABLED=true` if you want every 1 Hz scan mirrored.

## 5. Configure the API

Edit `apps/api/.env` (copy the repo's `planttwin/.env.example` to
`apps/api/.env` if missing — it is git-ignored; never commit real credentials).
The API process runs with `apps/api` as its working directory, so that is
where `config.py` looks for `.env`:

```dotenv
# Primary store stays SQLAlchemy; this is the optional Mongo sidecar.
MONGODB_URI=mongodb+srv://planttwin_app:YOUR_PASSWORD@planttwin-cluster.xxxxx.mongodb.net/planttwin?retryWrites=true&w=majority
MONGODB_DB=planttwin
# true = mirror every 1 Hz live scan into live_scans (TTL keeps it bounded)
MONGODB_TELEMETRY_ENABLED=false
MONGODB_TTL_SECONDS=604800
```

- `MONGODB_URI` — blank disables the sidecar completely.
- `MONGODB_DB` — database name (default `planttwin`).
- `MONGODB_TELEMETRY_ENABLED` — set `true` only after the connection check
  below passes; it writes one document per scan.
- `MONGODB_TTL_SECONDS` — 7 days by default; `0` disables the TTL index.

For the hosted API set the same variables in the host's environment panel
instead of a `.env` file.

## 6. Install the optional driver

`pymongo` is **not** installed by default; the API imports it lazily.

```powershell
cd C:\Users\rikas\OpenCode-Test\planttwin\apps\api
& "C:\Python315\python.exe" -m pip install -r requirements-mongo.txt
```

`requirements-mongo.txt` installs `pymongo[srv]`, which pulls `dnspython`
(required to resolve `mongodb+srv://` records).

## 7. Test the connection

```powershell
cd C:\Users\rikas\OpenCode-Test\planttwin\apps\api
$env:MONGODB_URI = "mongodb+srv://planttwin_app:YOUR_PASSWORD@planttwin-cluster.xxxxx.mongodb.net/planttwin?retryWrites=true&w=majority"
& "C:\Python315\python.exe" tools\mongo_check.py
```

The script masks the password, pings the cluster, prints the server version
and collections, and exits with:

| exit | meaning |
| --- | --- |
| 0 | connection OK |
| 2 | `MONGODB_URI` is not set |
| 3 | `pymongo` (or `dnspython`) is not installed |
| 4 | connection / authentication / permission failure |

Add `--write-test` to upsert, read back and delete a canary document in
`_healthcheck` — this proves the user can actually write, not just ping:

```powershell
& "C:\Python315\python.exe" tools\mongo_check.py --write-test
```

From anywhere (no env var needed) pass the URI directly:
`python tools\mongo_check.py --uri "mongodb+srv://..." --db planttwin --write-test`.

## 8. Confirm through the API

After the check passes, restart the API (the watchdog restarts it automatically
if you run `keep-live.ps1`) and call:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health
```

The payload now includes `"mongodb"`:

| value | meaning |
| --- | --- |
| `not_configured` | `MONGODB_URI` is empty |
| `driver_missing` | URI set, but `pymongo` is not installed |
| `configured` | URI + driver present; run `tools/mongo_check.py` for a live ping |

`GET /api/health` never pings Mongo on the request path, so a paused Atlas
cluster cannot slow down or fail the health probe.

## 9. What the app writes to MongoDB

`apps/api/app/mongo.py` is a guarded, lazy sidecar module:

- One shared `MongoClient` per process, 3 s server-selection timeout.
- Every function catches its own errors and logs one warning — a Mongo outage
  never raises into a request.
- `ensure_indexes()` creates `live_scans(project_id, ts)` plus a TTL index on
  `stored_at`, and a unique `simulation_runs(project_id, run_id)` index. It is
  invoked automatically before the first write of the process (a failed
  attempt backs off 5 minutes), so you do not need to call it by hand.
- `record_live_scan(project_id, scan)` mirrors one 1 Hz scan when
  `MONGODB_TELEMETRY_ENABLED=true`; the live endpoint calls it best-effort.
- `record_simulation_run(project_id, run)` upserts a `simulation_runs` document
  (unique on `project_id` + `run_id`) whenever a trace is saved through
  `POST /api/projects/{id}/sim/{run_id}/record`. It runs whenever `MONGODB_URI`
  and `pymongo` are present; `MONGODB_TELEMETRY_ENABLED` only gates the 1 Hz
  scan mirror. A document holds the run metadata plus the downsample-capped
  trace points, and never raises into the request path.

Example document written by `record_live_scan`:

```json
{
  "project_id": 1,
  "ts": "2026-12-18T20:40:00.123456+00:00",
  "scan": 42,
  "source": "ambient",
  "instrument_count": 34,
  "instruments": [
    {"tag": "FT-101", "value": 55.07, "unit": "m3/h", "ma": 15.01, "raw": 19025, "quality": "good"}
  ],
  "stored_at": "2026-12-18T20:40:00.123999+00:00"
}
```

To archive scans from other code paths, call the helper after a scan:

```python
from app import mongo
if mongo.telemetry_enabled():
    mongo.record_live_scan(project_id, scan_dict)
```

## 9b. Viewing live data in Atlas Data Explorer

1. Atlas → **Database** → **Data Explorer** (left bar).
2. Expand **Cluster0 → rikash**.
3. Click **`live_scans`** — that is the telemetry archive. The row directly
   below, `_healthcheck`, is the connectivity canary used by
   `tools/mongo_check.py` and `apps/mongo-node/check.mjs`: each run inserts one
   document, reads it back and deletes it, so `_healthcheck` showing
   "0 documents" is normal and does not mean data is missing.
4. `live_scans` shows one row per forwarded `GET /api/projects/{id}/twin/live`
   scan (`project_id`, `scan`, `ts`, `stored_at`, `scenario_name`,
   `instruments[34]`, `active_alarms`, ...). To generate fresh scans, open the
   live data page at <https://kongu11345-design.github.io/planttwin-enterprise/live-data/>
   (or any demo page) and use the refresh icon next to the page-size selector in
   Atlas; scans are written only while a live client is polling the backend.
5. Switch the top-right toggle from JSON tree to table view to read `scan`,
   `ts` and `stored_at` as columns. TTL index `stored_at_ttl` removes documents
   after `MONGODB_TTL_SECONDS` (7 days by default).

Other collections: `simulation_runs` (written only when a simulation trace is
recorded; 0 documents if none were saved yet).

From the CLI, no Atlas UI needed:

```bash
cd apps/mongo-node
npm run live          # newest 3 scans + all 34 instrument values
```

or from Python:

```python
from app import mongo
db = mongo.get_database()
print(db.live_scans.count_documents({}))
print(db.live_scans.find_one(sort=[("stored_at", -1)]))
```

## 10. SQLAlchemy vs Motor/PyMongo

The backend keeps SQLAlchemy (`app/db.py`, `DATABASE_URL`) as its primary store.
Two ways to place MongoDB in the architecture:

| approach | what changes | when to choose |
| --- | --- | --- |
| **Sidecar (implemented)** — SQLAlchemy stays, `app/mongo.py` adds document writes | Only `MONGODB_*` env vars; no ORM rewrite. Powers `live_scans`, `simulation_runs`, report metadata | Use this for the prototype / demo; zero risk to existing endpoints |
| **Full migration** — rewrite models/routers on Mongo | Replace SQLAlchemy models with Mongo collections; use **Motor** (async, matches FastAPI `async def`) or **PyMongo** (sync, matches current sync endpoints); reimplement queries, pagination, transactions | Only if you want Mongo as the single system of record — a separate project |

If you ever migrate fully: **Motor** (`pip install motor`) is the async
driver for FastAPI endpoints declared `async def`; **PyMongo** is what
`app/mongo.py` already uses and suits the current synchronous route handlers.
Do not mix both on the same client.

## 11. Troubleshooting

| symptom | fix |
| --- | --- |
| `ServerSelectionTimeoutError` | Network Access rule missing or cluster paused. Add your IP / `0.0.0.0/0`, resume the cluster in Atlas. |
| `OperationFailure: bad auth` / `Authentication failed` | Wrong username/password, or password not URL-encoded. Re-copy from Database Access, run it through `quote_plus`. |
| `DNS` / `SRV` lookup error | Install `pymongo[srv]` (includes `dnspython`); on corporate/VPN networks DNS SRV may be blocked — use the non-SRV `mongodb://` seedlist from Atlas. |
| `SSL` / TLS handshake error | Check system clock and any TLS-inspecting proxy; `mongodb+srv://` requires TLS. |
| `mongodb: "driver_missing"` in `/api/health` | Run `python -m pip install -r requirements-mongo.txt`. |
| Cluster filling up | Lower `MONGODB_TTL_SECONDS` (e.g. `86400`), confirm the `stored_at_ttl` index exists in Atlas. |

## 12. Security

- Never commit `apps/api/.env` or paste the URI into the frontend — `.env` is
  already in `.gitignore`.
- Use a dedicated `readWrite` user for the `planttwin` database only.
- Restrict Network Access to your IP when not on a dynamic tunnel host.
- Rotate the database password from Atlas → Database Access if it is ever
  exposed; update `MONGODB_URI` and restart the API.
