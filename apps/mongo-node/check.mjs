// Smoke check for the Node.js MongoDB driver integration.
//   node check.mjs
// Pings Atlas, writes/reads/deletes a canary in _healthcheck, and prints the
// live_scans document count. Exits 0 on success.
import { connectToMongoDB, disconnectFromMongoDB, dbName } from "./mongo.js";

const client = await connectToMongoDB();
if (!client) {
  console.error("connect failed");
  process.exit(1);
}
try {
  const db = client.db(dbName);
  await db.command({ ping: 1 });
  const canary = db.collection("_healthcheck");
  const docId = "planttwin-node-connectivity-check";
  await canary.replaceOne(
    { _id: docId },
    { _id: docId, source: "apps/mongo-node/check.mjs", checked_at: new Date() },
    { upsert: true },
  );
  const found = await canary.findOne({ _id: docId });
  if (!found || found.source !== "apps/mongo-node/check.mjs") {
    throw new Error("canary read-back failed");
  }
  await canary.deleteOne({ _id: docId });
  const scans = await db.collection("live_scans").countDocuments();
  console.log(`database: ${dbName}`);
  console.log(`write-test: OK (upserted, read back and deleted _healthcheck canary)`);
  console.log(`live_scans: ${scans} documents`);
  console.log("RESULT: connection OK");
} finally {
  await disconnectFromMongoDB();
}
