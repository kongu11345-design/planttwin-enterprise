/** Alarm investigation centre: first-out, grouping and the event timeline.
 *
 * Runs a scenario headless on the server, so the alarm list is produced by the
 * same model the simulator runs — it is not a hand-written table of examples.
 */
import { useEffect, useMemo, useState } from "react";
import { sim as simApi, twin as twinApi, type TAlarm, type TAlarmRun, type TScenario } from "../api/client";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle } from "../components/ui";

const SEV_TONE: Record<string, string> = {
  critical: "critical", high: "high", medium: "medium", warning: "medium", low: "low", info: "low",
};

export default function Alarms() {
  const { projectId } = useApp();
  const [scenarios, setScenarios] = useState<TScenario[]>([]);
  const [scenario, setScenario] = useState("fcv_stuck");
  const [seconds, setSeconds] = useState(180);
  const [data, setData] = useState<TAlarmRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | "unacked" | "critical">("all");
  const [grouped, setGrouped] = useState(true);

  useEffect(() => {
    if (!projectId) return;
    simApi.scenarios(projectId).then((r) => setScenarios(r.scenarios)).catch((e) => setError(String(e)));
  }, [projectId]);

  async function load(sc = scenario, secs = seconds) {
    if (!projectId) return;
    setBusy(true); setError("");
    try { setData(await twinApi.alarms(projectId, sc, secs)); }
    catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (projectId) load("fcv_stuck", 180);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const alarms = data?.alarms ?? [];
  const shown = useMemo(() => alarms.filter((a) =>
    filter === "all" ? true : filter === "critical" ? a.severity === "critical" : !a.acked), [alarms, filter]);

  const groups = useMemo(() => {
    const g: Record<string, TAlarm[]> = {};
    for (const a of shown) {
      const key = a.tag || a.code.split("-").slice(0, 2).join("-");
      (g[key] ??= []).push(a);
    }
    return g;
  }, [shown]);

  const meta = scenarios.find((s) => s.id === scenario);

  return (
    <div className="p-5 space-y-4">
      <SectionTitle title="Alarm investigation centre"
        subtitle="First-out ordering, grouping by source, and the event timeline for one simulated run." />
      {error && <ErrorBox message={error} />}

      <div className="panel px-4 py-3 flex flex-wrap items-end gap-3">
        <label className="text-2xs text-slate-400">
          scenario
          <select className="input block mt-0.5 text-xs min-w-[260px]" value={scenario}
            onChange={(e) => { setScenario(e.target.value); }}>
            {scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="text-2xs text-slate-400">
          simulated seconds
          <input type="number" className="input block mt-0.5 text-xs w-28" min={10} max={1200} step={30}
            value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} />
        </label>
        <button className="btn-primary" onClick={() => load()} disabled={busy || !projectId}>
          {busy ? "Running…" : "Run scenario headless"}
        </button>
        <div className="ml-auto flex items-center gap-1">
          {(["all", "unacked", "critical"] as const).map((f) => (
            <button key={f} className={`btn-ghost text-2xs ${filter === f ? "text-accent-400 border-accent-500/40" : ""}`}
              onClick={() => setFilter(f)}>{f}</button>
          ))}
          <button className="btn-ghost text-2xs" onClick={() => setGrouped((g) => !g)}>
            {grouped ? "grouped" : "flat"}
          </button>
        </div>
      </div>

      {meta && (
        <div className="panel-flat px-4 py-2.5 text-xs text-slate-300">
          <span className="text-slate-100 font-medium">{meta.summary}</span>
          {meta.inject_at_s != null && (
            <span className="text-2xs text-slate-500 ml-2">fault applied at t={meta.inject_at_s}s simulated</span>
          )}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4">
          <div className="space-y-3">
            <Card title="First out" right={<span className="chip font-mono">{data.run_id}</span>}>
              {!data.first_out && <div className="text-xs text-slate-500">No alarms annunciated in this window.</div>}
              {data.first_out && (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-lg font-bold text-signal-trip">{data.first_out.code}</span>
                  <Badge tone={SEV_TONE[data.first_out.severity] ?? "low"}>{data.first_out.severity}</Badge>
                  <span className="font-mono text-xs text-slate-400">{data.first_out.tag}</span>
                  <span className="text-xs text-slate-200">{data.first_out.message}</span>
                  <span className="ml-auto font-mono text-2xs text-slate-500">t={data.first_out.t.toFixed(0)}s</span>
                </div>
              )}
              <div className="mt-2 text-2xs text-slate-500">{data.ordering_note}</div>
            </Card>

            <Card title={`Alarms (${shown.length})`}
              right={
                <div className="flex gap-1.5 text-2xs">
                  {Object.entries(data.by_severity).map(([sev, n]) => (
                    <span key={sev} className="chip">{sev} {n}</span>
                  ))}
                </div>
              }>
              {shown.length === 0 && <div className="text-xs text-slate-500">Nothing matches this filter.</div>}
              {grouped ? (
                <div className="space-y-3">
                  {Object.entries(groups).map(([src, list]) => (
                    <div key={src}>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-mono text-xs text-slate-100">{src}</span>
                        <span className="text-2xs text-slate-500">{list.length} alarm{list.length > 1 ? "s" : ""}</span>
                        {list.length > 1 && <span className="chip">grouped</span>}
                      </div>
                      <table className="eng-table">
                        <thead>
                          <tr><th>t (s)</th><th>code</th><th>severity</th><th>message</th><th className="text-right">value</th><th className="text-right">limit</th><th>ack</th></tr>
                        </thead>
                        <tbody>
                          {list.map((a) => (
                            <tr key={`${a.code}-${a.t}`}>
                              <td className="font-mono">{a.t.toFixed(0)}</td>
                              <td className="font-mono text-signal-trip">{a.code}</td>
                              <td><Badge tone={SEV_TONE[a.severity] ?? "low"}>{a.severity}</Badge></td>
                              <td>{a.message}</td>
                              <td className="text-right font-mono">{a.value.toFixed(2)}</td>
                              <td className="text-right font-mono">{a.limit.toFixed(2)}</td>
                              <td>{a.acked ? "yes" : "no"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              ) : (
                <table className="eng-table">
                  <thead>
                    <tr><th>t (s)</th><th>code</th><th>tag</th><th>severity</th><th>message</th><th className="text-right">value</th><th className="text-right">limit</th></tr>
                  </thead>
                  <tbody>
                    {shown.map((a) => (
                      <tr key={`${a.code}-${a.t}`}>
                        <td className="font-mono">{a.t.toFixed(0)}</td>
                        <td className="font-mono text-signal-trip">{a.code}</td>
                        <td className="font-mono">{a.tag}</td>
                        <td><Badge tone={SEV_TONE[a.severity] ?? "low"}>{a.severity}</Badge></td>
                        <td>{a.message}</td>
                        <td className="text-right font-mono">{a.value.toFixed(2)}</td>
                        <td className="text-right font-mono">{a.limit.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>

          <div className="space-y-3">
            <Card title="Event timeline">
              <div className="space-y-1.5 max-h-[460px] overflow-auto scroll-thin">
                {data.events.map((e, i) => (
                  <div key={i} className="flex gap-2 text-2xs">
                    <span className="font-mono text-slate-500 w-12 shrink-0">{e.t.toFixed(0)}s</span>
                    <span className={`uppercase tracking-wider w-16 shrink-0 ${
                      e.kind === "alarm" ? "text-signal-trip" : e.kind === "fault" ? "text-signal-warn" : "text-slate-500"}`}>
                      {e.kind}
                    </span>
                    <span className="text-slate-300">{e.message}</span>
                  </div>
                ))}
                {data.events.length === 0 && <div className="text-xs text-slate-500">No events.</div>}
              </div>
            </Card>

            <Card title="How to read first-out">
              <div className="text-xs text-slate-400 space-y-2">
                <p>The first-out is the alarm that annunciated first in simulated time, before acknowledgement.
                  It is the sequence the operator needs — not the loudest or the most recent alarm.</p>
                <p>An alarm that follows within a few seconds is usually a consequence. The grouping on the
                  left is by source tag, which keeps a cascade of limit alarms on one instrument together
                  instead of interleaving them with the process alarms they caused.</p>
                <p className="text-slate-500">Grouping here is computed from the alarm list the model
                  produced. It is not a commercial alarm-management package and does not claim to be one.</p>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
