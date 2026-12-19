# PlantTwin MongoDB — Node.js driver

Official `mongodb` Node driver wired to the same Atlas cluster as the FastAPI
backend (`cluster0.guwwnic.mongodb.net`, database `rikash`, collection
`live_scans`). Use this whenever a Node.js service, script or framework needs
direct database access; the browser bundle (`apps/web`) never talks to MongoDB.

## Install

```bash
cd apps/mongo-node
npm install mongodb
```

## Connect from any Node.js framework

`mongo.js` exports `connectToMongoDB()`, `disconnectFromMongoDB()`, `liveScans()`
and `dbName`. The connection string comes from `MONGODB_URI`; locally it reuses
the git-ignored `apps/api/.env`, so there is one source of truth for the secret.

```js
import { connectToMongoDB, disconnectFromMongoDB, liveScans } from "./mongo.js";

const client = await connectToMongoDB();
const latest = await liveScans().find({}, { sort: { stored_at: -1 }, limit: 1 }).toArray();
console.log(latest[0]?.scan, latest[0]?.instrument_count, "instruments");
await disconnectFromMongoDB();
```

In your own file the equivalent Atlas snippet is:

```js
import { MongoClient } from "mongodb";

const client = new MongoClient(process.env.MONGODB_URI);
export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}
export async function disconnectFromMongoDB() {
  await client.close();
}
```

On a hosted Node service set `MONGODB_URI` (and `MONGODB_DB=rikash` if you want
to be explicit) in the platform environment. Never commit the URI — `.env` is
git-ignored and the repo ships only `.env.example`. Both the SRV string
(`mongodb+srv://...@cluster0.guwwnic.mongodb.net/...`) and the legacy multi-host
string (`mongodb://...@ac-l6xtfiq-shard-00-0x.guwwnic.mongodb.net:27017,.../?ssl=true&replicaSet=atlas-dc8sny-shard-0&authSource=admin&compressors=zlib`)
work; the local `apps/api/.env` currently holds the legacy form.

## Verify

```bash
cd apps/mongo-node
npm run check   # ping + write/read/delete canary in _healthcheck + live_scans count
npm run live    # print newest 3 scans and all 34 instrument values from the latest
```

## Collections used

- `live_scans` — one document per forwarded `/api/projects/{id}/twin/live` scan
  (`project_id`, `scan`, `ts`, `stored_at`, `scenario_name`, `instruments[34]`,
  `active_alarms`, ...). TTL index `stored_at_ttl` expires docs after
  `MONGODB_TTL_SECONDS` (604800 s).
- `simulation_runs` — simulation run snapshots written by the API.
- `_healthcheck` — transient connectivity canary (deleted after check).

## Viewing live data in Atlas Data Explorer

**Database → Data Explorer → Cluster0 → `rikash` → `live_scans`.**

The row right below, `_healthcheck`, is the canary collection used by
`npm run check` / `tools/mongo_check.py` (upsert, read back, delete each run),
so it always shows **0 documents**. That is expected — the telemetry is in
`live_scans`. Use the refresh icon next to the page-size selector to pull new
scans, and the JSON/table toggle at the top right to see `scan`, `ts` and
`stored_at` as columns. Or skip Atlas UI:

```bash
npm run live   # newest 3 scans + all 34 instrument values
```
