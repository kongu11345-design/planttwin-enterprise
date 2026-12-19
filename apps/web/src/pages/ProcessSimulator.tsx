/** 3D Process Simulator — the operator workspace.
 *
 * One page, three jobs: drive the live model, look at it in 3D, and diagnose
 * what it is doing. The 3D scene is fed from the same snapshot the trends and
 * the alarm list read, so nothing on screen can disagree with anything else.
 *
 * Every value here is SIMULATED. No command leaves this page for a real PLC.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sim as simApi, twin as twinApi } from "../api/client";
import type { TInvestigation, TScenario, TSimState, TLive } from "../api/client";
import { useApp } from "../store/AppContext";
import { qualityLabel, useLive } from "../store/LiveContext";
import { Badge, Card, ErrorBox, SectionTitle } from "../components/ui";
import { Bar, Legend, LineChart } from "../components/charts";
import { PlantScene, type LiveSnapshot, type ViewPreset } from "../viewer3d/PlantScene";
import { FALLBACK_PLANT, ZONE_CAMERA, ZONES, ZONE_SHORT, type PlantEquip } from "../plant/layout";

const SPEEDS = [1, 2, 5];
const VIEWS: Array<[ViewPreset, string]> = [["iso", "Isometric"], ["top", "Plan"], ["front", "Elevation"], ["side", "Side"]];
const MODES = [
  ["plant", "Full plant"],
  ["zone", "Zone view"],
  ["equipment", "Equipment inspection"],
  ["flow", "Process flow"],
  ["instrument", "Instrumentation"],
  ["alarm", "Alarm investigation"],
] as const;

type Mode = (typeof MODES)[number][0];

const LOOP_LABELS: Record<string, string> = {
  "FIC-101": "Flow · FCV-101",
  "LIC-101": "Level · LCV-101",
  "TIC-101": "Temperature · TCV-101",
  "PIC-101": "Pressure · PCV-101",
};

function toLive(s: TSimState | null): LiveSnapshot | undefined {
  if (!s) return undefined;
  // `process` is not uniform: flow/level/temperature/pressure are sensor objects
  // ({ value, unit, alarm }), while filter_dp and distribution_pressure are bare
  // floats. Read both shapes rather than assuming one.
  const num = (v: unknown): number =>
    typeof v === "number" ? v : ((v as { value?: number } | undefined)?.value ?? 0);
  const pump = s.actuators["P-101A"] as { running?: boolean } | boolean | undefined;
  return {
    flow: num(s.process.flow),
    level: num(s.process.level),
    temperature: num(s.process.temperature),
    pressure: num(s.process.pressure),
    fcv: (s.actuators["FCV-101"] as number) ?? 0,
    tcv: (s.actuators["TCV-101"] as number) ?? 0,
    pumpRunning: typeof pump === "boolean" ? pump : !!pump?.running,
    filterDp: num(s.process.filter_dp),
    alarmTags: s.alarms.filter((a) => !a.acked).map((a) => a.tag),
  };
}

/** Same snapshot shape, sourced from the ambient 1 Hz scan when no simulator
 *  run exists yet — so the 3D scene still animates on first visit. */
function scanToLive(scan: TLive | null): LiveSnapshot | undefined {
  if (!scan) return undefined;
  const num = (v: unknown): number =>
    typeof v === "number" ? v : ((v as { value?: number } | undefined)?.value ?? 0);
  const pump = scan.actuators["P-101A"] as { running?: boolean } | boolean | undefined;
  return {
    flow: num(scan.process.flow),
    level: num(scan.process.level),
    temperature: num(scan.process.temperature),
    pressure: num(scan.process.pressure),
    fcv: (scan.actuators["FCV-101"] as number) ?? 0,
    tcv: (scan.actuators["TCV-101"] as number) ?? 0,
    pumpRunning: typeof pump === "boolean" ? pump : !!pump?.running,
    filterDp: num(scan.process.filter_dp),
    alarmTags: scan.instruments.filter((r) => r.alarm).map((r) => r.tag),
  };
}

export default function ProcessSimulator() {
  const { projectId, refresh } = useApp();
  const { live: liveScan, receivedAt: liveReceivedAt, stale: liveStale } = useLive();
  const [scenarios, setScenarios] = useState<TScenario[]>([]);
  const [scenario, setScenario] = useState("normal");
  const [state, setState] = useState<TSimState | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<Mode>("plant");
  const [zone, setZone] = useState<string>(ZONES[0]);
  const [selected, setSelected] = useState<string | null>("TIC-101");
  const [labels, setLabels] = useState(true);
  const [view, setView] = useState<ViewPreset>("iso");
  const [presetTick, setPresetTick] = useState(0);
  const [focus, setFocus] = useState({ pos: [20, 22, 34] as [number, number, number], target: [0, 2, 2] as [number, number, number], signal: 0 });
  const [investigation, setInvestigation] = useState<TInvestigation | null>(null);
  const [equipment, setEquipment] = useState<PlantEquip[]>(FALLBACK_PLANT);
  const [chart, setChart] = useState<"process" | "actuators">("process");
  const timer = useRef<number | null>(null);
  // Mirrors `playing` synchronously. A /step already in flight when Pause is
  // clicked resolves after the pause response and carries running:true; without
  // this guard it overwrote the paused snapshot and the button bar flipped back
  // to "running" while the model was held.
  const playingRef = useRef(false);
  // Same idea for the run id: reset mints a new run and retires the old one, so
  // a /step still in flight against the old id answers 404. Without this check
  // that stale 404 stopped the fresh run at t=0.
  const runIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    simApi.scenarios(projectId).then((r) => setScenarios(r.scenarios)).catch((e) => setError(String(e)));
  }, [projectId]);

  // Equipment list comes from the twin registry when it is reachable, so the 3D
  // scene and the instrument page agree on positions and zones.
  useEffect(() => {
    if (!projectId) return;
    twinApi.instruments(projectId)
      .then((r) => {
        const byTag = new Map(FALLBACK_PLANT.map((e) => [e.tag, e]));
        const merged = FALLBACK_PLANT.map((e) => {
          const inst = r.instruments.find((i) => i.tag === e.tag);
          return inst?.zone ? { ...e, zone: inst.zone } : e;
        });
        // keep any instrument that has no layout entry out of the scene rather
        // than parking it at the origin
        for (const inst of r.instruments) if (!byTag.has(inst.tag)) continue;
        setEquipment(merged);
      })
      .catch(() => setEquipment(FALLBACK_PLANT));
  }, [projectId]);

  const start = useCallback(async (sc: string) => {
    if (!projectId) return;
    setBusy(true); setError(""); setInvestigation(null);
    try {
      const s = await simApi.start(projectId, sc, 1.0);
      setState(s); setRunId(s.run_id); setScenario(sc); setPlaying(true);
      playingRef.current = true; runIdRef.current = s.run_id;
      refresh();
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(false); }
  }, [projectId, refresh]);

  // the tick loop: one API call per real second carrying `speed` model seconds
  useEffect(() => {
    if (!playing || !runId || !projectId) return;
    let alive = true;
    const tick = async () => {
      try {
        const s = await simApi.step(projectId, runId, speed, 1.0);
        // drop responses that land after the operator hit Pause/E-STOP, or that
        // belong to a run id reset has already retired
        if (alive && playingRef.current && runIdRef.current === runId) setState(s);
      } catch (e) {
        if (alive && playingRef.current && runIdRef.current === runId) {
          setError(String((e as Error).message));
          playingRef.current = false;
          setPlaying(false);
        }
      }
    };
    timer.current = window.setInterval(tick, 1000);
    return () => { alive = false; if (timer.current) window.clearInterval(timer.current); };
  }, [playing, runId, projectId, speed]);

  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); }, []);

  const live = useMemo(() => toLive(state) ?? scanToLive(liveScan), [state, liveScan]);

  const history = state?.history ?? [];
  const series = useMemo(() => {
    const h = history.slice(-180);
    if (chart === "actuators") {
      return {
        labels: ["FCV-101 %", "TCV-101 %"],
        series: [
          { label: "FCV-101 %", values: h.map((p) => p.fcv ?? 0), color: "rgb(var(--signal-ok))" },
          { label: "TCV-101 %", values: h.map((p) => p.tcv ?? 0), color: "rgb(var(--signal-warn))" },
        ],
        sp: undefined as number | undefined,
      };
    }
    return {
      labels: ["Flow m³/h", "Level %", "Temp °C", "Pressure bar"],
      series: [
        { label: "Flow m³/h", values: h.map((p) => p.flow ?? 0), color: "rgb(var(--signal-ok))" },
        { label: "Pressure bar", values: h.map((p) => p.pressure ?? 0), color: "rgb(var(--signal-ok))", dashed: true },
        { label: "Level %", values: h.map((p) => p.level ?? 0), color: "rgb(var(--signal-warn))", axis: "right" as const },
        // the historian writes `temp`; the sensor object calls it `temperature`.
        // Read both so the series is the real trace and not a flat zero line.
        { label: "Temp °C", values: h.map((p) => p.temp ?? p.temperature ?? 0), color: "rgb(var(--signal-high))", axis: "right" as const },
      ],
      sp: state?.loops["FIC-101"]?.sp,
    };
  }, [history, chart, state]);

  async function act(fn: () => Promise<TSimState>) {
    try { setState(await fn()); } catch (e) { setError(String((e as Error).message)); }
  }

  async function resetRun() {
    if (!projectId || !runId) return;
    setError("");
    // re-key now so any /step already in flight against the retiring id is
    // ignored instead of being treated as a failure of the new run
    runIdRef.current = null;
    try {
      const s = await simApi.reset(projectId, runId);
      // Reset mints a fresh run id and retires the old one from the server
      // registry. Without following it every later step answered 404 and the
      // run sat still at t=0.
      setState(s); setRunId(s.run_id);
      runIdRef.current = s.run_id;
      playingRef.current = true; setPlaying(true);
      refresh();
    } catch (e) {
      runIdRef.current = runId;
      setError(String((e as Error).message));
    }
  }

  async function emergencyStop() {
    if (!projectId || !runId) return;
    playingRef.current = false;
    setPlaying(false);
    try {
      await simApi.pause(projectId, runId);
      for (const loop of ["FIC-101", "LIC-101", "TIC-101", "PIC-101"]) {
        const s = await simApi.mode(projectId, runId, loop, "manual", loop === "PIC-101" ? 0 : 0);
        setState(s);
      }
    } catch (e) { setError(String((e as Error).message)); }
  }

  async function investigate() {
    if (!projectId || !runId) return;
    try { setInvestigation(await simApi.investigate(projectId, runId)); }
    catch (e) { setError(String((e as Error).message)); }
  }

  function applyMode(m: Mode) {
    setMode(m);
    if (m === "zone") {
      const cam = ZONE_CAMERA[zone] ?? ZONE_CAMERA[ZONES[0]];
      setFocus({ pos: cam.pos, target: cam.target, signal: Date.now() });
    } else if (m === "equipment" && selected) {
      const eq = equipment.find((e) => e.tag === selected);
      if (eq) setFocus({ pos: [eq.x + 6, eq.y + 5, eq.z + 8], target: [eq.x, eq.y + 1.5, eq.z], signal: Date.now() });
    } else if (m === "plant") {
      setFocus({ pos: [20, 22, 34], target: [0, 2, 2], signal: Date.now() });
    }
  }

  const alarms = state?.alarms ?? [];
  const activeAlarms = alarms.filter((a) => !a.acked);
  const p = state?.process;
  const running = state?.running ?? false;

  return (
    <div className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionTitle title="3D process simulator"
          subtitle="Four interacting variables — flow, level, temperature, pressure — under four PID loops. All values are simulated." />
        <div className="flex items-center gap-2">
          {runId && (
            <span className="chip font-mono">
              run {runId} · t={state?.t?.toFixed(0) ?? 0}s · {state?.steps ?? 0} scans
            </span>
          )}
          <Badge tone="medium">SIMULATED</Badge>
        </div>
      </div>

      {error && <ErrorBox message={error} />}

      {/* ---- operator bar ------------------------------------------------- */}
      <div className="panel px-4 py-3 flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={() => start(scenario)} disabled={busy || !projectId}>
          {runId ? "Restart run" : "Start"}
        </button>
        <button className="btn" disabled={!runId || !running}
          onClick={() => { playingRef.current = false; setPlaying(false); if (projectId && runId) act(() => simApi.pause(projectId, runId)); }}>
          Pause
        </button>
        {/* Resume keys off the model's own run flag. Gating it on the local
            `playing` flag as well left it disabled after every pause, because
            pausing clears both - the button never came back. */}
        <button className="btn" disabled={!runId || running}
          onClick={() => { playingRef.current = true; setPlaying(true); if (projectId && runId) act(() => simApi.resume(projectId, runId)); }}>
          Resume
        </button>
        <button className="btn" disabled={!runId} onClick={resetRun}>
          Reset
        </button>
        <button className="btn-danger" disabled={!runId} onClick={emergencyStop}>
          E-STOP
        </button>

        <div className="mx-2 h-6 w-px bg-slate-700" />

        <span className="label">Speed</span>
        {SPEEDS.map((s) => (
          <button key={s} onClick={() => setSpeed(s)}
            className={`btn text-xs ${speed === s ? "border-accent-500 text-accent-400" : ""}`}>
            {s}×
          </button>
        ))}

        <div className="mx-2 h-6 w-px bg-slate-700" />

        <span className="label">Scenario</span>
        <select className="input text-xs min-w-[240px]" value={scenario}
          onChange={(e) => { setScenario(e.target.value); start(e.target.value); }}>
          {scenarios.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <span className={`inline-flex items-center gap-1.5 text-2xs ${playing && running ? "text-signal-ok" : "text-slate-400"}`}>
          <span className={playing && running ? "live-dot" : "w-1.5 h-1.5 rounded-full bg-slate-600"} />
          {playing && running ? "running" : "held"}
        </span>
      </div>

      {/* ---- 3D + panels --------------------------------------------------- */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4">
        <div className="space-y-3">
          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-700/60">
              <span className="label">View</span>
              {MODES.map(([id, label]) => (
                <button key={id} onClick={() => applyMode(id)}
                  className={`btn-ghost text-2xs ${mode === id ? "text-accent-400 border-accent-500/40 bg-accent-500/10" : ""}`}>
                  {label}
                </button>
              ))}
              <div className="ml-auto flex items-center gap-2">
                {mode === "zone" && (
                  <select className="input text-2xs py-1" value={zone}
                    onChange={(e) => {
                      setZone(e.target.value);
                      const cam = ZONE_CAMERA[e.target.value];
                      if (cam) setFocus({ pos: cam.pos, target: cam.target, signal: Date.now() });
                    }}>
                    {ZONES.map((z) => <option key={z} value={z}>{ZONE_SHORT[z] ?? z}</option>)}
                  </select>
                )}
                <select className="input text-2xs py-1" value={view}
                  onChange={(e) => { setView(e.target.value as ViewPreset); setPresetTick((t) => t + 1); }}>
                  {VIEWS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
                <button className="btn-ghost text-2xs" onClick={() => setLabels((v) => !v)}>
                  {labels ? "Labels on" : "Labels off"}
                </button>
              </div>
            </div>
            <div className="h-[440px] bg-navy-950">
              <PlantScene
                equipment={equipment}
                selected={selected}
                onSelect={(t) => { setSelected(t); if (mode === "equipment") applyMode("equipment"); }}
                showLabels={labels}
                focus={focus}
                viewPreset={view}
                presetTick={presetTick}
                walk={false}
                live={live}
                zoneFilter={mode === "zone" || mode === "alarm" ? zone : null}
              />
            </div>
            <div className="px-3 py-2 border-t border-slate-700/60 flex flex-wrap items-center gap-x-5 gap-y-1 text-2xs text-slate-400">
              <span>flow {live?.flow.toFixed(1) ?? "—"} m³/h</span>
              <span>level {live?.level.toFixed(1) ?? "—"} %</span>
              <span>temp {live?.temperature.toFixed(1) ?? "—"} °C</span>
              <span>pressure {live?.pressure.toFixed(2) ?? "—"} bar(g)</span>
              <span>FCV {live?.fcv.toFixed(0) ?? "—"} %</span>
              <span>TCV {live?.tcv.toFixed(0) ?? "—"} %</span>
              <span className="ml-auto text-slate-500">
                {mode === "alarm" ? "alarm view: zone dimmed to the alarming area" : "animation driven by engine state"}
              </span>
            </div>
          </div>

          <Card title="Trends" right={
            <div className="flex gap-1">
              <button className={`btn-ghost text-2xs ${chart === "process" ? "text-accent-400" : ""}`}
                onClick={() => setChart("process")}>process</button>
              <button className={`btn-ghost text-2xs ${chart === "actuators" ? "text-accent-400" : ""}`}
                onClick={() => setChart("actuators")}>actuators</button>
            </div>
          }>
            <LineChart series={series.series} height={230}
              yLabel={chart === "actuators" ? "% open" : "m³/h · bar"}
              y2Label={chart === "actuators" ? "" : "% · °C"}
              xLabel="simulated seconds"
              setpointLine={chart === "process" && series.sp != null
                ? { value: series.sp, label: `FIC SP ${series.sp.toFixed(1)}` } : undefined} />
            <Legend items={series.series.map((s) => ({ label: s.label, color: s.color, dashed: s.dashed }))} />
            {runId && history.length < 2 && (
              <div className="text-2xs text-slate-500 mt-1">
                Historian records one point every 5 simulated seconds — the first trace point lands at t = 5 s
                and a line needs two.
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-3">
          {/* loops */}
          <Card title="Control loops" right={<span className="text-2xs text-slate-500">4 loops</span>}>
            <div className="space-y-2.5">
              {Object.entries(state?.loops ?? {}).map(([tag, l]) => (
                <div key={tag} className="border border-slate-700/60 rounded px-2.5 py-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-slate-200">{tag}</div>
                      <div className="text-2xs text-slate-500">{LOOP_LABELS[tag]}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className={`text-2xs px-1.5 py-0.5 rounded border ${l.auto
                        ? "border-accent-500/40 text-accent-400" : "border-signal-warn/40 text-signal-warn"}`}>
                        {l.auto ? "AUTO" : "MAN"}
                      </span>
                      <button className="btn-ghost text-2xs"
                        onClick={() => runId && projectId && act(() => simApi.mode(projectId, runId, tag, l.auto ? "manual" : "auto", l.auto ? l.out : undefined))}>
                        {l.auto ? "→MAN" : "→AUTO"}
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-2 text-2xs font-mono tabular-nums">
                    <span className="text-slate-400">PV <span className="text-slate-100">{l.pv.toFixed(2)}</span></span>
                    <span className="text-slate-400">SP <span className="text-slate-100">{l.sp.toFixed(2)}</span></span>
                    <span className="text-slate-400">CO <span className={l.saturated ? "text-signal-trip" : "text-slate-100"}>{l.out.toFixed(1)}%</span></span>
                  </div>
                  <div className="mt-1.5"><Bar pct={l.out} /></div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input type="range" className="flex-1 accent-[rgb(var(--accent-500))]" min={-1} max={1}
                      step={0.1}
                      value={0}
                      onChange={(e) => {
                        const delta = Number(e.target.value);
                        if (!delta || !runId || !projectId) return;
                        const next = l.sp + delta;
                        act(() => simApi.setpoint(projectId, runId, tag, next));
                        e.target.value = "0";
                      }} />
                    <span className="text-2xs text-slate-500">SP trim</span>
                  </div>
                  {l.saturated && <div className="text-2xs text-signal-trip mt-1">output saturated · {l.windup_corrections} windup corrections</div>}
                </div>
              ))}
              {!state && <div className="text-xs text-slate-500">Start a run to see the loops.</div>}
            </div>
          </Card>

          {/* process values */}
          <Card title="Process variables">
            <div className="grid grid-cols-2 gap-2">
              {[
                ["Flow", p?.flow, "m³/h"],
                ["Level", p?.level, "%"],
                ["Temperature", p?.temperature, "°C"],
                ["Pressure", p?.pressure, "bar(g)"],
                ["Filter dP", p?.filter_dp, "bar"],
                ["Level (m)", p?.level?.metres, "m"],
              ].map(([label, val, unit]) => {
                // A bare float (filter_dp) and a sensor object ({value, alarm})
                // both arrive in `process`; normalise before formatting, or the
                // float path calls .toFixed on undefined and unmounts the page.
                const raw = val as
                  | number
                  | { value: number; alarm?: string | null; label?: string }
                  | undefined;
                const v = typeof raw === "number" ? { value: raw } : raw;
                return (
                  <div key={String(label)} className="panel-flat px-2.5 py-2">
                    <div className="text-2xs text-slate-500">{String(label)}</div>
                    <div className={`text-base font-mono tabular-nums ${v?.alarm ? "text-signal-trip" : "text-slate-100"}`}>
                      {v && Number.isFinite(v.value) ? v.value.toFixed(2) : "—"}{" "}
                      <span className="text-2xs text-slate-500">{String(unit)}</span>
                    </div>
                    {v?.label && <div className="text-2xs text-slate-600">{v.label}</div>}
                  </div>
                );
              })}
            </div>
            <div className="mt-2 text-2xs text-slate-500">
              Pressure is gauge pressure. Absolute would read {(p ? p.pressure.value + 1.013 : 0).toFixed(2)} bar.
            </div>
          </Card>

          {/* actuators */}
          <Card title="Actuators and drives">
            <div className="space-y-1.5 text-2xs font-mono">
              {Object.entries(state?.actuators ?? {}).map(([tag, v]) => (
                <div key={tag} className="flex items-center justify-between">
                  <span className="text-slate-400">{tag}</span>
                  <span className="text-slate-100">
                    {typeof v === "boolean" ? (v ? "ENERGISED" : "de-energised")
                      : typeof v === "number" ? v.toFixed(1)
                      // pump drives arrive as an object, not a number - Number(v) on one of
                      // those printed NaN in the list
                      : v && typeof v === "object"
                        ? `${(v as { running?: boolean }).running ? "running" : "stopped"}`
                          + `${(v as { speed?: number }).speed != null ? ` · ${(v as { speed: number }).speed.toFixed(0)} %` : ""}`
                          + `${(v as { health?: number }).health != null ? ` · health ${(v as { health: number }).health.toFixed(2)}` : ""}`
                        : String(v)}
                  </span>
                </div>
              ))}
              {!state && <div className="text-slate-500 font-sans">No run.</div>}
            </div>
          </Card>
        </div>
      </div>

      {/* ---- 1 Hz live scan: every instrument and transducer on the plant ------- */}
      <Card
        title={`Live instrument scan — all ${liveScan?.instruments.length ?? 0} sensors every ${liveScan?.scan_interval_ms ?? 1000} ms`}
        right={
          <span className="text-2xs text-slate-500">
            {liveScan
              ? `scan #${liveScan.scan} · source ${liveScan.source} · plant t=${liveScan.sim_time_s.toFixed(0)}s · ${liveScan.active_alarms} alarms · ${liveReceivedAt ? `${Math.max(0, Math.round((Date.now() - liveReceivedAt) / 1000))}s ago` : "—"}`
              : liveStale ? "live scan unavailable" : "waiting for first scan…"}
          </span>
        }
      >
        {!liveScan && <div className="text-xs text-slate-500">The 1 Hz scan starts as soon as the API answers.</div>}
        {liveScan && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-5 gap-y-0.5 font-mono text-2xs max-h-80 overflow-auto scroll-thin">
              {liveScan.instruments.map((r) => (
                <div key={r.tag} className="flex items-center gap-2 border-b border-slate-800/50 py-[3px]">
                  <span className="w-[58px] shrink-0 text-accent-400">{r.tag}</span>
                  <span className="w-14 shrink-0 truncate text-slate-500" title={r.name}>{r.kind}</span>
                  <span className={`flex-1 text-right tabular-nums ${r.alarm ? "text-signal-trip" : r.quality === "under_range" || r.quality === "over_range" ? "text-signal-warn" : "text-slate-100"}`}>
                    {r.value_text}
                  </span>
                  <span className="w-[70px] shrink-0 text-right tabular-nums text-slate-400">
                    {r.ma != null ? `${r.ma.toFixed(2)} mA` : r.quality === "local" ? "local" : "discrete"}
                  </span>
                  <span className="w-[58px] shrink-0 text-right tabular-nums text-slate-500">
                    {r.raw != null ? `#${r.raw}` : "—"}
                  </span>
                  <span className={`w-[62px] shrink-0 text-right ${r.alarm ? "text-signal-trip" : "text-slate-600"}`}>
                    {r.alarm ? r.alarm_codes[0] ?? "ALARM" : qualityLabel(r.quality)}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-2xs text-slate-500">
              <span>{liveScan.note}</span>
              <span className="ml-auto font-mono">updated {new Date(liveScan.ts).toLocaleTimeString()}</span>
            </div>
          </>
        )}
      </Card>

      {/* ---- alarms + investigation ---------------------------------------- */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card title="Alarms" right={
          <span className="text-2xs text-slate-500">{activeAlarms.length} unacknowledged / {alarms.length} total</span>
        }>
          {alarms.length === 0 && <div className="text-xs text-slate-500">No alarms in this run.</div>}
          <div className="space-y-1.5 max-h-72 overflow-auto scroll-thin">
            {[...alarms].reverse().map((a) => (
              <div key={`${a.code}-${a.tag}-${a.t}`}
                className={`flex items-start gap-2 rounded border px-2 py-1.5 ${a.acked
                  ? "border-slate-700/60 bg-navy-950/40"
                  : a.severity === "critical" ? "border-signal-trip/50 bg-[#e05252]/8"
                    : "border-signal-warn/40 bg-[#d6a348]/6"}`}>
                <span className="font-mono text-2xs text-slate-500 w-12 shrink-0">{a.t.toFixed(0)}s</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-2xs font-semibold text-slate-200">{a.code}</span>
                    <Badge tone={a.severity === "critical" ? "critical" : "medium"}>{a.severity}</Badge>
                    <span className="font-mono text-2xs text-slate-500">{a.tag}</span>
                  </div>
                  <div className="text-2xs text-slate-300">{a.message}</div>
                  <div className="text-2xs text-slate-500 font-mono">value {a.value.toFixed(2)} · limit {a.limit.toFixed(2)}</div>
                </div>
                {!a.acked && (
                  <button className="btn-ghost text-2xs shrink-0"
                    onClick={() => runId && projectId && act(() => simApi.ack(projectId, runId, a.code, a.tag))}>
                    ack
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card title="Fault investigation" right={
          <button className="btn text-2xs" onClick={investigate} disabled={!runId}>Investigate</button>
        }>
          {!investigation && (
            <div className="text-xs text-slate-500">
              Run a scenario, then investigate. The diagnosis is deterministic — it reads the alarm
              order, the loop states and the process trend, and ranks candidate causes. No language
              model is consulted for the numbers.
            </div>
          )}
          {investigation && (
            <div className="space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="medium">{investigation.scenario}</Badge>
                <span className="text-slate-400">{investigation.scenario_name}</span>
                <span className="chip">{investigation.reasoning_mode}</span>
              </div>
              {investigation.first_out && (
                <div className="panel-flat px-2.5 py-2">
                  <div className="label mb-1">First out</div>
                  <div className="font-mono text-2xs text-signal-trip">
                    {investigation.first_out.code} · {investigation.first_out.tag} · t={investigation.first_out.t.toFixed(0)}s
                  </div>
                  <div className="text-2xs text-slate-300">{investigation.first_out.message}</div>
                </div>
              )}
              <div>
                <div className="label mb-1">Observed</div>
                <ul className="space-y-0.5 text-2xs text-slate-300">
                  {investigation.symptoms.map((s) => <li key={s}>· {s}</li>)}
                </ul>
              </div>
              <div>
                <div className="label mb-1">Candidate causes, ranked</div>
                <ul className="space-y-0.5">
                  {investigation.candidates.map((c) => (
                    <li key={c.cause} className="text-2xs">
                      {/* the engine ranks causes as primary / secondary; older wording was high / medium */}
                      <span className={`font-mono ${/^(primary|high)$/.test(c.confidence) ? "text-signal-ok"
                        : /^(secondary|medium)$/.test(c.confidence) ? "text-signal-warn" : "text-slate-400"}`}>
                        [{c.confidence}]
                      </span>{" "}
                      <span className="text-slate-200">{c.cause}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="label mb-1">Field checks, in order</div>
                <ol className="space-y-0.5 text-2xs text-slate-300 list-decimal list-inside">
                  {investigation.checklist.map((c) => <li key={c}>{c}</li>)}
                </ol>
              </div>
              <div className="text-2xs text-slate-500">{investigation.note}</div>
            </div>
          )}
        </Card>
      </div>

      {/* ---- signal chain -------------------------------------------------- */}
      <SignalChain projectId={projectId} tag={selected} runState={state} />
    </div>
  );
}

/** Process → sensor → transmitter → PLC → controller → actuator, with the live
 *  numbers spliced in from the same snapshot the 3D scene is reading. */
function SignalChain({ projectId, tag, runState }: {
  projectId: number | null; tag: string | null; runState: TSimState | null;
}) {
  const [inst, setInst] = useState<Awaited<ReturnType<typeof twinApi.instrument>> | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [own, setOwn] = useState<string>("");
  const activeTag = own || tag || "";

  useEffect(() => {
    if (!projectId) return;
    twinApi.instruments(projectId).then((r) => setTags(r.instruments.map((i) => i.tag))).catch(() => setTags([]));
  }, [projectId]);
  useEffect(() => {
    if (!projectId || !activeTag) return;
    twinApi.instrument(projectId, activeTag).then(setInst).catch(() => setInst(null));
  }, [projectId, activeTag]);

  const loop = inst?.loop && runState ? runState.loops[inst.loop] : undefined;

  return (
    <Card title="Signal path"
      right={
        <select className="input text-2xs py-1" value={activeTag} onChange={(e) => setOwn(e.target.value)}>
          {tags.length === 0 && <option value="">no instruments</option>}
          {tags.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      }>
      <div className="text-2xs text-slate-500 mb-2">
        Process → sensor → transmitter → PLC channel → controller → final element. Selecting a device in
        the 3D view loads the same chain here.
      </div>
      {!inst && <div className="text-xs text-slate-500">No instrument selected.</div>}
      {inst && (
        <div className="grid grid-cols-1 md:grid-cols-6 gap-1.5">
          {inst.signal_chain.map((s, i) => (
            <div key={i} className="panel-flat px-2 py-1.5 relative">
              <div className="text-2xs uppercase tracking-wider text-slate-500">{s.stage}</div>
              <div className="text-2xs text-slate-200 leading-snug">{s.detail}</div>
              {i < inst.signal_chain.length - 1 && (
                <span className="hidden md:block absolute -right-1.5 top-1/2 text-slate-600">›</span>
              )}
            </div>
          ))}
        </div>
      )}
      {inst && (
        <div className="mt-2 grid grid-cols-2 md:grid-cols-4 gap-2 text-2xs">
          <div><span className="text-slate-500">range </span><span className="font-mono text-slate-200">{inst.range_min}–{inst.range_max} {inst.unit}</span></div>
          <div><span className="text-slate-500">signal </span><span className="font-mono text-slate-200">{inst.signal}</span></div>
          <div><span className="text-slate-500">channel </span><span className="font-mono text-slate-200">{inst.plc_channel || "—"}</span></div>
          <div><span className="text-slate-500">loop </span><span className="font-mono text-slate-200">{inst.loop || "monitoring"}</span></div>
        </div>
      )}
      {loop && (
        <div className="mt-2 panel-flat px-2.5 py-2">
          <div className="label mb-1">Live loop state — {inst?.loop}</div>
          <div className="grid grid-cols-4 gap-2 text-2xs font-mono">
            <span className="text-slate-400">PV <span className="text-slate-100">{loop.pv.toFixed(2)}</span></span>
            <span className="text-slate-400">SP <span className="text-slate-100">{loop.sp.toFixed(2)}</span></span>
            <span className="text-slate-400">CO <span className="text-slate-100">{loop.out.toFixed(1)}%</span></span>
            <span className="text-slate-400">mode <span className="text-slate-100">{loop.auto ? "AUTO" : "MAN"}</span></span>
          </div>
        </div>
      )}
    </Card>
  );
}
