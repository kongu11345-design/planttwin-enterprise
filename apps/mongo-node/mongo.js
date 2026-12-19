// Node.js MongoDB driver for PlantTwin Enterprise 3.0.
// Cluster: cluster0.guwwnic.mongodb.net · database: rikash · collection: live_scans
//
// The connection string is never committed. This module reads MONGODB_URI and
// MONGODB_DB from the process environment; for local development it also loads
// the git-ignored apps/api/.env (shared with the FastAPI backend). On a server
// or PaaS, set MONGODB_URI (and optionally MONGODB_DB) in the service env.
import { MongoClient } from "mongodb";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

function loadLocalEnv() {
  if (process.env.MONGODB_URI) return;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const envPath = path.resolve(here, "..", "api", ".env");
  if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // ignore: env may already provide MONGODB_URI or .env may be malformed
    }
  }
}
loadLocalEnv();

const uri = (process.env.MONGODB_URI || "").trim();
if (!uri) {
  throw new Error(
    "MONGODB_URI is not set. Add it to apps/api/.env or export MONGODB_URI in the process environment.",
  );
}
export const dbName = (process.env.MONGODB_DB || "rikash").trim() || "rikash";

const client = new MongoClient(uri, {
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 5000,
  appName: "planttwin-node",
});

export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
    return null;
  }
}

// Call this only when your application terminates
export async function disconnectFromMongoDB() {
  await client.close();
}

export function liveScans() {
  return client.db(dbName).collection("live_scans");
}
