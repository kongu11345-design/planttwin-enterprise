/** Virtual PLC: racks, the IO channel table in raw counts and engineering units,
 *  the logic program, the scan engine state and the two sequences.
 *
 * The controller is a software model. Rack slots, channel addresses and raw
 * counts follow the S7 convention (0..27648 for 4–20 mA) because that is the
 * arithmetic a real integrator has to get right.
 */
import { useEffect, useState } from "react";
import { twin as twinApi, type TLiveInstrument, type TPlc, type TSequences } from "../api/client";
import { useApp } from "../store/AppContext";
import { useLive } from "../store/LiveContext";
import { Badge, Card, ErrorBox, SectionTitle } from "../components/ui";

const KIND_TONE: Record<string, string> = { AI: "low", AO: "medium", DI: "low", DO: "high" };

export default function Plc() {
  const { projectId } = useApp();
  const { live, byTag, receivedAt, stale } = useLive();
  const [data, setData] = useState<TPlc | null>(null);
  const [seq, setSeq] = useState<TSequences | null>(null);
  const [scenario, setScenario] = useState("normal");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"channels" | "program" | "sequences">("channels");
  const [kind, setKind] = useState<string>("all");

  useEffect(() => {
    if (!projectId) return;
    setBusy(true); setError("");
    Promise.all([twinApi.plc(projectId, scenario), twinApi.sequences(projectId, scenario)])
      .then(([p, s]) => { setData(p); setSeq(s); })
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  }, [projectId, scenario]);

  // The rack image from /twin/plc is a static warm-up snapshot; splice the 1 Hz
  // live scan over each tagged channel so the IO table shows the present value.
  type LiveChannel = TPlc["channels"][number] & { live?: TLiveInstrument };
  const channels: LiveChannel[] = (data?.channels ?? [])
    .filter((c) => kind === "all" || c.kind === kind)
    .map((c) => {
      const l = c.tag ? byTag[c.tag] : undefined;
      if (!l) return c;
      return { ...c, engineering: l.value, ma: l.ma ?? c.ma, raw: l.raw ?? c.raw, percent: l.pct, live: l };
    });
  const liveAge = receivedAt ? Math.max(0, Math.round((Date.now() - receivedAt) / 1000)) : null;

  return (
    <div className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionTitle title="Virtual PLC"
          subtitle="Software model of a controller program: racks, channel scaling, ladder-logic subset, timers, sequences." />
        <div className="flex items-center gap-2">
          <select className="input text-xs" value={scenario} onChange={(e) => setScenario(e.target.value)}>
            <option value="normal">normal</option>
            <option value="pump_trip">pump trip</option>
            <option value="high_level">high level</option>
            <option value="low_level">low level</option>
            <option value="cooling_loss">cooling loss</option>
          </select>
          <Badge tone="medium">SIMULATED CONTROLLER</Badge>
        </div>
      </div>
      {error && <ErrorBox message={error} />}
      {busy && !data && <div className="text-xs text-slate-500">Loading rack image…</div>}

      <div className="panel px-4 py-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-2xs">
        <span className="inline-flex items-center gap-1.5">
          <span className={live && !stale ? "live-dot" : "w-2 h-2 rounded-full bg-slate-600"} />
          <span className="font-semibold text-slate-200">{live && !stale ? "LIVE IO SCAN" : "IO SCAN STALE"}</span>
        </span>
        {live ? (
          <>
            <span className="text-slate-400">scan <span className="font-mono text-slate-100">#{live.scan}</span></span>
            <span className="text-slate-400">interval <span className="font-mono text-slate-100">{live.scan_interval_ms} ms</span></span>
            <span className="text-slate-400">source <span className="font-mono text-slate-100">{live.source}</span></span>
            <span className="text-slate-400">plant t=<span className="font-mono text-slate-100">{live.sim_time_s.toFixed(0)}s</span></span>
            <span className="text-slate-400">channels live <span className="font-mono text-slate-100">{data?.channels.filter((c) => c.tag && byTag[c.tag]).length ?? 0}/{data?.channels.length ?? 0}</span></span>
            <span className="ml-auto font-mono text-slate-500">{liveAge ?? "—"}s ago</span>
          </>
        ) : (
          <span className="text-slate-500">waiting for first scan…</span>
        )}
      </div>

      {data && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.racks.map((r) => (
              <Card key={r.id} title={`${r.id} — ${r.name}`} right={<span className="text-2xs text-slate-500">{r.location}</span>}>
                <table className="eng-table">
                  <thead><tr><th>slot</th><th>module</th><th>type</th><th className="text-right">channels</th></tr></thead>
                  <tbody>
                    {r.modules.map((m) => (
                      <tr key={m.slot}>
                        <td className="font-mono">{m.slot}</td>
                        <td className="font-medium">{m.part}</td>
                        <td className="text-slate-400">{m.kind}</td>
                        <td className="text-right font-mono">{m.channels}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["channels", "program", "sequences"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)}
                className={`btn text-xs capitalize ${tab === t ? "border-accent-500 text-accent-400 bg-accent-500/10" : ""}`}>
                {t}
              </button>
            ))}
            {tab === "channels" && (
              <div className="ml-auto flex gap-1">
                {["all", "AI", "AO", "DI", "DO"].map((k) => (
                  <button key={k} className={`btn-ghost text-2xs ${kind === k ? "text-accent-400 border-accent-500/40" : ""}`}
                    onClick={() => setKind(k)}>{k}</button>
                ))}
              </div>
            )}
          </div>

          {tab === "channels" && (
            <Card title={`IO channel table — ${channels.length} channels`}
              right={<span className="text-2xs text-slate-500">raw 0..27648 counts for 4–20 mA</span>}>
              <table className="eng-table">
                <thead>
                  <tr>
                    <th>address</th><th>kind</th><th>tag</th><th>description</th>
                    <th className="text-right">engineering</th><th className="text-right">mA</th>
                    <th className="text-right">raw</th><th className="text-right">% of range</th>
                  </tr>
                </thead>
                <tbody>
                  {channels.map((c) => (
                    <tr key={c.address} className={c.live?.alarm ? "bg-signal-trip/5" : ""}>
                      <td className="font-mono text-2xs">{c.address}</td>
                      <td><Badge tone={KIND_TONE[c.kind] ?? "low"}>{c.kind}</Badge></td>
                      <td className={`font-mono text-2xs ${c.live?.alarm ? "text-signal-trip" : ""}`}>{c.tag || "—"}</td>
                      <td className="text-2xs text-slate-300">{c.description}</td>
                      <td className="text-right font-mono">{c.engineering.toFixed(2)} <span className="text-slate-500">{c.live?.unit ?? c.unit}</span></td>
                      <td className="text-right font-mono">{c.live ? (c.live.ma != null ? c.ma.toFixed(2) : "—") : c.ma.toFixed(2)}</td>
                      <td className="text-right font-mono">{c.live ? (c.live.raw != null ? Math.round(c.raw) : "—") : Math.round(c.raw)}</td>
                      <td className="text-right font-mono">{c.percent.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 text-2xs text-slate-500">
                Scaling: raw = 27648 × (mA − 4) / 16. A loop current below 3.8 mA is reported as an
                under-range fault rather than scaled, because a broken wire is not 0 %.
                {channels.some((c) => c.live) && (
                  <> Every tagged row above is overwritten once per second from <span className="font-mono">/twin/live</span>
                    {" "}— local gauges report quality <span className="font-mono">local</span> with no loop current.</>
                )}
              </div>
            </Card>
          )}

          {tab === "program" && (
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-4">
              <Card title="Logic program — ladder subset">
                <table className="eng-table">
                  <thead><tr><th>block</th><th>type</th><th>input expression</th><th>output</th><th className="text-right">value</th></tr></thead>
                  <tbody>
                    {data.program.map((b) => (
                      <tr key={b.id}>
                        <td className="font-mono">{b.id}</td>
                        <td><span className="chip">{b.type}</span></td>
                        <td className="font-mono text-2xs text-slate-300">{b.expr || "—"}</td>
                        <td className="font-mono text-2xs">{b.output}</td>
                        <td className="text-right font-mono">{(data.logic_state[b.output] ?? 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-2 text-2xs text-slate-500">
                  {Object.keys(data.errors).length === 0
                    ? "No blocks reported an expression error in this scan."
                    : `Blocks with errors: ${Object.entries(data.errors).map(([k, v]) => `${k} (${v})`).join(", ")}`}
                </div>
              </Card>
              <Card title="Scan engine">
                <div className="space-y-1.5 text-2xs">
                  <div className="flex justify-between"><span className="text-slate-400">live scans</span><span className="font-mono text-slate-100">{live?.scan ?? "—"}</span></div>
                  <div className="flex justify-between"><span className="text-slate-400">image build scans</span><span className="font-mono text-slate-100">{data.scan.scan_count}</span></div>
                  <div className="flex justify-between"><span className="text-slate-400">scan time</span><span className="font-mono text-slate-100">1000 ms (simulated)</span></div>
                  <div className="mt-2">
                    <div className="label mb-1">Timers</div>
                    {Object.keys(data.scan.timers).length === 0 && <div className="text-slate-500">none active</div>}
                    {Object.entries(data.scan.timers).map(([k, t]) => (
                      <div key={k} className="flex justify-between">
                        <span className="font-mono text-slate-300">{k}</span>
                        <span className="font-mono text-slate-100">{t.elapsed.toFixed(1)} s · {t.q ? "Q=1" : "Q=0"}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2">
                    <div className="label mb-1">Counters</div>
                    {Object.keys(data.scan.counters).length === 0 && <div className="text-slate-500">none</div>}
                    {Object.entries(data.scan.counters).map(([k, v]) => (
                      <div key={k} className="flex justify-between">
                        <span className="font-mono text-slate-300">{k}</span>
                        <span className="font-mono text-slate-100">{v}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-slate-500 pt-2">
                    A block that cannot evaluate is de-energised and its error reported. The engine never
                    guesses a value to keep the program happy.
                  </p>
                </div>
              </Card>
            </div>
          )}

          {tab === "sequences" && seq && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {(["startup", "shutdown"] as const).map((which) => {
                const s = seq[which];
                return (
                  <Card key={which} title={`${which} sequence — ${s.complete ? "complete" : `stopped at step ${s.current_step}`}`}
                    right={<span className="text-2xs text-slate-500">{s.steps.filter((x) => x.complete).length}/{s.steps.length}</span>}>
                    <ol className="space-y-1">
                      {s.steps.map((st) => (
                        <li key={st.n} className={`rounded border px-2.5 py-1.5 ${st.error
                          ? "border-signal-trip/50 bg-[#e05252]/6"
                          : st.complete ? "border-accent-500/40 bg-accent-500/6" : "border-slate-700/60"}`}>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-2xs text-slate-500 w-4">{st.n}</span>
                            <span className="text-xs text-slate-100">{st.name}</span>
                            {st.complete && <span className="text-2xs text-signal-ok ml-auto">done</span>}
                            {st.error && <span className="text-2xs text-signal-trip ml-auto">{st.error}</span>}
                          </div>
                          <div className="pl-6 text-2xs text-slate-400">{st.action}</div>
                          <div className="pl-6 text-2xs text-slate-500 font-mono">when: {st.transition}</div>
                        </li>
                      ))}
                    </ol>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
