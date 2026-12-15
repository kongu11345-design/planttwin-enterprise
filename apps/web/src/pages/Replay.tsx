/** Replay — scrub a recorded trace or a deterministic re-simulation.
 *
 * Two kinds of trace exist and they are labelled differently on purpose:
 *   recorded      stored points from a run that actually happened in this process
 *   re-simulated  the deterministic model re-run now, with the same inputs
 *
 * Playback runs entirely in the browser over the returned points; nothing is
 * re-simulated per frame, so what the scrubber shows is the stored sample.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  sim as simApi, twin as twinApi,
  type TReplayTrace, type TReplayTraceRow, type TScenario,
} from "../api/client";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle, Spinner } from "../components/ui";
import { LineChart } from "../components/charts";

const SPEEDS = [1, 2, 5, 10];

interface TracePoint {
  t: number; flow: number; level: number; temp: number; pressure: number;
  flow_sp: number; level_sp: number; temp_sp: number; pressure_sp: number;
  fcv: number; lcv: number; tcv: number; pcv: number;
}

export default function Replay() {
  const { projectId } = useApp();
  const [traces, setTraces] = useState<TReplayTraceRow[]>([]);
  const [scenarios, setScenarios] = useState<TScenario[]>([]);
  const [scenario, setScenario] = useState("normal");
  const [trace, setTrace] = useState<TReplayTrace | null>(null);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const timer = useRef<number | null>(null);

  const loadTraces = useCallback(() => {
    if (!projectId) return;
    twinApi.replayTraces(projectId).then((r) => setTraces(r.traces)).catch((e) => setError(String(e)));
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;
    loadTraces();
    simApi.scenarios(projectId).then((r) => setScenarios(r.scenarios)).catch(() => undefined);
  }, [projectId, loadTraces]);

  const points = (trace?.points ?? []) as unknown as TracePoint[];

  // playback
  useEffect(() => {
    if (!playing || points.length < 2) return;
    const ms = 500 / speed;
    timer.current = window.setInterval(() => {
      setIdx((i) => {
        if (i >= points.length - 1) { setPlaying(false); return i; }
        return i + 1;
      });
    }, ms);
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [playing, speed, points.length]);

  const loadTrace = (id: number) => {
    if (!projectId) return;
    setLoading(true);
    twinApi.replayTrace(projectId, id)
      .then((t) => { setTrace(t); setIdx(0); setPlaying(false); setError(""); })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  };

  const runScenario = () => {
    if (!projectId) return;
    setLoading(true);
    twinApi.replayScenario(projectId, scenario, 240)
      .then((t) => { setTrace(t); setIdx(0); setPlaying(false); setError(""); })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  };

  const recordLive = () => {
    if (!projectId) return;
    simApi.runs(projectId).then((r) => {
      const live = r.live[0];
      if (!live) { setError("No live run in this process. Start one on the 3D Process Simulator first."); return; }
      return simApi.record(projectId, live, "recorded from replay page")
        .then(() => { loadTraces(); setError(""); })
        .catch((e) => setError(String(e)));
    }).catch((e) => setError(String(e)));
  };

  const current = points[Math.min(idx, points.length - 1)];
  const alarmIdx = useMemo(() => {
    if (!trace || !points.length) return [];
    const t0 = points[0]?.t ?? 0;
    const span = (points[points.length - 1]?.t ?? 1) - t0 || 1;
    return trace.alarms.slice(0, 6).map((a) => ({
      index: Math.round(((a.t - t0) / span) * (points.length - 1)),
      label: a.code,
      color: a.severity === "critical" ? "rgb(var(--signal-trip))"
        : a.severity === "high" ? "rgb(var(--signal-high))" : "rgb(var(--signal-warn))",
    }));
  }, [trace, points]);

  const series = (key: keyof TracePoint, sp: keyof TracePoint, label: string, spLabel: string) => [
    { label, values: points.map((p) => p[key] as number), color: "rgb(var(--accent-500))" },
    { label: spLabel, values: points.map((p) => p[sp] as number), color: "rgb(var(--ink-400))", dashed: true },
  ];

  const playhead = current
    ? [{ index: idx, label: `${current.t.toFixed(0)} s`, color: "rgb(var(--signal-warn))" }]
    : [];

  return (
    <div className="p-5 space-y-4">
      <SectionTitle
        title="Replay"
        subtitle="Scrub a stored trace. Recorded points come from a run that happened; a re-simulated trace is the deterministic model re-run now — the two are labelled differently."
      />
      {error && <ErrorBox message={error} />}

      <div className="grid lg:grid-cols-[320px_minmax(0,1fr)] gap-4 items-start">
        {/* source list */}
        <div className="space-y-4">
          <Card title="Recorded traces" right={<Badge tone="slate">{traces.length}</Badge>}>
            <div className="space-y-1.5 max-h-64 overflow-auto scroll-thin">
              {traces.map((t) => (
                <button key={t.id} onClick={() => loadTrace(t.id)}
                  className={`w-full text-left panel px-2.5 py-2 hover:border-slate-500 ${trace?.id === t.id ? "border-accent-500" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-200 truncate">{t.scenario}</span>
                    <Badge tone="low">recorded</Badge>
                  </div>
                  <div className="text-2xs text-slate-500 mt-0.5">
                    {t.points} points · {t.duration_s.toFixed(0)} s · every {t.sample_s} s ·{" "}
                    {t.alarm_count} alarm{t.alarm_count === 1 ? "" : "s"}
                  </div>
                  {t.label && <div className="text-2xs text-slate-400 mt-0.5 truncate">{t.label}</div>}
                </button>
              ))}
              {traces.length === 0 && (
                <p className="text-xs text-slate-500">
                  Nothing recorded yet. Pausing or investigating a run stores a trace automatically,
                  or press record below.
                </p>
              )}
            </div>
            <button className="btn btn-primary w-full mt-2 text-xs" onClick={recordLive}>
              Record the live run
            </button>
          </Card>

          <Card title="Re-simulate a scenario">
            <label className="label block mb-1">scenario</label>
            <select className="input w-full text-xs" value={scenario} onChange={(e) => setScenario(e.target.value)}>
              {(scenarios.length ? scenarios : [{ id: "normal", name: "Normal operation" } as TScenario])
                .map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button className="btn w-full mt-2 text-xs" onClick={runScenario}>
              Run 240 s and load the trace
            </button>
            <p className="text-2xs text-slate-500 mt-2 leading-relaxed">
              The model is deterministic: the same scenario produces the same trace every time.
              That is useful for teaching and useless as evidence that a session happened — hence the label.
            </p>
          </Card>
        </div>

        {/* player */}
        <div className="space-y-4">
          {loading && <Spinner label="Loading trace" />}

          {trace && (
            <>
              <Card
                title={trace.label || trace.scenario}
                right={<Badge tone={trace.kind === "recorded" ? "low" : "medium"}>{trace.kind}</Badge>}
              >
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <button className="btn btn-primary text-xs" onClick={() => setPlaying((p) => !p)}
                    disabled={points.length < 2}>
                    {playing ? "Pause" : "Play"}
                  </button>
                  <button className="btn text-xs" onClick={() => { setIdx(0); setPlaying(false); }}>Rewind</button>
                  <div className="flex">
                    {SPEEDS.map((s) => (
                      <button key={s} className={`btn px-2 py-1 text-2xs ${speed === s ? "btn-primary" : ""}`}
                        onClick={() => setSpeed(s)}>{s}×</button>
                    ))}
                  </div>
                  <div className="ml-auto font-mono text-2xs text-slate-400">
                    {trace.run_id} · {points.length} points · every {trace.sample_s} s
                  </div>
                </div>

                <input
                  type="range" min={0} max={Math.max(0, points.length - 1)} value={idx}
                  onChange={(e) => { setIdx(Number(e.target.value)); setPlaying(false); }}
                  className="w-full mt-3 accent-[rgb(var(--accent-500))]"
                  aria-label="Trace position"
                />

                {current && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
                    {[
                      ["flow", "m³/h", current.flow, current.flow_sp],
                      ["level", "%", current.level, current.level_sp],
                      ["temp", "°C", current.temp, current.temp_sp],
                      ["pressure", "bar(g)", current.pressure, current.pressure_sp],
                    ].map(([label, unit, val, sp]) => (
                      <div key={String(label)} className="panel px-3 py-2">
                        <div className="text-[10px] uppercase tracking-wider text-slate-500">{label} · {unit}</div>
                        <div className="text-lg font-bold tabular-nums text-slate-100">
                          {Number(val).toFixed(2)}
                        </div>
                        <div className="text-2xs text-slate-500">SP {Number(sp).toFixed(2)}</div>
                      </div>
                    ))}
                  </div>
                )}

                {current && (
                  <div className="flex flex-wrap gap-3 mt-2 text-2xs text-slate-400 font-mono">
                    <span>t = {current.t.toFixed(1)} s</span>
                    <span>sample {idx + 1}/{points.length}</span>
                    <span>FCV {current.fcv.toFixed(1)} %</span>
                    <span>LCV {current.lcv.toFixed(1)} %</span>
                    <span>TCV {current.tcv.toFixed(1)} %</span>
                    <span>PCV {current.pcv.toFixed(1)} %</span>
                  </div>
                )}
              </Card>

              {points.length > 1 && (
                <Card title="Trace" right={
                  <span className="text-2xs text-slate-500">
                    {trace.alarm_count} alarms mark the timeline
                  </span>
                }>
                  <div className="space-y-5">
                    <LineChart series={series("flow", "flow_sp", "flow", "flow SP")}
                      height={190} yLabel="m³/h" xLabel="sample" markers={playhead} />
                    <LineChart series={series("level", "level_sp", "level", "level SP")}
                      height={190} yLabel="%" xLabel="sample" markers={playhead} />
                    <LineChart series={series("temp", "temp_sp", "temperature", "temp SP")}
                      height={190} yLabel="°C" xLabel="sample" markers={playhead} />
                    <LineChart series={series("pressure", "pressure_sp", "pressure", "press SP")}
                      height={190} yLabel="bar(g)" xLabel="sample" markers={playhead} />
                  </div>

                  {alarmIdx.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-800">
                      <div className="label mb-1">alarms in this trace</div>
                      <div className="space-y-1">
                        {trace.alarms.slice(0, 8).map((a, i) => (
                          <div key={i} className="flex items-center gap-2 text-[11px]">
                            <span className="font-mono text-slate-500 w-16">{a.t.toFixed(0)} s</span>
                            <Badge tone={a.severity === "critical" ? "critical" : a.severity === "high" ? "high" : "medium"}>
                              {a.severity}
                            </Badge>
                            <span className="font-mono text-slate-200">{a.code}</span>
                            <span className="text-slate-400 truncate">{a.message}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </Card>
              )}

              <p className="text-2xs text-slate-500 leading-relaxed">
                {trace.note ?? "Playback reads stored points — nothing is recomputed while the scrubber moves."}
                {" "}Sampling interval is every {trace.sample_s} s, which is the engine's historian cadence, not a display choice.
              </p>
            </>
          )}

          {!trace && !loading && (
            <Card title="No trace loaded">
              <p className="text-xs text-slate-400">
                Pick a recorded trace on the left, or re-simulate a scenario to see how the model responds.
                Every replay run carries the run ID it came from.
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
