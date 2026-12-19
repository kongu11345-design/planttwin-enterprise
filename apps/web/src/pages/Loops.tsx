/** PID lab: step a loop, read its metrics, compare two tunings.
 *
 * The trace and the metrics come from one call — the same integrated response
 * produces both, so the numbers cannot drift from the picture.
 */
import { useEffect, useMemo, useState } from "react";
import { twin as twinApi, type TLoopDef, type TLoopMetrics, type TLoopRequest, type TLoopResult, type TTuning } from "../api/client";
import { useApp } from "../store/AppContext";
import { useLive } from "../store/LiveContext";
import { Badge, Card, ErrorBox, SectionTitle } from "../components/ui";
import { LineChart, Legend } from "../components/charts";

const PRESETS: Record<string, { label: string; note: string; tuning: TTuning }> = {
  sluggish: { label: "Sluggish", note: "low gain, low reset — stable but slow to correct", tuning: { kp: 0.6, ki: 0.05, kd: 0 } },
  default: { label: "Commissioned", note: "the tuning the acceptance suite uses", tuning: { kp: 1.6, ki: 0.18, kd: 0 } },
  aggressive: { label: "Aggressive", note: "high gain — fast, and it will overshoot", tuning: { kp: 3.4, ki: 0.45, kd: 0 } },
  pid: { label: "With derivative", note: "derivative on measurement damps the approach", tuning: { kp: 1.8, ki: 0.2, kd: 0.6 } },
};

function MetricRow({ label, value, unit, good }: { label: string; value: string; unit?: string; good?: boolean }) {
  return (
    <div className="flex items-center justify-between border-b border-slate-800/70 py-1 last:border-0">
      <span className="text-2xs text-slate-400">{label}</span>
      <span className={`font-mono text-xs tabular-nums ${good === undefined ? "text-slate-200"
        : good ? "text-signal-ok" : "text-signal-warn"}`}>
        {value}{unit ? <span className="text-2xs text-slate-500"> {unit}</span> : null}
      </span>
    </div>
  );
}

function metricsTable(m: TLoopMetrics, unit: string) {
  return (
    <>
      <MetricRow label="rise time" value={m.rise_time_s == null ? "did not cross 90 %" : m.rise_time_s.toFixed(1)} unit="s" />
      <MetricRow label="overshoot" value={m.overshoot_pct.toFixed(1)} unit="%" good={m.overshoot_pct < 10} />
      <MetricRow label="settling time" value={m.settling_time_s == null ? "not settled in the window" : m.settling_time_s.toFixed(1)} unit="s"
        good={m.settling_time_s != null && m.settling_time_s < 120} />
      <MetricRow label="steady-state error" value={m.steady_state_error.toFixed(3)} unit={unit}
        good={Math.abs(m.steady_state_error) < 0.5} />
      <MetricRow label="settled" value={m.settled ? "yes" : "no"} good={m.settled} />
    </>
  );
}

export default function Loops() {
  const { projectId } = useApp();
  const { live, receivedAt, stale } = useLive();
  const [loops, setLoops] = useState<TLoopDef[]>([]);
  const [loop, setLoop] = useState("FIC-101");
  const [tuning, setTuning] = useState<TTuning>({ kp: 1.6, ki: 0.18, kd: 0 });
  const [seconds, setSeconds] = useState(180);
  const [stepTo, setStepTo] = useState<string>("");
  const [result, setResult] = useState<TLoopResult | null>(null);
  const [compare, setCompare] = useState<{ a: TLoopResult; b: TLoopResult; verdict: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<string[]>([]);

  useEffect(() => {
    if (!projectId) return;
    twinApi.loops(projectId).then((r) => setLoops(r.loops)).catch((e) => setError(String(e)));
    twinApi.tunings(projectId).then((r) => setSaved(r.map((x) => String(x.label)))).catch(() => setSaved([]));
  }, [projectId]);

  const def = loops.find((l) => l.tag === loop);

  const body = useMemo<TLoopRequest>(() => ({
    loop, tuning, seconds,
    step_to: stepTo === "" ? undefined : Number(stepTo),
    sample_every: Math.max(1, Math.round(seconds / 220)),
  }), [loop, tuning, seconds, stepTo]);

  async function run() {
    if (!projectId) return;
    setBusy(true); setError("");
    try { setResult(await twinApi.loopSimulate(projectId, body)); }
    catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(false); }
  }

  async function runCompare() {
    if (!projectId) return;
    setBusy(true); setError("");
    try {
      setCompare(await twinApi.loopCompare(projectId, {
        loop, seconds,
        step_to: stepTo === "" ? undefined : Number(stepTo),
        a: { kp: 0.9, ki: 0.08, kd: 0 },
        b: { kp: 3.2, ki: 0.5, kd: 0 },
      }));
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!projectId || !result) return;
    try {
      await twinApi.saveTuning(projectId, {
        loop_tag: loop, label: `${loop} kp=${tuning.kp} ki=${tuning.ki}`,
        tuning, setpoint: result.setpoint, metrics: result.metrics,
      });
      setSaved((s) => [`${loop} kp=${tuning.kp} ki=${tuning.ki}`, ...s]);
    } catch (e) { setError(String((e as Error).message)); }
  }

  const traceSeries = result ? [
    { label: `${result.loop} PV`, values: result.trace.pv, color: "rgb(var(--accent-500))" },
  ] : [];

  return (
    <div className="p-5 space-y-4">
      <SectionTitle title="Control loops and PID lab"
        subtitle="Four loops on one process model. Every step response below is integrated, not illustrated." />
      {error && <ErrorBox message={error} />}

      <div className="panel px-4 py-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-2xs">
        <span className="inline-flex items-center gap-1.5">
          <span className={live && !stale ? "live-dot" : "w-2 h-2 rounded-full bg-slate-600"} />
          <span className="font-semibold text-slate-200">{live && !stale ? "LIVE LOOP STATE · 1 Hz" : "LIVE STATE STALE"}</span>
        </span>
        {live ? (
          <>
            <span className="text-slate-400">scan <span className="font-mono text-slate-100">#{live.scan}</span></span>
            <span className="text-slate-400">source <span className="font-mono text-slate-100">{live.source}</span></span>
            <span className="text-slate-400">scenario <span className="font-mono text-slate-100">{live.scenario_name}</span></span>
            <span className="text-slate-400">plant t=<span className="font-mono text-slate-100">{live.sim_time_s.toFixed(0)}s</span></span>
            <span className="text-slate-400">loops <span className="font-mono text-slate-100">{Object.keys(live.loops).length}/4</span></span>
            <span className="ml-auto font-mono text-slate-500">{receivedAt ? `${Math.max(0, Math.round((Date.now() - receivedAt) / 1000))}s ago` : "—"}</span>
          </>
        ) : <span className="text-slate-500">waiting for first scan…</span>}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[320px_minmax(0,1fr)] gap-4">
        <div className="space-y-3">
          <Card title="Loop">
            <div className="space-y-1.5">
              {loops.map((l) => {
                const cur = live?.loops?.[l.tag];
                return (
                <button key={l.tag} onClick={() => { setLoop(l.tag); setTuning({ kp: l.tag === "LIC-101" ? 3.0 : l.tag === "FIC-101" ? 1.6 : 1.2, ki: l.tag === "LIC-101" ? 0.12 : 0.18, kd: 0 }); }}
                  className={`w-full text-left px-2.5 py-2 rounded border transition-colors ${loop === l.tag
                    ? "border-accent-500/60 bg-accent-500/10" : "border-slate-700/60 hover:border-slate-600"}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100">{l.tag}</span>
                    <span className="text-2xs font-mono text-slate-400">SP {cur ? cur.sp.toFixed(2) : l.sp} {l.unit}</span>
                  </div>
                  <div className="text-2xs text-slate-500">{l.variable} → {l.final}</div>
                  <div className="mt-1 flex items-center gap-2 text-2xs font-mono">
                    <span className="text-slate-400">PV <span className="text-slate-100">{cur ? cur.pv.toFixed(2) : "—"}</span></span>
                    <span className="text-slate-400">CO <span className={cur?.saturated ? "text-signal-trip" : "text-slate-100"}>{cur ? `${cur.out.toFixed(1)}%` : "—"}</span></span>
                    <span className={`ml-auto ${cur?.auto ? "text-accent-400" : "text-signal-warn"}`}>{cur ? (cur.auto ? "AUTO" : "MAN") : "—"}</span>
                  </div>
                </button>
                );
              })}
            </div>
          </Card>

          <Card title="Tuning">
            <div className="space-y-3">
              {[["kp", "Proportional gain", 0, 5, 0.05], ["ki", "Integral gain", 0, 1.5, 0.01], ["kd", "Derivative gain", 0, 3, 0.05]].map(
                ([k, label, min, max, st]) => (
                  <div key={k as string}>
                    <div className="flex items-center justify-between text-2xs">
                      <span className="text-slate-400">{label}</span>
                      <span className="font-mono text-slate-100">{(tuning as unknown as Record<string, number>)[k as string].toFixed(2)}</span>
                    </div>
                    <input type="range" className="w-full accent-[#59a96a]" min={min as number} max={max as number} step={st as number}
                      value={(tuning as unknown as Record<string, number>)[k as string]}
                      onChange={(e) => setTuning((t) => ({ ...t, [k as string]: Number(e.target.value) }))} />
                  </div>
                ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1">
              {Object.entries(PRESETS).map(([id, p]) => (
                <button key={id} className="btn-ghost text-2xs" title={p.note}
                  onClick={() => setTuning(p.tuning)}>{p.label}</button>
              ))}
            </div>
            <div className="mt-3 text-2xs text-slate-500">
              Derivative acts on the measurement, not the error, so a setpoint step does not kick the output.
            </div>
          </Card>

          <Card title="Step test">
            <div className="grid grid-cols-2 gap-2">
              <label className="text-2xs text-slate-400">
                step to ({def?.unit})
                <input className="input w-full mt-0.5 text-xs" type="number" step="0.1"
                  placeholder={def ? (def.sp * 1.08).toFixed(1) : ""}
                  value={stepTo} onChange={(e) => setStepTo(e.target.value)} />
              </label>
              <label className="text-2xs text-slate-400">
                horizon (s)
                <input className="input w-full mt-0.5 text-xs" type="number" min={20} max={2400} step={20}
                  value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} />
              </label>
            </div>
            <div className="mt-2 flex gap-2">
              <button className="btn-primary flex-1" onClick={run} disabled={busy}>Run step</button>
              <button className="btn" onClick={runCompare} disabled={busy}>A/B</button>
            </div>
            <div className="mt-2 flex gap-2">
              <button className="btn flex-1 text-xs" onClick={save} disabled={!result}>Save tuning</button>
            </div>
            {saved.length > 0 && (
              <div className="mt-2 text-2xs text-slate-500">
                saved: {saved.slice(0, 3).join(" · ")}{saved.length > 3 ? ` +${saved.length - 3}` : ""}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-3">
          <Card title={result ? `${result.loop} step response` : "Step response"}
            right={result ? <Badge tone="low">{result.tuning.kp} / {result.tuning.ki} / {result.tuning.kd}</Badge> : undefined}>
            {!result && <div className="text-xs text-slate-500">Run a step to see the response.</div>}
            {result && (
              <>
                <LineChart series={traceSeries} height={250}
                  yLabel={`${result.variable} (${result.unit})`}
                  xLabel="simulated seconds"
                  setpointLine={{ value: result.setpoint, label: `SP ${result.setpoint}` }}
                  bands={[{ from: result.setpoint * 0.98, to: result.setpoint * 1.02, color: "#59a96a" }]} />
                <Legend items={[
                  { label: `${result.loop} PV`, color: "rgb(var(--accent-500))" },
                  { label: "setpoint", color: "rgb(var(--signal-warn))", dashed: true },
                  { label: "±2 % band", color: "rgb(var(--accent-500))" },
                ]} />
                <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="panel-flat px-3 py-2">
                    <div className="label mb-1">Metrics</div>
                    {metricsTable(result.metrics, result.unit)}
                  </div>
                  <div className="panel-flat px-3 py-2">
                    <div className="label mb-1">Context</div>
                    <MetricRow label="start" value={result.start_value.toFixed(2)} unit={result.unit} />
                    <MetricRow label="final element" value={result.final_element} />
                    <MetricRow label="saturated scans" value={String(result.saturated_scans)} />
                    <div className="text-2xs text-slate-500 mt-1.5">
                      The controller is positional with back-calculation anti-windup; a saturated output
                      stops integrating, which is why the loop recovers without a bump.
                    </div>
                  </div>
                </div>
              </>
            )}
          </Card>

          {compare && (
            <Card title="A/B comparison" right={<span className="text-2xs text-slate-500">same model, same step</span>}>
              <LineChart height={200}
                yLabel={`${compare.a.variable} (${compare.a.unit})`}
                setpointLine={{ value: compare.a.setpoint, label: "SP" }}
                series={[
                  { label: "A (low gain)", values: compare.a.trace.pv, color: "rgb(var(--signal-warn))" },
                  { label: "B (high gain)", values: compare.b.trace.pv, color: "rgb(var(--signal-ok))" },
                ]} />
              <Legend items={[
                { label: "A low gain", color: "rgb(var(--signal-warn))" },
                { label: "B high gain", color: "rgb(var(--signal-ok))" },
              ]} />
              <div className="mt-2 grid grid-cols-2 gap-3">
                <div className="panel-flat px-3 py-2"><div className="label mb-1">A</div>{metricsTable(compare.a.metrics, compare.a.unit)}</div>
                <div className="panel-flat px-3 py-2"><div className="label mb-1">B</div>{metricsTable(compare.b.metrics, compare.b.unit)}</div>
              </div>
              <ul className="mt-2 space-y-0.5 text-2xs text-slate-300">
                {compare.verdict.map((v) => <li key={v}>· {v}</li>)}
              </ul>
              <div className="mt-1 text-2xs text-slate-500">
                Neither candidate is "correct" — the comparison reports which is tighter on each metric,
                and a tight loop on a 400 m³ tank is not automatically the better one.
              </div>
            </Card>
          )}
        </div>
      </div>

      <Card title="How the four loops are wired">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-300">
          <div className="panel-flat px-3 py-2">
            <div className="text-slate-100 font-semibold mb-1">FIC-101 → FCV-101</div>
            Flow is measured by FT-101 upstream of the control valve. Direct acting: a positive error opens
            the valve. This is the loop that sets plant throughput, so it is also the one that saturates
            first when the filter loads up.
          </div>
          <div className="panel-flat px-3 py-2">
            <div className="text-slate-100 font-semibold mb-1">LIC-101 → LCV-101</div>
            Tank level is a pure integrator: inflow minus outflow. The controller therefore needs very
            little integral action and a lot of patience — a 55 m³ step change in inventory takes minutes
            at 55 m³/h regardless of tuning.
          </div>
          <div className="panel-flat px-3 py-2">
            <div className="text-slate-100 font-semibold mb-1">TIC-101 → TCV-101 → HX-101</div>
            TCV-101 modulates hot water to the exchanger. The thermal mass of the shell and the tube bundle
            gives the loop a first-order lag, so derivative helps here far more than it helps flow.
          </div>
          <div className="panel-flat px-3 py-2">
            <div className="text-slate-100 font-semibold mb-1">PIC-101 → PCV-101</div>
            Reverse acting: the recirculation valve opens to protect the discharge header when pressure
            climbs. Because it splits pump flow, a badly set pressure setpoint will quietly cap plant flow.
          </div>
        </div>
      </Card>
    </div>
  );
}
