// Read the latest live telemetry archived in MongoDB Atlas.
//   node live.mjs
// Connects with the official Node.js driver, prints the newest live_scans docs
// and the 34 instrument readings from the latest scan.
import { connectToMongoDB, disconnectFromMongoDB, dbName, liveScans } from "./mongo.js";

const client = await connectToMongoDB();
if (!client) {
  console.error("connect failed");
  process.exit(1);
}
try {
  const col = liveScans();
  const count = await col.countDocuments();
  const latest = await col.find({}, { sort: { stored_at: -1 }, limit: 3 }).toArray();
  console.log(`database: ${dbName} · live_scans: ${count} docs`);
  for (const d of latest) {
    console.log(
      `scan ${d.scan} | ts ${d.ts} | stored_at ${d.stored_at} | instruments ${d.instrument_count} | alarms ${d.active_alarms} | ${d.scenario_name}`,
    );
  }
  const doc = latest[0];
  if (doc?.instruments) {
    console.log("--- latest scan instrument values ---");
    for (const r of doc.instruments) {
      console.log(`  ${String(r.tag).padEnd(8)} ${String(r.value).padEnd(8)} ${r.unit ?? ""}`);
    }
  }
} finally {
  await disconnectFromMongoDB();
}
