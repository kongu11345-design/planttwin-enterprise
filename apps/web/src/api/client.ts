import type {
  AgentRun, DashboardData, Drawing, Equipment, Extraction, Finding, Product,
  Project, SimResult, Tag, ThreadGraph,
} from "../types";

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";
// Static demo (GitHub Pages) bundles drawings, page renders and sample reports
// under BASE_URL/demo/... and answers /api/* in the tab. VITE_STATIC_DEMO is
// set only by `vite build --mode staticdemo`.
const STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === "1";
const demoAsset = (rel: string) => `${import.meta.env.BASE_URL || "/"}${rel.replace(/^\/+/, "")}`;
const RETRY_DELAYS_MS = [250, 700];
const TRANSIENT_STATUS = new Set([502, 503, 504]);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isRetryableError(err: unknown): boolean {
  // fetch() rejects with TypeError on network failure (socket closed, reset,
  // offline, aborted connection). Those are exactly the transient tunnel
  // glitches worth retrying; an HTTP error thrown below carries a numeric
  // status property and is checked separately.
  return err instanceof TypeError;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  // GET/HEAD are idempotent: retry on network errors and on 502/503/504
  // (tunnel edge could not reach the origin). Mutations retry only when the
  // edge answered 502/503/504 — a socket reset after the request was sent is
  // ambiguous, so a mutation is surfaced instead of silently replayed.
  const retries = method === "GET" || method === "HEAD" ? RETRY_DELAYS_MS.length : 0;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${BASE}${path}`, {
        headers: { "Content-Type": "application/json", ...(init?.body instanceof FormData ? {} : {}) },
        ...init,
      });
      if (!res.ok) {
        if (TRANSIENT_STATUS.has(res.status) && (method === "GET" || method === "HEAD")) {
          lastError = new Error(`${res.status} ${res.statusText}`);
          if (attempt < retries) {
            await sleep(RETRY_DELAYS_MS[attempt]);
            continue;
          }
        }
        const text = await res.text().catch(() => "");
        throw new Error(`${res.status} ${res.statusText}${text ? `: ${text.slice(0, 200)}` : ""}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      const transient = isRetryableError(err) || (err instanceof Error && /^\d{3} /.test(err.message));
      if (!transient || attempt >= retries) throw err;
      await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export const api = {
  health: () => req<{ status: string; database: string; llm_enabled: boolean; version: string }>("/api/health"),
  projects: () => req<Project[]>("/api/projects"),
  dashboard: (projectId: number) => req<DashboardData>(`/api/projects/${projectId}/dashboard`),
  drawings: (projectId: number) => req<Drawing[]>(`/api/projects/${projectId}/drawings`),
  drawingFileUrl: (drawingId: number) =>
    STATIC_DEMO ? demoAsset(`demo/drawings/${drawingId}/file.pdf`) : `${BASE}/api/drawings/${drawingId}/file`,
  drawingPages: (drawingId: number) =>
    req<Array<{ page_number: number; width: number; height: number }>>(`/api/drawings/${drawingId}/pages`),
  pageRenderUrl: (drawingId: number, page: number) =>
    STATIC_DEMO ? demoAsset(`demo/drawings/${drawingId}/page-${page}.png`) : `${BASE}/api/drawings/${drawingId}/pages/${page}/render`,
  extractions: (drawingId: number) => req<Extraction[]>(`/api/drawings/${drawingId}/extractions`),
  correctExtraction: (id: number, payload: { tag?: string; description?: string; actor?: string }) =>
    req<Extraction>(`/api/extractions/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  uploadDrawing: async (projectId: number, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${BASE}/api/projects/${projectId}/drawings`, { method: "POST", body: fd });
    if (!res.ok) throw new Error(await res.text());
    return (await res.json()) as Drawing;
  },
  tags: (projectId: number, q = "") => req<Tag[]>(`/api/projects/${projectId}/tags?q=${encodeURIComponent(q)}`),
  equipment: (projectId: number, q = "") => req<Equipment[]>(`/api/projects/${projectId}/equipment?q=${encodeURIComponent(q)}`),
  catalog: (q = "", category = "") =>
    req<Product[]>(`/api/catalog?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}`),
  thread: (projectId: number, tag: string) => req<ThreadGraph>(`/api/thread/${projectId}/${encodeURIComponent(tag)}`),
  coverage: (projectId: number) => req<{ total_tags: number; mapped: number; coverage_pct: number }>(`/api/thread/${projectId}/coverage`),
  mapTag: (projectId: number, tag: string, equipmentId: number, actor = "web.user") =>
    req<{ ok: boolean; coverage: { pct: number } }>(`/api/thread/map`, {
      method: "POST", body: JSON.stringify({ project_id: projectId, tag, equipment_id: equipmentId, actor }),
    }),
  runAgents: (projectId: number, drawingId?: number) =>
    req<AgentRun>(`/api/projects/${projectId}/agents/run${drawingId ? `?drawing_id=${drawingId}` : ""}`, { method: "POST" }),
  agentRuns: (projectId: number) => req<AgentRun[]>(`/api/projects/${projectId}/agents/runs`),
  findings: (projectId: number) => req<Finding[]>(`/api/projects/${projectId}/findings`),
  updateFinding: (id: number, payload: Partial<Pick<Finding, "status" | "assigned_reviewer" | "resolution">> & { actor?: string }) =>
    req<Finding>(`/api/findings/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  auditLog: (projectId: number, limit = 200) =>
    req<Array<{ id: number; actor: string; action: string; target: string; detail: Record<string, unknown>; created_at: string }>>(
      `/api/projects/${projectId}/audit?limit=${limit}`),
  revisions: (projectId: number) =>
    req<{ change_count: number; changes: Array<{ change_type: string; tag: string; field: string; old_value: string; new_value: string; affected_3d: boolean }> }>(
      `/api/projects/${projectId}/revisions`),
  simulate: (projectId: number, scenario: string, steps = 60) =>
    req<SimResult>(`/api/projects/${projectId}/simulate`, {
      method: "POST", body: JSON.stringify({ scenario, steps, dt_seconds: 1.0 }),
    }),
  simulations: (projectId: number) => req<Array<{ id: number; scenario: string; created_at: string }>>(`/api/projects/${projectId}/simulations`),
  generateReport: (projectId: number, kind: "pdf" | "xlsx" | "pptx") =>
    req<{ kind: string; filename: string; bytes: number; url: string }>(`/api/projects/${projectId}/reports/${kind}`, { method: "POST" }),
  opsMetrics: () => req<{
    application: { requests_total: number; errors_total: number; latency_ms_p50: number; latency_ms_p95: number; latency_ms_max: number; top_paths: [string, number][]; samples: number };
    data: Record<string, number>;
    llm_enabled: boolean;
    note: string;
  }>("/api/ops/metrics"),
};

// ---------------------------------------------------------------------------
// v3.0 twin endpoints. Types are declared inline where the shape is only used
// here; anything shared lives in types.ts.
// ---------------------------------------------------------------------------
export const twin = {
  instruments: (projectId: number) => req<{ instruments: TInstrument[]; count: number }>(`/api/projects/${projectId}/twin/instruments`),
  instrument: (projectId: number, tag: string) => req<TInstrument>(`/api/projects/${projectId}/twin/instruments/${tag}`),
  plc: (projectId: number, scenario = "normal") => req<TPlc>(`/api/projects/${projectId}/twin/plc?scenario=${scenario}`),
  sequences: (projectId: number, scenario = "normal") => req<TSequences>(`/api/projects/${projectId}/twin/plc/sequences?scenario=${scenario}`),
  causeEffect: (projectId: number) => req<TCauseEffect>(`/api/projects/${projectId}/twin/cause-effect`),
  loops: (projectId: number) => req<{ loops: TLoopDef[] }>(`/api/projects/${projectId}/twin/loops`),
  loopSimulate: (projectId: number, body: TLoopRequest) =>
    req<TLoopResult>(`/api/projects/${projectId}/twin/loops/simulate`, { method: "POST", body: JSON.stringify(body) }),
  loopCompare: (projectId: number, body: { loop: string; a: TTuning; b: TTuning; step_to?: number; seconds?: number }) =>
    req<{ a: TLoopResult; b: TLoopResult; verdict: string[] }>(`/api/projects/${projectId}/twin/loops/compare`, {
      method: "POST", body: JSON.stringify(body),
    }),
  saveTuning: (projectId: number, body: { loop_tag: string; label: string; tuning: TTuning; setpoint?: number; metrics?: unknown }) =>
    req<{ id: number }>(`/api/projects/${projectId}/twin/loops/configs`, { method: "POST", body: JSON.stringify(body) }),
  tunings: (projectId: number) => req<Array<Record<string, unknown>>>(`/api/projects/${projectId}/twin/loops/configs`),
  whatIf: (projectId: number, body: { scenario?: string; seconds?: number; setpoints?: Record<string, number>; pump_speed?: number }) =>
    req<TWhatIf>(`/api/projects/${projectId}/twin/what-if`, { method: "POST", body: JSON.stringify(body) }),
  alarms: (projectId: number, scenario = "fcv_stuck", seconds = 120) =>
    req<TAlarmRun>(`/api/projects/${projectId}/twin/alarms?scenario=${scenario}&seconds=${seconds}`),
  workflow: (projectId: number) => req<TWorkflow>(`/api/projects/${projectId}/twin/commissioning/workflow`),
  acceptance: (projectId: number) => req<TAcceptance>(`/api/projects/${projectId}/twin/commissioning/acceptance`),
  runAcceptance: (projectId: number) => req<TAcceptance>(`/api/projects/${projectId}/twin/commissioning/acceptance`, { method: "POST" }),
  loopCheck: (projectId: number, tag = "FT-101") => req<TLoopCheck>(`/api/projects/${projectId}/twin/commissioning/loop-check?tag=${tag}`),
  stroke: (projectId: number, tag = "FCV-101") => req<TStroke>(`/api/projects/${projectId}/twin/commissioning/stroke?tag=${tag}`),
  pump: (projectId: number, tag = "P-101A") => req<TPump>(`/api/projects/${projectId}/twin/commissioning/pump?tag=${tag}`),
  punch: (projectId: number) => req<{ derived: TPunch[]; stored: TPunch[] }>(`/api/projects/${projectId}/twin/commissioning/punch`),
  calibration: (projectId: number, tag: string, phase = "as-found") =>
    req<TCalibration>(`/api/projects/${projectId}/twin/calibration/${tag}?phase=${phase}`),
  recordCalibration: (projectId: number, tag: string, phase = "as-found") =>
    req<TCalibration & { id: number }>(`/api/projects/${projectId}/twin/calibration/${tag}?phase=${phase}`, { method: "POST" }),
  calibrationRecords: (projectId: number) => req<Array<Record<string, unknown>>>(`/api/projects/${projectId}/twin/calibration`),
  sensorHealth: (projectId: number) => req<TSensorHealth>(`/api/projects/${projectId}/twin/sensor-health`),
  live: (projectId: number) => req<TLive>(`/api/projects/${projectId}/twin/live`),
  workOrders: (projectId: number) => req<TWorkOrder[]>(`/api/projects/${projectId}/twin/work-orders`),
  createWorkOrder: (projectId: number, body: { title: string; equipment_tag?: string; priority?: string; description?: string; source?: string }) =>
    req<{ id: number; code: string }>(`/api/projects/${projectId}/twin/work-orders`, { method: "POST", body: JSON.stringify(body) }),
  closeWorkOrder: (projectId: number, id: number) =>
    req<{ id: number; status: string }>(`/api/projects/${projectId}/twin/work-orders/close`, { method: "POST", body: JSON.stringify({ id }) }),
  training: (projectId: number) => req<TTrainingLevel[]>(`/api/projects/${projectId}/twin/training`),
  completeTraining: (projectId: number, level: number, score = 100) =>
    req<{ level: number; status: string }>(`/api/projects/${projectId}/twin/training/complete`, { method: "POST", body: JSON.stringify({ level, score }) }),
  health: (projectId: number) => req<TTwinHealth>(`/api/projects/${projectId}/twin/health`),
  library: (projectId: number) => req<{ types: TLibraryType[]; count: number; rule: string }>(`/api/projects/${projectId}/twin/library`),
  topology: (projectId: number, scenario = "normal", runId?: string) =>
    req<TTopology>(`/api/projects/${projectId}/twin/topology?scenario=${scenario}${runId ? `&run_id=${runId}` : ""}`),
  trace: (projectId: number, tag: string, direction: "upstream" | "downstream" | "both" = "both",
    scenario = "normal", runId?: string) =>
    req<TTrace>(`/api/projects/${projectId}/twin/topology/trace?tag=${tag}&direction=${direction}&scenario=${scenario}${runId ? `&run_id=${runId}` : ""}`),
  validateTopology: (projectId: number) => req<TTopologyReport>(`/api/projects/${projectId}/twin/topology/validate`),
  replayTraces: (projectId: number) =>
    req<{ traces: TReplayTraceRow[]; count: number; note: string }>(`/api/projects/${projectId}/twin/replay/traces`),
  replayTrace: (projectId: number, id: number) =>
    req<TReplayTrace>(`/api/projects/${projectId}/twin/replay/traces/${id}`),
  replayScenario: (projectId: number, scenario: string, seconds = 240) =>
    req<TReplayTrace>(`/api/projects/${projectId}/twin/replay/scenario/${scenario}?seconds=${seconds}`),
  efficiency: (projectId: number, opts: { scenario?: string; seconds?: number; pumpEfficiency?: number; tariff?: number } = {}) =>
    req<TEfficiency>(`/api/projects/${projectId}/twin/efficiency?scenario=${opts.scenario ?? "normal"}`
      + `&seconds=${opts.seconds ?? 300}`
      + (opts.pumpEfficiency != null ? `&pump_efficiency=${opts.pumpEfficiency}` : "")
      + (opts.tariff != null ? `&tariff=${opts.tariff}` : "")),
  efficiencyCompare: (projectId: number, opts: { seconds?: number; pumpEfficiency?: number; tariff?: number } = {}) =>
    req<{ rows: TEnergyRow[]; count: number; seconds: number; assumptions: TEnergyAssumptions; note: string }>(
      `/api/projects/${projectId}/twin/efficiency/compare?seconds=${opts.seconds ?? 300}`
      + (opts.pumpEfficiency != null ? `&pump_efficiency=${opts.pumpEfficiency}` : "")
      + (opts.tariff != null ? `&tariff=${opts.tariff}` : "")),
};

export const sim = {
  scenarios: (projectId: number) => req<{ scenarios: TScenario[] }>(`/api/projects/${projectId}/sim/scenarios`),
  start: (projectId: number, scenario: string, dt = 1.0) =>
    req<TSimState>(`/api/projects/${projectId}/sim/start`, { method: "POST", body: JSON.stringify({ scenario, dt_seconds: dt }) }),
  state: (projectId: number, runId: string) => req<TSimState>(`/api/projects/${projectId}/sim/${runId}/state`),
  step: (projectId: number, runId: string, steps = 1, speed = 1.0) =>
    req<TSimState>(`/api/projects/${projectId}/sim/${runId}/step`, { method: "POST", body: JSON.stringify({ steps, speed }) }),
  pause: (projectId: number, runId: string) => req<TSimState>(`/api/projects/${projectId}/sim/${runId}/pause`, { method: "POST" }),
  resume: (projectId: number, runId: string) => req<TSimState>(`/api/projects/${projectId}/sim/${runId}/resume`, { method: "POST" }),
  reset: (projectId: number, runId: string) => req<TSimState>(`/api/projects/${projectId}/sim/${runId}/reset`, { method: "POST" }),
  setpoint: (projectId: number, runId: string, loop: string, value: number) =>
    req<TSimState>(`/api/projects/${projectId}/sim/${runId}/setpoint`, { method: "POST", body: JSON.stringify({ loop, value }) }),
  mode: (projectId: number, runId: string, loop: string, mode: "auto" | "manual", output?: number) =>
    req<TSimState>(`/api/projects/${projectId}/sim/${runId}/mode`, { method: "POST", body: JSON.stringify({ loop, mode, output }) }),
  ack: (projectId: number, runId: string, code: string, tag: string) =>
    req<TSimState>(`/api/projects/${projectId}/sim/${runId}/alarms/ack`, { method: "POST", body: JSON.stringify({ code, tag }) }),
  investigate: (projectId: number, runId: string) =>
    req<TInvestigation>(`/api/projects/${projectId}/sim/${runId}/investigate`, { method: "POST" }),
  record: (projectId: number, runId: string, label = "") =>
    req<{ id: number; run_id: string; scenario: string; points: number; duration_s: number; label: string; alarms: number; note: string }>(
      `/api/projects/${projectId}/sim/${runId}/record`, { method: "POST", body: JSON.stringify({ label }) }),
  runs: (projectId: number) => req<{ runs: TSimRunRow[]; live: string[] }>(`/api/projects/${projectId}/sim/runs`),
};

// ---- twin types ----------------------------------------------------------
export interface TInstrument {
  tag: string; name: string; kind: string; variable: string; unit: string;
  range_min: number; range_max: number; signal: string; plc_channel: string;
  loop: string; location: string; zone: string; purpose: string; measures: string;
  failure_modes: string[]; verification: string; controller: string; final_element: string;
  accuracy_pct: number; library_type: string | null;
  signal_chain: Array<{ stage: string; detail: string }>;
  library?: TLibraryType | null;
}
export interface TPlc {
  racks: Array<{ id: string; name: string; location: string; modules: Array<{ slot: number; part: string; kind: string; channels: number; description: string }> }>;
  channels: Array<{ address: string; kind: string; tag: string; description: string; unit: string; range: [number, number]; engineering: number; ma: number; raw: number; raw_max: number; percent: number }>;
  program: Array<{ id: string; type: string; description: string; output: string; inputs: string[]; expr: string; preset: number }>;
  logic_state: Record<string, number>;
  scan: { scan_count: number; timers: Record<string, { elapsed: number; q: boolean }>; counters: Record<string, number> };
  errors: Record<string, string>;
}
export interface TSeqStep { n: number; name: string; action: string; transition: string; complete: boolean; error: string | null }
export interface TSequences { startup: { steps: TSeqStep[]; current_step: number; complete: boolean }; shutdown: { steps: TSeqStep[]; current_step: number; complete: boolean } }
export interface TCauseEffect { causes: string[]; effects: string[]; rows: Array<{ cause: string; effects: Record<string, string> }>; legend: Record<string, string> }
export interface TLoopDef { tag: string; pv: string; final: string; variable: string; unit: string; sp: number; limits: [number, number]; description: string }
export interface TTuning { kp: number; ki: number; kd: number; out_min?: number; out_max?: number }
export interface TLoopRequest { loop: string; tuning: TTuning; step_to?: number; seconds?: number; sample_every?: number }
export interface TLoopMetrics { rise_time_s: number | null; overshoot_pct: number; settling_time_s: number | null; steady_state_error: number; settled: boolean }
export interface TLoopResult {
  loop: string; unit: string; variable: string; final_element: string; tuning: TTuning;
  setpoint: number; start_value: number; metrics: TLoopMetrics;
  trace: { t: number[]; pv: number[]; co: number[]; sp: number };
  saturated_scans: number;
}
export interface TWhatIf {
  scenario: string; seconds: number; before: Record<string, number>; after: Record<string, number>;
  delta: Record<string, number>; notes: string[]; reasoning: string;
}
export interface TAlarm { code: string; tag: string; severity: string; message: string; value: number; limit: number; t: number; acked: boolean }
export interface TAlarmRun { run_id: string; scenario: string; first_out: TAlarm | null; alarms: TAlarm[]; by_severity: Record<string, number>; events: Array<{ t: number; kind: string; message: string }>; ordering_note: string }
export interface TWorkflow { steps: Array<{ n: number; name: string; description: string; evidence_required: string; status: string; detail: string }>; tool: { score: number; punch_open: number; punch_category_a: number } }
export interface TAcceptance { suite: string; executed_at: string; total: number; passed: number; failed: number; result: string; tests: Array<{ name: string; category: string; expected: string; actual: string; status: string; evidence: string }>; note: string }
export interface TLoopCheck { tag: string; name: string; range: [number, number]; unit: string; cases: Array<{ id: string; name: string; symptom: string; cause: string; fix: string; detect: string; observed_ma: number; observed_pv: number }> }
export interface TStroke { tag: string; tolerance_pct: number; gain_error_pct: number; deadband_pct: number; hysteresis_pct: number; travel_time_s: number; rows: Array<{ command_pct: number; feedback_pct: number; deviation_pct: number; direction: string; pass: boolean }>; max_deviation_pct: number; result: string }
export interface TPump { tag: string; results: Array<{ check: string; expected: string; actual: string; pass: boolean; evidence: string }>; result: string }
export interface TPunch { id?: number; code: string; description: string; severity: string; status: string; owner: string; source?: string }
export interface TCalibration { tag: string; name: string; unit: string; phase: string; range: [number, number]; tolerance_pct_span: number; rows: Array<{ input_pct: number; applied: number; indicated: number; error_pct_span: number; tolerance_pct: number; pass: boolean }>; max_error_pct_span: number; result: string; certificate: string; note: string }
export interface TSensorRecordIssue { code: string; category: string; severity: string; evidence: string; action: string; status: string }
export interface TSensorHealthItem {
  tag: string; name: string; kind: string; variable: string; unit: string; range: [number, number];
  signal: string; plc_channel: string; loop: string; zone: string; location: string;
  controller: string; final_element: string; accuracy_pct: number;
  as_found_error_pct: number; tolerance_pct: number; error_ratio: number;
  calibration_result: string; calibration_certificate: string;
  simulated_install_year: number; age_years: number; service_life_years: number; past_service_life: boolean;
  status: "replace" | "recalibrate" | "plan_replacement" | "ok"; status_label: string; severity: string;
  action: string; replacement_item: string; record_issues: TSensorRecordIssue[]; simulated: boolean;
}
export interface TSensorHealth {
  audit_year: number; replace_ratio: number; simulated: boolean; note: string;
  rules: Record<string, string>; service_life_years: Record<string, number>;
  summary: { replace: number; recalibrate: number; plan_replacement: number; ok: number; total: number; with_record_issues: number; record_issue_rows: number };
  items: TSensorHealthItem[];
}
export interface TLiveInstrument {
  tag: string; name: string; kind: string; variable: string; unit: string; signal: string;
  plc_channel: string; loop: string; zone: string; range: [number, number];
  value: number; value_text: string; ma: number | null; raw: number | null;
  pct: number; quality: "good" | "local" | "under_range" | "over_range" | string;
  alarm: boolean; alarm_codes: string[]; simulated: boolean; updated_at: string;
}
export interface TLive {
  ts: string; scan: number; scan_interval_ms: number; simulated: boolean;
  source: "ambient" | "simulator" | "simulator-paused" | string;
  running: boolean; scenario: string; scenario_name: string; sim_time_s: number;
  instruments: TLiveInstrument[]; instrument_count: number; active_alarms: number;
  process: Record<string, any>; actuators: Record<string, any>; loops: Record<string, TLoopState>;
  note: string;
}
export interface TWorkOrder { id: number; code: string; title: string; equipment_tag: string; priority: string; status: string; description: string; source: string; created_at: string }
export interface TTrainingLevel { level: number; name: string; focus: string; task: string; status: string; score: number }
export interface TTwinHealth { overall_pct: number; checks: Array<{ check: string; score: number; detail: string }>; counts: Record<string, number>; note: string }
export interface TLibraryType {
  id: string; name: string; illustration: string; short: string; tag_prefix: string; category: string;
  maker: string; model: string; model_verified: boolean; function: string; purpose: string;
  measures: string; signal: string; location: string; model_3d: string; distinction: string;
  links: Array<{ label: string; url: string }>; tags: string[]; image_note: string;
}
export interface TScenario { id: string; name: string; summary: string; severity: string; inject_at_s: number | null; expect: string[]; checks: string[] }

// ---- process topology / flow tracer --------------------------------------
export type TPipeStatus = "flowing" | "restricted" | "closed" | "no flow";

export interface TTopoNode {
  tag: string; kind: "equipment" | "boundary"; degree: number;
  name?: string; medium?: string;
}

export interface TTopoEdge {
  tag: string; frm: string; to: string; medium: string; service: string; dn: number;
  valves: string[]; instruments: string[]; status: TPipeStatus; notes: string[];
  retained_pct?: number; stuck_valve?: string; signal_loss?: string;
}

export interface TTopoGraph {
  nodes: TTopoNode[]; edges: TTopoEdge[]; scenario: string;
  counts: {
    nodes: number; edges: number; equipment: number; boundaries: number;
    restricted: number; closed: number; no_flow: number;
  };
}

export interface TTopology {
  graph: TTopoGraph;
  by_medium: Record<string, string[]>;
  media: string[];
  restrictions: Record<string, { pipe: string; kind: string; note: string; retained_pct?: number; valve?: string; instrument?: string }>;
  source: string;
  run_id: string | null;
  simulated: boolean;
  note: string;
}

export interface TRoute {
  nodes: string[]; pipes: string[]; detail: TTopoEdge[];
  ends_at: string; blocked: boolean; degraded: boolean;
}

export interface TBranch {
  node: string;
  routes: Array<{ pipe: string; to: string }>;
}

export interface TTraceSide {
  pipes: TTopoEdge[];
  routes: TRoute[];
  shortest: TRoute | null;
  branches: TBranch[];
  terminals: string[];
}

export interface TTrace {
  tag: string; scenario: string; start: string; run_id: string | null;
  medium: string | null; media: string[];
  instruments: string[]; valves: string[];
  blockers: Array<{ pipe: string; status: TPipeStatus; notes: string[] }>;
  blocked: boolean; degraded: boolean;
  downstream?: TTraceSide;
  upstream?: TTraceSide;
}

export interface TTopologyReport {
  pipes: number; nodes: number; result: "PASS" | "REVIEW";
  model_findings: Array<{ code: string; tag?: string; pipe?: string; pipes?: string[]; detail: string; severity: string }>;
  register_findings: Array<{ code: string; tag: string; detail: string; severity: string }>;
  components: string[][];
  declared_cycles: string[][];
  checked_equipment: number;
  checked_instruments: number;
  note: string;
}

export interface TLoopState {
  sp: number; pv: number; unit: string; auto: boolean; out: number; integral: number;
  saturated: boolean; windup_corrections: number; terms: { p: number; i: number; d: number };
  tuning: { kp: number; ki: number; kd: number; out_min: number; out_max: number; direct: boolean };
}
export interface TSimState {
  run_id: string; simulated: boolean; note: string; scenario: string; scenario_name: string;
  t: number; running: boolean; fault_active: boolean; steps: number;
  process: Record<string, any>;
  actuators: Record<string, any>;
  loops: Record<string, TLoopState>;
  alarms: TAlarm[]; active_alarms: number;
  events: Array<{ t: number; kind: string; message: string }>;
  history: Array<Record<string, number>>;
}
export interface TInvestigation {
  run_id: string; scenario: string; scenario_name: string; first_out: TAlarm | null;
  symptoms: string[]; timeline: Array<{ t: number; kind: string; message: string }>;
  candidates: Array<{ cause: string; confidence: string }>; checklist: string[];
  reasoning_mode: string; note: string;
}
export interface TSimRunRow { run_id: string; scenario: string; status: string; steps: number; sim_time_s: number; alarm_count: number; actor: string; started_at: string; ended_at: string | null }

// ---- replay (historian) --------------------------------------------------
export interface TReplayTraceRow {
  id: number; run_id: string; scenario: string; label: string;
  kind: "recorded" | "re-simulated"; points: number; sample_s: number;
  duration_s: number; alarm_count: number; created_at: string | null;
}

export interface TReplayTrace {
  id: number | null; run_id: string; scenario: string; label: string;
  kind: "recorded" | "re-simulated";
  points: Array<Record<string, number>>;
  length: number; sample_s: number; duration_s: number;
  alarms: TAlarm[]; alarm_count: number;
  created_at: string | null; simulated: boolean; note?: string;
}

// ---- efficiency ----------------------------------------------------------
export interface TEnergyAssumptions {
  pump_efficiency: number; motor_efficiency: number;
  tariff_per_kwh: number; tariff_currency: string; note: string;
}

export interface TEnergyRow {
  scenario: string; name: string; severity: string;
  flow_m3h: number; pressure_bar: number; duty_pct: number; pump_health: number;
  hydraulic_kw: number; shaft_kw: number; motor_kw: number;
  specific_kwh_per_m3: number; filter_penalty_kw: number; total_kw: number;
  daily_kwh: number; cost_per_m3: number;
  pct_vs_normal: number; read: string;
}

export interface TEfficiency {
  scenario: string; scenario_name: string; run_id: string; seconds: number;
  operating_point: {
    flow_m3h: number; pressure_bar: number; temperature_c: number;
    level_pct: number; filter_dp_bar: number; pump_health: number;
  };
  energy: {
    hydraulic_kw: number; shaft_kw: number; motor_kw: number;
    specific_kwh_per_m3: number; filter_penalty_kw: number; total_kw: number;
    daily_kwh: number; daily_cost: number; cost_per_m3: number; currency: string;
  };
  treatment: {
    inlet_m3h: number; process_m3h: number; outlet_m3h: number;
    flow_sp_m3h: number; distribution_ratio_pct: number; tank_net_m3h: number;
    tank_trend_pct_per_h: number; tank_note: string;
    duty_pct: number; dosing_ratio_l_per_m3: number;
    temperature_band_c: [number, number]; alarms: number;
    saturated_scans: Record<string, number>;
  };
  assumptions: TEnergyAssumptions;
  comparison?: {
    baseline: Record<string, number | string>;
    delta_vs_normal: { specific_kwh_per_m3: number; total_kw: number; cost_per_m3: number };
  };
  simulated: boolean; note: string;
}
