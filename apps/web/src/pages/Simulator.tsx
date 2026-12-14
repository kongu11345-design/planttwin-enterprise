import { useMemo, useState } from "react";
import { api } from "../api/client";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle, Spinner } from "../components/ui";
import type { SimResult } from "../types";

const SCENARIOS: Array<[string, string]> = [
  ["normal", "Normal operation"],
  ["valve_stuck", "Control valve stuck"],
  ["transmitter_drift", "Transmitter drift"],
  ["pump_trip", "Pump trip"],
  ["filter_clogging", "Filter clogging"],
];

const CHANNELS: Array<[string, string, string]> = [
  ["flow_raw_m3h", "Raw flow (m³/h)", "#22d3ee"],
  ["pressure_raw_bar", "Raw pressure (bar)", "#60a5fa"],
  ["filter_dp_bar", "Filter dP (bar)", "#f59e0b"],
  ["tk101_level_pct", "TK-101 level (%)", "#34d399"],
  ["tk102_level_pct", "TK-102 level (%)", "#a78bfa"],
];

export default function Simulator() {
  const { projectId, refresh } = useApp();
  const [scenario, setScenario] = useState("normal");
  const [result, setResult] = useState<SimResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [channel, setChannel] = useState("flow_raw_m3h");

  async function run(s: string) {
    if (!projectId) return;
    setScenario(s); setBusy(true); setError("");
    try {
      const r = await api.simulate(projectId, s, 80);
      setResult(r); refresh();
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(false); }
  }

  const series = result?.series ?? [];
  const values = series.map((p) => Number(p[channel] ?? 0));
  const max = Math.max(...values, 1), min = Math.min(...values, 0);
  const W = 640, H = 180;
  const points = values.map((v, i) => `${(i / Math.max(values.length - 1, 1)) * W},${H - ((v - min) / (max - min || 1)) * (H - 20) - 10}`).join(" ");

  const final = result?.final ?? {};
  const affected = result?.affected_equipment ?? [];

  return (
    <div className="p-6 space-y-4">
      <SectionTitle title="Process simulator and alarm explorer"
        subtitle="Deterministic lumped-parameter model. Every value is SIMULATED; no commands are issued to any plant." />
      <div className="flex flex-wrap gap-2">
        {SCENARIOS.map(([id, label]) => (
          <button key={id} onClick={() => run(id)} disabled={busy}
            className={`btn text-xs ${scenario === id ? "border-cyanx-500 text-cyanx-300 bg-cyanx-500/10" : ""}`}>
            {label}
          </button>
        ))}
        <span className="ml-auto text-[11px] text-amber-300 border border-amber-500/40 rounded px-2 py-0.5">SIMULATED</span>
      </div>
      {error && <ErrorBox message={error} />}
      {busy && <Spinner label="Running scenario" />}

      {result && (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <Card title="Trend" className="xl:col-span-2"
              right={<select value={channel} onChange={(e) => setChannel(e.target.value)} className="bg-navy-800 border border-slate-700 rounded px-2 py-1 text-xs">
                {CHANNELS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>}>
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-48">
                <polyline points={points} fill="none" stroke="#22d3ee" strokeWidth={2} />
                <line x1={0} y1={H - 10} x2={W} y2={H - 10} stroke="#1e3a5f" />
                <text x={4} y={12} fontSize={10} fill="#64748b">max {max.toFixed(2)}</text>
                <text x={4} y={H - 14} fontSize={10} fill="#64748b">min {min.toFixed(2)}</text>
              </svg>
              <div className="text-[10px] text-slate-500 mt-1">{result.note}</div>
            </Card>

            <Card title="Final state">
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                {Object.entries(final).filter(([k]) => k !== "alarms").map(([k, v]) => (
                  <div key={k} className="flex justify-between border-b border-slate-800/60 py-0.5">
                    <span className="text-slate-500 truncate">{k}</span>
                    <span className="text-slate-200 font-mono">{typeof v === "boolean" ? (v ? "run" : "stop") : String(v)}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Card title={`Alarms (${result.alarms.length})`}>
              {!result.alarms.length && <div className="text-xs text-slate-500">No active alarms.</div>}
              <div className="space-y-1.5">
                {result.alarms.map((a) => (
                  <div key={a.code} className="flex items-start justify-between gap-2 text-xs border-b border-slate-800/60 pb-1">
                    <div>
                      <div className="font-mono text-slate-200">{a.code}</div>
                      <div className="text-slate-400">{a.message}</div>
                      <div className="text-[10px] text-slate-500">equipment: {a.equipment.join(", ")}</div>
                    </div>
                    <Badge tone={a.severity}>{a.severity}</Badge>
                  </div>
                ))}
              </div>
            </Card>
            <Card title="Affected 3D equipment">
              <div className="flex flex-wrap gap-1.5">
                {affected.map((t) => <span key={t} className="px-2 py-1 rounded border border-cyanx-500/40 text-cyanx-300 text-xs font-mono">{t}</span>)}
              </div>
              <p className="text-[11px] text-slate-500 mt-3">
                In the 3D plant, affected equipment is highlighted on selection and the corresponding instrument values change.
                The simulator is not connected to a physical plant or PLC.
              </p>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
