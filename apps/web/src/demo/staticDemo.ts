/** Standalone browser backend for the public GitHub Pages demo.
 *
 * The permanent live demo has to open and keep ticking even when the
 * workstation tunnel is down, so this module installs a `window.fetch`
 * interceptor that answers every same-origin `/api/*` call inside the tab:
 *
 *   * `GET .../twin/live` is generated at 1 Hz from the last captured scan
 *     with the same deterministic per-tag noise the Python backend uses
 *     (`_phase`, `_hash_u32`, `_jitter`, `_noise`, `_valve_pos`), so values on
 *     the dashboard, header, PLC page and 3D scene move on every scan.
 *   * every other GET is served from `demo/fixtures.json`, captured from the
 *     real FastAPI service by `scripts/capture_demo_fixtures.py`.
 *   * mutations (work orders, findings, calibration, training, loop configs,
 *     acceptance re-run, simulator runs) are handled against small in-memory
 *     state so the UI remains interactive.
 *
 * When `demo/api-base.json` points at a reachable PlantTwin backend (the
 * operator's tunnel), requests are forwarded there first and the local engine
 * is only the fallback. The demo therefore needs no server, and connects to
 * one when it is available.
 */
import type { TInvestigation } from "../api/client";

type Json = any;

interface DemoManifest {
  captured_at: string;
  fixture_count: number;
  assets: {
    drawing_files: Record<string, string>;
    drawing_pages: Record<string, Record<string, string>>;
    reports: Record<string, { filename: string; bytes: number; path: string }>;
  };
  scenarios: string[];
}

const BASE = import.meta.env.BASE_URL || "/";

let nativeFetch!: typeof fetch;
let installed = false;
let fixtures: Record<string, Json> = {};
let manifest: DemoManifest | null = null;
let ready: Promise<void> | null = null;

let baseScan = 0;
let baseAtMs = Date.now();
let baseSimTime = 0;
let baseInstruments: Json[] = [];
let baseProcess: Json = {};
let baseLoops: Record<string, Json> = {};
let baseActuators: Json = {};

let backendUrl: string | null = null;
let backendDownUntil = 0;
// Consecutive failed forwards since the last good backend answer. A single
// slow reply on the quick tunnel is not a dead backend, so the circuit opens
// only on the second miss in a row.
let forwardFails = 0;

const FORWARD_TIMEOUT_MS = 2000;
// /twin/live must come back inside the 1 s poll budget, otherwise the local
// engine answers that tick so the displayed cadence never sags.
const LIVE_FORWARD_TIMEOUT_MS = 700;
const BACKOFF_MS = 300_000;
const LIVE_BACKOFF_MS = 45_000;
// A quick tunnel can take 1-4 s to answer a cold /api/health, so the attach
// probe waits longer than the per-poll budget and keeps retrying (with a
// growing gap, capped at 30 s) until the backend answers or the page closes.
const PROBE_TIMEOUT_MS = 4000;
const PROBE_RETRY_MS = [4000, 8000, 15000, 30000];

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const round1 = (x: number) => Math.round(x * 10) / 10;
const round2 = (x: number) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------------------
// Deterministic telemetry noise — exact port of apps/api/app/twin/live.py
// ---------------------------------------------------------------------------

function phaseOf(tag: string): number {
  let sum = 0;
  for (let i = 0; i < tag.length; i++) sum += (i + 1) * tag.charCodeAt(i);
  return ((sum % 997) / 997) * Math.PI * 2;
}

function hashU32(tag: string, n: number, salt = 0): number {
  let seed = 0x811c9dc5;
  for (let i = 0; i < tag.length; i++) {
    seed = Math.imul(seed ^ tag.charCodeAt(i), 0x01000193) >>> 0;
  }
  let x = (seed ^ Math.imul(n >>> 0, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

const JITTER_STEPS = [2, 3, 2, 4, 3, 2, 3, 2];
const JITTER_STEPS_SMALL = [2, 3];

function jitter(tag: string, tick: number, span: number): number {
  const width = 2 * span + 1;
  const steps = width >= 7 ? JITTER_STEPS : JITTER_STEPS_SMALL;
  const period = steps.length;
  const t = Math.max(0, Math.floor(tick));
  const cycles = Math.floor(t / period);
  const rem = t % period;
  const advance =
    cycles * steps.reduce((a, b) => a + b, 0) +
    steps.slice(0, rem).reduce((a, b) => a + b, 0);
  const base = hashU32(tag, 0, 7) % width;
  return ((base + advance) % width) - span;
}

function noise(tag: string, t: number, amplitude: number, lsb: number): number {
  const tick = Math.floor(t + 1e-9);
  const span = Math.min(20, Math.max(3, Math.round(amplitude / lsb / 1.5)));
  const phase = phaseOf(tag);
  const smooth =
    Math.min(amplitude, 0.35 * lsb) *
    (0.6 * Math.sin(0.7 * t + phase) + 0.4 * Math.sin(2.1 * t + phase * 2.1));
  return jitter(tag, tick, span) * lsb + smooth;
}

function valvePos(base: number, tag: string, t: number, amplitude: number, lsb: number): number {
  const span = Math.min(20, Math.max(3, Math.round(amplitude / lsb / 1.5)));
  if (base < 0.05 || base > 99.95) {
    const tick = Math.floor(t + 1e-9);
    const count = jitter(tag, tick, span) + span + 1;
    return base < 0.05 ? count * lsb : 100.0 - count * lsb;
  }
  return base + noise(tag, t, amplitude, lsb);
}

// Noise amplitudes from live.py `_value_for` (default for unlisted tags).
const AMPS: Record<string, number> = {
  "FT-101": 0.12, "FI-101": 0.30, "FIC-101": 0.12, "FCV-101": 0.05,
  "LT-101": 0.05, "LI-101": 0.18, "LT-102": 0.06, "LT-201": 0.08,
  "LIC-101": 0.05, "LCV-101": 0.05, "LCV-102": 0.05,
  "PT-101": 0.006, "PI-101": 0.02, "DPT-101": 0.001, "PT-102": 0.005,
  "PI-102": 0.02, "PIC-101": 0.006, "PCV-101": 0.05,
  "TT-101": 0.04, "TI-101": 0.10, "TIC-101": 0.04, "TCV-101": 0.05, "TT-102": 0.08,
  "FT-201": 0.012, "AIT-101": 0.008, "DP-201": 0.15,
  "HX-101": 0.06, "FLT-101": 0.0006, "TK-101": 0.05, "TK-102": 0.05,
};

const SIGNAL_LOCAL = "local indication (no signal)";
const SIGNAL_DI = "24 VDC DI";
const SIGNAL_DO = "24 VDC DO";

function isDiscrete(row: Json): boolean {
  return row.signal === SIGNAL_DI || row.signal === SIGNAL_DO;
}

/** Same branch order as live.py `_decimals` (variable checks come first). */
function decimals(row: Json): number {
  if (row.variable === "pressure") return row.range[1] <= 2.0 ? 3 : 2;
  if (row.variable === "level") return 2;
  if (row.variable === "flow") return 2;
  if (row.variable === "temperature") return 2;
  if (row.variable === "composition") return 2;
  if (row.kind === "valve") return 1;
  if (row.kind === "pump") return row.signal === SIGNAL_DI || row.signal === SIGNAL_DO ? 0 : 1;
  return 2;
}

function formatValue(row: Json, value: number, dp: number): string {
  const txt = value.toFixed(dp);
  if (row.kind === "valve" || row.kind === "pump") return `${txt} %`;
  if (row.variable === "composition") return `${txt} pH`;
  return `${txt} ${row.unit}`.trim();
}

// ---------------------------------------------------------------------------
// Live engine
// ---------------------------------------------------------------------------

interface LiveOpts {
  source?: "ambient" | "simulator";
  scenario?: string;
  simTime?: number;
  loopsOverride?: Record<string, { sp?: number; auto?: boolean; out?: number }>;
}

function scenarioName(id: string): string {
  const list: Json[] = fixtures["/sim/scenarios"]?.scenarios ?? fixtures["/projects/1/sim/scenarios"]?.scenarios ?? [];
  return list.find((s) => s.id === id)?.name ?? id;
}

function generateLive(nowMs: number, opts: LiveOpts = {}): Json {
  const elapsed = Math.max(0, Math.floor((nowMs - baseAtMs) / 1000));
  const scan = baseScan + elapsed;
  const ts = new Date(nowMs).toISOString();
  const scenario = opts.scenario ?? "normal";

  const loops: Record<string, Json> = clone(baseLoops);
  for (const [name, ov] of Object.entries(opts.loopsOverride ?? {})) {
    if (!loops[name]) continue;
    if (ov.sp !== undefined) loops[name].sp = ov.sp;
    if (ov.auto !== undefined) loops[name].auto = ov.auto;
    if (ov.out !== undefined) loops[name].out = ov.out;
  }

  const rows: Json[] = [];
  const byTag: Record<string, Json> = {};
  for (const meta of baseInstruments) {
    const tag: string = meta.tag;
    const dp = decimals(meta);
    const lsb = Math.pow(10, -dp);
    const f = Math.pow(10, dp);
    const rnd = (x: number) => Math.round(x * f) / f;
    const amp = AMPS[tag] ?? 0.05;
    const [lo, hi] = meta.range as [number, number];

    let value: number;
    let ma: number | null;
    let raw: number | null;
    let pct: number;
    let quality: string;
    let valueText: string;

    if (isDiscrete(meta)) {
      value = meta.value;
      ma = null;
      raw = Math.round(value);
      pct = round1(((value - lo) / (hi - lo)) * 100);
      quality = "good";
      valueText = meta.value_text;
    } else {
      let rawVal: number;
      if (meta.kind === "valve") rawVal = valvePos(meta.value, tag, scan, amp, lsb);
      else rawVal = meta.value + noise(tag, scan, amp, lsb);
      if (tag === "AIT-101") rawVal = Math.max(0, Math.min(14, rawVal));
      value = rnd(rawVal);
      pct = ((value - lo) / (hi - lo)) * 100;

      if (meta.signal === SIGNAL_LOCAL) {
        ma = null;
        quality = "local";
      } else if (meta.kind === "controller") {
        const out = Number(loops[tag]?.out ?? 0);
        ma = round2(4 + (Math.max(0, Math.min(100, out)) / 100) * 16);
        quality = value < lo ? "under_range" : value > hi ? "over_range" : "good";
      } else {
        ma = round2(4 + (Math.max(0, Math.min(100, pct)) / 100) * 16);
        quality = value < lo ? "under_range" : value > hi ? "over_range" : "good";
      }
      raw = ma != null ? Math.round(((ma - 4) / 16) * 27648) : null;
      valueText = formatValue(meta, value, dp);
    }

    const row = {
      ...meta,
      value,
      value_text: valueText,
      ma,
      raw,
      pct: round1(pct),
      quality,
      alarm: false,
      alarm_codes: [],
      simulated: true,
      updated_at: ts,
    };
    rows.push(row);
    byTag[tag] = row;
  }

  for (const [name, loop] of Object.entries(loops)) {
    if (byTag[name]) loop.pv = byTag[name].value;
  }

  // Keep the process / actuator summary on the same numbers as the scan.
  const process: Json = clone(baseProcess);
  const setProc = (key: string, tag: string) => {
    const row = byTag[tag];
    if (row && process[key] && typeof process[key] === "object") {
      process[key].value = row.value;
      process[key].ma = row.ma;
    }
  };
  setProc("flow", "FT-101");
  setProc("level", "LT-101");
  setProc("temperature", "TT-101");
  setProc("pressure", "PT-101");
  if (process.level && typeof process.level === "object" && "metres" in process.level) {
    process.level.metres = Math.round((process.level.value / 100) * 8000) / 1000;
  }
  if (byTag["DPT-101"] && "filter_dp" in process) process.filter_dp = byTag["DPT-101"].value;
  if (byTag["PT-102"] && "distribution_pressure" in process) process.distribution_pressure = byTag["PT-102"].value;
  if (byTag["LT-102"] && "tank102_pct" in process) process.tank102_pct = byTag["LT-102"].value;
  if (byTag["LT-201"] && "tank201_pct" in process) process.tank201_pct = byTag["LT-201"].value;
  if (byTag["FT-201"] && "dosing_lph" in process) process.dosing_lph = byTag["FT-201"].value;

  const actuators: Json = clone(baseActuators);
  for (const tag of ["FCV-101", "LCV-101", "TCV-101", "PCV-101"]) {
    if (tag in actuators && byTag[tag]) actuators[tag] = byTag[tag].value;
  }

  return {
    ts,
    scan,
    scan_interval_ms: 1000,
    simulated: true,
    source: opts.source ?? "simulator",
    running: true,
    scenario,
    scenario_name: scenarioName(scenario),
    sim_time_s: opts.simTime ?? round1(baseSimTime + (nowMs - baseAtMs) / 1000),
    instruments: rows,
    instrument_count: rows.length,
    active_alarms: 0,
    process,
    actuators,
    loops,
    note:
      "Every reading is simulated and refreshes once per second in this browser " +
      "from the captured plant state, using the same deterministic noise as the API.",
  };
}

// ---------------------------------------------------------------------------
// Mutable local state for interactive pages
// ---------------------------------------------------------------------------

interface DemoRun {
  run_id: string;
  scenario: string;
  scenario_name: string;
  t: number;
  steps: number;
  running: boolean;
  loops: Record<string, { sp?: number; auto?: boolean; out?: number }>;
  history: Array<Record<string, number>>;
  events: Array<{ t: number; kind: string; message: string }>;
}

const local = {
  findings: [] as Json[],
  workOrders: [] as Json[],
  training: [] as Json[],
  tunings: [] as Json[],
  agentRuns: [] as Json[],
  calRecords: [] as Json[],
  simRows: [] as Json[],
  acceptance: null as Json,
  extractionCache: {} as Record<string, Json[]>,
  nextId: 1000,
};

let activeRun: DemoRun | null = null;
let runSeq = 0;

function initState() {
  local.findings = clone(fixtures["/projects/1/findings"] ?? []);
  local.workOrders = clone(fixtures["/projects/1/twin/work-orders"] ?? []);
  local.training = clone(fixtures["/projects/1/twin/training"] ?? []);
  local.tunings = clone(fixtures["/projects/1/twin/loops/configs"] ?? []);
  local.agentRuns = clone(fixtures["/projects/1/agents/runs"] ?? []);
  local.calRecords = clone(fixtures["/projects/1/twin/calibration"] ?? []);
  local.simRows = clone(fixtures["/projects/1/sim/runs"]?.runs ?? []);
  local.acceptance = clone(fixtures["/projects/1/twin/commissioning/acceptance"] ?? null);
  local.extractionCache = {};
}

function extractionList(drawingId: string): Json[] {
  if (!(drawingId in local.extractionCache)) {
    local.extractionCache[drawingId] = clone(fixtures[`/drawings/${drawingId}/extractions`] ?? []);
  }
  return local.extractionCache[drawingId];
}

function newRun(scenario: string): DemoRun {
  runSeq += 1;
  const stamp = (Date.now() % 0xffffff).toString(16).toUpperCase().padStart(6, "0");
  return {
    run_id: `DEMO-${stamp}${String(runSeq).padStart(2, "0")}`,
    scenario,
    scenario_name: scenarioName(scenario),
    t: 0,
    steps: 0,
    running: true,
    loops: {},
    history: [],
    events: [{ t: 0, kind: "run", message: `run started — ${scenarioName(scenario)}` }],
  };
}

function requireRun(runId: string): DemoRun {
  if (activeRun && activeRun.run_id === runId) return activeRun;
  throw new HttpError(404, `Run ${runId} not found (static demo keeps one live run)`);
}

function buildSimState(run: DemoRun): Json {
  const live = generateLive(Date.now(), {
    source: "simulator",
    scenario: run.scenario,
    simTime: round1(run.t),
    loopsOverride: run.loops,
  });
  return {
    run_id: run.run_id,
    simulated: true,
    note:
      "Static demo simulator: values follow the captured plant baseline with the " +
      "same per-second measurement noise as the API. Connect the backend for full process dynamics.",
    scenario: run.scenario,
    scenario_name: run.scenario_name,
    t: round1(run.t),
    running: run.running,
    fault_active: run.scenario !== "normal",
    steps: run.steps,
    process: live.process,
    actuators: live.actuators,
    loops: live.loops,
    alarms: [],
    active_alarms: 0,
    events: run.events,
    history: run.history,
  };
}

// ---------------------------------------------------------------------------
// Fixture lookup helpers
// ---------------------------------------------------------------------------

function fx(key: string): Json {
  if (key in fixtures) return clone(fixtures[key]);
  throw new HttpError(404, `No fixture for ${key}`);
}

function fxOpt(key: string): Json | undefined {
  return key in fixtures ? fixtures[key] : undefined;
}

function scenarioLookup(base: string, scenario: string): Json {
  const hit = fxOpt(`${base}?scenario=${scenario}`) ?? fxOpt(`${base}?scenario=normal`);
  if (hit === undefined) throw new HttpError(404, `No fixture for ${base}`);
  return clone(hit);
}

function filterList(list: Json[], query: string | null): Json[] {
  if (!query) return list;
  const needle = query.toLowerCase();
  return list.filter((item) => JSON.stringify(item).toLowerCase().includes(needle));
}

function canonicalKey(url: URL, rel: string): string {
  const drop = new Set<string>(["run_id"]);
  if (rel.endsWith("/twin/alarms")) drop.add("seconds");
  if (rel.endsWith("/twin/efficiency") || rel.endsWith("/twin/efficiency/compare")) {
    drop.add("seconds");
    drop.add("pump_efficiency");
    drop.add("tariff");
  }
  if (rel.includes("/twin/replay/scenario/")) drop.add("seconds");
  if (rel.endsWith("/tags") || rel.endsWith("/equipment")) drop.add("q");
  if (rel.endsWith("/catalog")) {
    drop.add("q");
    drop.add("category");
  }
  const pairs: Array<[string, string]> = [];
  url.searchParams.forEach((v, k) => {
    if (v !== "" && !drop.has(k)) pairs.push([k, v]);
  });
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1));
  const q = pairs
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
  return q ? `${rel}?${q}` : rel;
}

function assetUrl(kind: "drawingFile" | "pageRender", id: number, page?: number): string | null {
  if (!manifest) return null;
  let rel: string | undefined;
  if (kind === "drawingFile") rel = manifest.assets.drawing_files[String(id)];
  else rel = manifest.assets.drawing_pages[String(id)]?.[String(page ?? 1)];
  return rel ? new URL(BASE + rel, location.href).href : null;
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

function handleRoute(method: string, rel: string, url: URL, body: Json): Json {
  const q = url.searchParams;
  const iso = () => new Date().toISOString();

  // ---- health / misc -----------------------------------------------------
  if (method === "GET" && rel === "/health") {
    return {
      status: "ok",
      database: "ok",
      llm_enabled: false,
      version: "3.0.0",
      mongodb: backendUrl ? "configured" : "static-demo",
      demo: true,
    };
  }
  if (method === "GET" && rel === "/projects") return fx("/projects");
  if (method === "GET" && rel === "/ops/metrics") return fx("/ops/metrics");
  if (method === "GET" && rel === "/catalog") {
    let list = fx("/catalog");
    const qs = q.get("q");
    const cat = q.get("category");
    if (qs) list = filterList(list, qs);
    if (cat) list = list.filter((p: Json) => String(p.category ?? "").toLowerCase() === cat.toLowerCase());
    return list;
  }

  // ---- project-scoped ----------------------------------------------------
  let m = /^\/projects\/(\d+)(\/.*)?$/.exec(rel);
  if (m) {
    const pid = m[1];
    const sub = m[2] ?? "";
    const at = (path: string) => `/projects/${pid}${path}`;
    const at1 = (path: string) => `/projects/1${path}`;

    if (method === "GET" && sub === "/dashboard") return fx(at1("/dashboard"));
    if (method === "GET" && sub === "/tags") return filterList(fx(at1("/tags")), q.get("q"));
    if (method === "GET" && sub === "/equipment") return filterList(fx(at1("/equipment")), q.get("q"));
    if (method === "GET" && sub === "/revisions") return fx(at1("/revisions"));
    if (method === "GET" && sub === "/simulations") return fx(at1("/simulations"));

    if (sub === "/drawings") {
      if (method === "GET") return fx(at1("/drawings"));
      if (method === "POST") {
        // Static demo: acknowledge the upload with the bundled sample drawing
        // so the viewer has real pages and extractions to display.
        const drawings: Json[] = fx(at1("/drawings"));
        return drawings[drawings.length - 1];
      }
    }

    if (method === "GET" && sub === "/audit") {
      const limit = Number(q.get("limit") ?? 200);
      const key = `/projects/1/audit?limit=${limit === 25 ? 25 : 200}`;
      const rows: Json[] = fx(key);
      return rows.slice(0, limit);
    }

    if (method === "GET" && sub === "/agents/runs") return local.agentRuns;
    if (method === "POST" && sub === "/agents/run") {
      const prev: Json = local.agentRuns[0] ?? {};
      const run = {
        ...clone(prev),
        id: ++local.nextId,
        status: "completed",
        started_at: iso(),
        finished_at: iso(),
        steps: clone(prev.steps ?? []),
      };
      local.agentRuns = [run, ...local.agentRuns];
      return run;
    }

    if (method === "GET" && sub === "/findings") return local.findings;

    if (sub.startsWith("/reports/") && method === "POST") {
      const kind = sub.slice("/reports/".length);
      const entry = manifest?.assets.reports[kind];
      if (!entry) throw new HttpError(404, `Report kind ${kind} not bundled`);
      return {
        kind,
        filename: entry.filename,
        bytes: entry.bytes,
        url: new URL(BASE + entry.path, location.href).href,
      };
    }

    // ---- twin ------------------------------------------------------------
    if (method === "GET" && sub === "/twin/live") {
      if (activeRun) {
        const live = generateLive(Date.now(), {
          source: "simulator",
          scenario: activeRun.scenario,
          simTime: round1(activeRun.t),
          loopsOverride: activeRun.loops,
        });
        return { ...live, running: activeRun.running, active_alarms: 0 };
      }
      return generateLive(Date.now());
    }
    if (method === "GET" && sub === "/twin/instruments") return fx(at1("/twin/instruments"));
    if (method === "GET" && sub.startsWith("/twin/instruments/")) {
      const tag = decodeURIComponent(sub.slice("/twin/instruments/".length));
      const all: Json[] = fixtures["/projects/1/twin/instruments"]?.instruments ?? [];
      const hit = all.find((i) => i.tag === tag);
      if (!hit) throw new HttpError(404, `Instrument ${tag} not found`);
      return clone(hit);
    }
    if (method === "GET" && sub === "/twin/plc") return scenarioLookup(at1("/twin/plc"), q.get("scenario") ?? "normal");
    if (method === "GET" && sub === "/twin/plc/sequences") {
      return scenarioLookup(at1("/twin/plc/sequences"), q.get("scenario") ?? "normal");
    }
    if (method === "GET" && sub === "/twin/cause-effect") return fx(at1("/twin/cause-effect"));
    if (method === "GET" && sub === "/twin/loops") return fx(at1("/twin/loops"));
    if (sub === "/twin/loops/configs") {
      if (method === "GET") return local.tunings;
      if (method === "POST") {
        const id = ++local.nextId;
        local.tunings.push({ id, ...clone(body), created_at: iso() });
        return { id };
      }
    }
    if (method === "POST" && sub === "/twin/loops/simulate") {
      const canned: Json = clone(fixtures["__post:/projects/1/twin/loops/simulate"] ?? {});
      const loopDef: Json | undefined = (fixtures["/projects/1/twin/loops"]?.loops ?? []).find(
        (l: Json) => l.tag === (body?.loop ?? "FIC-101"),
      );
      return {
        ...canned,
        loop: body?.loop ?? canned.loop,
        tuning: body?.tuning ?? canned.tuning,
        setpoint: body?.step_to ?? canned.setpoint,
        unit: loopDef?.unit ?? canned.unit,
        variable: loopDef?.variable ?? canned.variable,
        final_element: loopDef?.final ?? canned.final_element,
      };
    }
    if (method === "POST" && sub === "/twin/loops/compare") {
      const canned: Json = clone(fixtures["__post:/projects/1/twin/loops/compare"] ?? {});
      if (canned.a && body?.a) canned.a.tuning = body.a;
      if (canned.b && body?.b) canned.b.tuning = body.b;
      return canned;
    }
    if (method === "POST" && sub === "/twin/what-if") {
      return { scenario: body?.scenario ?? "normal", seconds: body?.seconds ?? 60, before: {}, after: {}, delta: {}, notes: [], reasoning: "" };
    }
    if (method === "GET" && sub === "/twin/alarms") return scenarioLookup(at1("/twin/alarms"), q.get("scenario") ?? "fcv_stuck");
    if (method === "GET" && sub === "/twin/commissioning/workflow") return fx(at1("/twin/commissioning/workflow"));
    if (sub === "/twin/commissioning/acceptance") {
      if (method === "GET") return local.acceptance;
      if (method === "POST") {
        local.acceptance = { ...clone(local.acceptance), executed_at: iso() };
        return local.acceptance;
      }
    }
    if (method === "GET" && sub === "/twin/commissioning/punch") return fx(at1("/twin/commissioning/punch"));
    if (method === "GET" && /^\/twin\/commissioning\/(loop-check|stroke|pump)$/.test(sub)) {
      const kind = sub.split("/").pop();
      const tag = q.get("tag") ?? (kind === "loop-check" ? "FT-101" : kind === "stroke" ? "FCV-101" : "P-101A");
      const hit =
        fxOpt(`${at1(`/twin/commissioning/${kind}`)}?tag=${tag}`) ??
        fxOpt(`${at1(`/twin/commissioning/${kind}`)}?tag=${kind === "loop-check" ? "FT-101" : kind === "stroke" ? "FCV-101" : "P-101A"}`);
      if (hit === undefined) throw new HttpError(404, `No ${kind} fixture`);
      return clone(hit);
    }
    if (method === "GET" && sub === "/twin/calibration") return local.calRecords;
    if (sub.startsWith("/twin/calibration/")) {
      const tag = decodeURIComponent(sub.slice("/twin/calibration/".length));
      const phase = q.get("phase") ?? "as-found";
      const key = `${at1("/twin/calibration")}/${tag}?phase=${phase}`;
      if (method === "GET") {
        return fxOpt(key) ?? fxOpt(`${at1("/twin/calibration")}/${tag}?phase=as-found`) ?? fxOpt(`${at1("/twin/calibration")}/FT-101?phase=as-found`) ?? {};
      }
      const cal = fxOpt(key) ?? fxOpt(`${at1("/twin/calibration")}/${tag}?phase=as-found`) ?? {};
      const record = { ...clone(cal), id: ++local.nextId };
      local.calRecords.push(record);
      return record;
    }
    if (method === "GET" && sub === "/twin/sensor-health") return fx(at1("/twin/sensor-health"));
    if (sub === "/twin/work-orders") {
      if (method === "GET") return local.workOrders;
      if (method === "POST") {
        const id = ++local.nextId;
        const code = `WO-${id}`;
        local.workOrders = [
          {
            id,
            code,
            title: body?.title ?? "Work order",
            equipment_tag: body?.equipment_tag ?? "",
            priority: body?.priority ?? "medium",
            status: "open",
            description: body?.description ?? "",
            source: body?.source ?? "operator",
            created_at: iso(),
          },
          ...local.workOrders,
        ];
        return { id, code };
      }
    }
    if (method === "POST" && sub === "/twin/work-orders/close") {
      const id = Number(body?.id);
      const hit = local.workOrders.find((o) => Number(o.id) === id);
      if (hit) hit.status = "closed";
      return { id, status: "closed" };
    }
    if (sub === "/twin/training") {
      if (method === "GET") return local.training;
    }
    if (method === "POST" && sub === "/twin/training/complete") {
      const level = Number(body?.level);
      const hit = local.training.find((t) => Number(t.level) === level);
      if (hit) {
        hit.status = "complete";
        hit.score = Number(body?.score ?? 100);
      }
      return { level, status: "complete" };
    }
    if (method === "GET" && sub === "/twin/health") return fx(at1("/twin/health"));
    if (method === "GET" && sub === "/twin/library") return fx(at1("/twin/library"));
    if (method === "GET" && sub === "/twin/topology/validate") return fx(at1("/twin/topology/validate"));
    if (method === "GET" && sub === "/twin/topology/trace") {
      const tag = q.get("tag") ?? "TK-101";
      const dir = q.get("direction") ?? "both";
      const sc = q.get("scenario") ?? "normal";
      const base = at1("/twin/topology/trace");
      const hit =
        fxOpt(`${base}?direction=${dir}&scenario=${sc}&tag=${tag}`) ??
        fxOpt(`${base}?direction=${dir}&scenario=normal&tag=${tag}`) ??
        fxOpt(`${base}?direction=both&scenario=normal&tag=${tag}`) ??
        fxOpt(`${base}?direction=downstream&scenario=normal&tag=TK-101`);
      if (hit === undefined) throw new HttpError(404, `No trace fixture for ${tag}`);
      return clone(hit);
    }
    if (method === "GET" && sub === "/twin/topology") return scenarioLookup(at1("/twin/topology"), q.get("scenario") ?? "normal");
    if (method === "GET" && sub === "/twin/replay/traces") return fx(at1("/twin/replay/traces"));
    if (method === "GET" && sub.startsWith("/twin/replay/traces/")) {
      return fx(`${at1("/twin/replay/traces")}/${sub.slice("/twin/replay/traces/".length)}`);
    }
    if (method === "GET" && sub.startsWith("/twin/replay/scenario/")) {
      const sc = decodeURIComponent(sub.slice("/twin/replay/scenario/".length));
      return fxOpt(`${at1("/twin/replay/scenario")}/${sc}`) ?? fx(`${at1("/twin/replay/scenario")}/normal`);
    }
    if (method === "GET" && sub === "/twin/efficiency/compare") return fx(at1("/twin/efficiency/compare"));
    if (method === "GET" && sub === "/twin/efficiency") return scenarioLookup(at1("/twin/efficiency"), q.get("scenario") ?? "normal");

    // ---- simulator -------------------------------------------------------
    if (method === "GET" && sub === "/sim/scenarios") return fx(at1("/sim/scenarios"));
    if (method === "GET" && sub === "/sim/runs") {
      return { runs: local.simRows, live: activeRun && activeRun.running ? [activeRun.run_id] : [] };
    }
    if (method === "POST" && sub === "/sim/start") {
      activeRun = newRun(body?.scenario ?? "normal");
      return buildSimState(activeRun);
    }
    m = /^\/sim\/([^/]+)\/(state|step|pause|resume|reset|setpoint|mode|alarms\/ack|investigate|record)$/.exec(sub);
    if (m) {
      const runId = m[1];
      const op = m[2];
      if (method === "GET" && op === "state") return buildSimState(requireRun(runId));
      if (method !== "POST") throw new HttpError(405, "Method not allowed");
      const run = requireRun(runId);
      switch (op) {
        case "step": {
          const steps = Math.max(1, Math.floor(Number(body?.steps ?? 1)));
          const speed = Number(body?.speed ?? 1.0);
          run.t += steps * speed;
          run.steps += steps;
          const live = generateLive(Date.now(), {
            source: "simulator",
            scenario: run.scenario,
            simTime: round1(run.t),
            loopsOverride: run.loops,
          });
          const p = live.process;
          run.history.push({
            t: round1(run.t),
            flow: p.flow?.value ?? 0,
            level: p.level?.value ?? 0,
            temp: p.temperature?.value ?? 0,
            temperature: p.temperature?.value ?? 0,
            pressure: p.pressure?.value ?? 0,
            fcv: live.actuators["FCV-101"] ?? 0,
            tcv: live.actuators["TCV-101"] ?? 0,
          });
          if (run.history.length > 400) run.history.splice(0, run.history.length - 400);
          return buildSimState(run);
        }
        case "pause":
          run.running = false;
          return buildSimState(run);
        case "resume":
          run.running = true;
          return buildSimState(run);
        case "reset":
          activeRun = newRun(run.scenario);
          return buildSimState(activeRun);
        case "setpoint": {
          const loop = String(body?.loop ?? "");
          run.loops[loop] = { ...(run.loops[loop] ?? {}), sp: Number(body?.value) };
          return buildSimState(run);
        }
        case "mode": {
          const loop = String(body?.loop ?? "");
          const prev = run.loops[loop] ?? {};
          run.loops[loop] = {
            ...prev,
            auto: body?.mode === "auto",
            ...(body?.output != null ? { out: Number(body.output) } : {}),
          };
          return buildSimState(run);
        }
        case "alarms/ack":
          return buildSimState(run);
        case "investigate": {
          const investigation: TInvestigation = {
            run_id: run.run_id,
            scenario: run.scenario,
            scenario_name: run.scenario_name,
            first_out: null,
            symptoms: [],
            timeline: run.events.map((e) => ({ t: e.t, kind: e.kind, message: e.message })),
            candidates: [],
            checklist: [
              "Confirm the four controllers are in AUTO and at setpoint.",
              "Compare the live scan against the captured plant baseline.",
              "Connect the operator backend (README live tunnel) for full rule-based diagnosis.",
            ],
            reasoning_mode: "deterministic (static demo)",
            note:
              "Static demo: diagnosis runs on the bundled baseline; the tunnel-connected backend adds live rule-based fault candidates.",
          };
          return investigation;
        }
        case "record": {
          const label = String(body?.label ?? "");
          const id = ++local.nextId;
          local.simRows = [
            {
              run_id: run.run_id,
              scenario: run.scenario,
              status: "recorded",
              steps: run.steps,
              sim_time_s: round1(run.t),
              alarm_count: 0,
              actor: "demo.engineer",
              started_at: iso(),
              ended_at: null,
            },
            ...local.simRows,
          ];
          return {
            id,
            run_id: run.run_id,
            scenario: run.scenario,
            points: run.history.length,
            duration_s: round1(run.t),
            label,
            alarms: 0,
            note: "Recorded in browser memory (static demo).",
          };
        }
      }
    }
    if (method === "POST" && sub === "/simulate") {
      return { run_id: "DEMO-SIMULATE", scenario: body?.scenario ?? "normal", points: [], note: "Static demo." };
    }
  }

  // ---- drawings ----------------------------------------------------------
  m = /^\/drawings\/(\d+)\/(pages|extractions)$/.exec(rel);
  if (m && method === "GET") {
    const did = m[1];
    if (m[2] === "pages") {
      const pages = manifest?.assets.drawing_pages[did] ?? {};
      return Object.keys(pages)
        .map((n) => ({ page_number: Number(n), width: 1190, height: 842 }))
        .sort((a, b) => a.page_number - b.page_number);
    }
    return extractionList(did);
  }
  m = /^\/extractions\/(\d+)$/.exec(rel);
  if (m && method === "PATCH") {
    const id = Number(m[1]);
    for (const did of ["1", "2", "3"]) {
      const list = extractionList(did);
      const hit = list.find((e) => Number(e.id) === id);
      if (hit) {
        if (body?.tag != null) hit.tag = body.tag;
        if (body?.description != null) hit.description = body.description;
        hit.corrected = true;
        return hit;
      }
    }
    return { id, ...clone(body), corrected: true };
  }

  // ---- thread / findings / reports ---------------------------------------
  m = /^\/findings\/(\d+)$/.exec(rel);
  if (m && method === "PATCH") {
    const id = Number(m[1]);
    const hit = local.findings.find((f) => Number(f.id) === id);
    if (!hit) throw new HttpError(404, `Finding ${id} not found`);
    for (const k of ["status", "assigned_reviewer", "resolution"]) {
      if (body?.[k] !== undefined) hit[k] = body[k];
    }
    return hit;
  }
  if (method === "POST" && rel === "/thread/map") {
    const cov = fxOpt("/thread/1/coverage") ?? { coverage_pct: 100 };
    return { ok: true, coverage: { pct: cov.coverage_pct } };
  }
  if (method === "GET" && rel === "/thread/1/coverage") return fx("/thread/1/coverage");
  m = /^\/thread\/(\d+)\/([^/]+)$/.exec(rel);
  if (m && method === "GET") {
    const tag = decodeURIComponent(m[2]);
    const hit = fxOpt(`/thread/1/${tag}`);
    if (hit === undefined) throw new HttpError(404, `Tag ${tag} is not in the thread graph`);
    return clone(hit);
  }

  // ---- generic fixture fallback -----------------------------------------
  if (method === "GET") {
    const key = canonicalKey(url, rel);
    if (key in fixtures) return clone(fixtures[key]);
    console.warn("[demo] missing fixture:", key);
    if (rel.endsWith("s")) return [];
    return {};
  }
  console.warn("[demo] unhandled request:", method, rel);
  return { ok: true, demo: true };
}

// ---------------------------------------------------------------------------
// Fetch interception, backend attach, bootstrap
// ---------------------------------------------------------------------------

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function handleLocal(method: string, url: URL, init?: RequestInit): Promise<Response> {
  try {
    if (ready) await ready;
  } catch (e) {
    return jsonResponse({ detail: `Static demo assets failed to load: ${String(e)}` }, 503);
  }
  const rel = url.pathname.slice(4) || "/";
  let body: Json = null;
  if (typeof init?.body === "string" && init.body) {
    try {
      body = JSON.parse(init.body);
    } catch {
      body = null;
    }
  }
  try {
    const out = handleRoute(method, rel, url, body);
    return jsonResponse(out);
  } catch (e) {
    if (e instanceof HttpError) return jsonResponse({ detail: e.message }, e.status);
    console.warn("[demo] handler failed:", method, rel, e);
    return jsonResponse({ detail: String(e) }, 500);
  }
}

const demoFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let url: URL;
  try {
    url = new URL(rawUrl, location.href);
  } catch {
    return nativeFetch(input, init);
  }
  if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) {
    return nativeFetch(input, init);
  }
  const method = (
    init?.method ??
    (typeof input === "object" && "method" in input ? (input as Request).method : undefined) ??
    "GET"
  ).toUpperCase();

  // Prefer the attached backend when one is reachable; fall back to the
  // in-browser engine if it is down or does not know the route.
  if (backendUrl && Date.now() >= backendDownUntil) {
    const liveGet = method === "GET" && /\/twin\/live(?:\?|$)/.test(url.pathname + url.search);
    const limit = liveGet ? LIVE_FORWARD_TIMEOUT_MS : FORWARD_TIMEOUT_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let missed = false;
    try {
      const ctrl = new AbortController();
      timer = setTimeout(() => ctrl.abort(), limit);
      const res = await nativeFetch(`${backendUrl}${url.pathname}${url.search}`, { ...init, signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        forwardFails = 0;
        return res;
      }
      // 400/401/403/409/422 are genuine backend answers; pass them through.
      if (res.status >= 400 && res.status < 500 && res.status !== 404 && res.status !== 408 && res.status !== 429) {
        forwardFails = 0;
        return res;
      }
      missed = true;
    } catch {
      if (timer) clearTimeout(timer);
      missed = true;
    }
    if (missed) {
      forwardFails += 1;
      if (forwardFails >= 2) {
        // Two misses in a row: open the circuit so a dead or wedged tunnel
        // costs nothing further. Live polls retry after 45 s (so a recovered
        // backend re-attaches without a reload); everything else after 5 min.
        backendDownUntil = Date.now() + (liveGet ? LIVE_BACKOFF_MS : BACKOFF_MS);
        forwardFails = 0;
      }
    }
  }

  return handleLocal(method, url, init);
};

async function loadDemo(): Promise<void> {
  const get = async (name: string): Promise<Json> => {
    const res = await nativeFetch(new URL(`${BASE}demo/${name}`, location.href).href, { cache: "no-store" });
    if (!res.ok) throw new Error(`demo/${name}: HTTP ${res.status}`);
    return res.json();
  };
  const [f, baseline, mf] = await Promise.all([
    get("fixtures.json"),
    get("live-baseline.json"),
    get("manifest.json"),
  ]);
  fixtures = f;
  manifest = mf as DemoManifest;
  baseScan = Number(baseline.scan) || 0;
  baseAtMs = Date.parse(baseline.ts) || Date.now();
  baseSimTime = Number(baseline.sim_time_s) || 0;
  baseInstruments = baseline.instruments ?? [];
  baseProcess = baseline.process ?? {};
  baseLoops = baseline.loops ?? {};
  baseActuators = baseline.actuators ?? {};
  initState();
}

async function probeBackend(attempt = 0): Promise<void> {
  let retry = true;
  try {
    const params = new URLSearchParams(location.search);
    let url =
      params.get("api") ||
      (() => {
        try {
          return localStorage.getItem("pt_demo_backend") || "";
        } catch {
          return "";
        }
      })();
    if (!url) {
      const res = await nativeFetch(new URL(`${BASE}api-base.json`, location.href).href, { cache: "no-store" });
      if (res.ok) {
        const cfg = await res.json();
        if (typeof cfg?.url === "string") url = cfg.url;
      }
    }
    if (!url) {
      retry = false; // pure standalone build: nothing to attach to
      return;
    }
    url = url.replace(/\/+$/, "");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
    const res = await nativeFetch(`${url}/api/health`, { signal: ctrl.signal, cache: "no-store" }).finally(() => {
      clearTimeout(timer);
    });
    if (res.ok) {
      backendUrl = url;
      console.info("[planttwin demo] connected to backend", url);
      return;
    }
  } catch {
    /* backend not up yet or tunnel slow - retry below */
  }
  if (!retry) return;
  const delay = PROBE_RETRY_MS[Math.min(attempt, PROBE_RETRY_MS.length - 1)];
  window.setTimeout(() => { void probeBackend(attempt + 1); }, delay);
}

/** Install the in-browser backend. Call once, before React renders. */
export async function installStaticDemo(): Promise<void> {
  if (installed) return;
  installed = true;
  nativeFetch = window.fetch.bind(window);
  (window as unknown as { __ptDemo?: unknown }).__ptDemo = { assetUrl, backend: () => backendUrl };
  ready = loadDemo();
  void ready.catch((e) => console.warn("[planttwin demo] asset load failed", e));
  window.fetch = demoFetch as typeof fetch;
  void probeBackend();
}
