import { Link } from "react-router-dom";
import { useMemo } from "react";
import { useAsync } from "../hooks/useAsync";
import { useApp } from "../store/AppContext";
import { useLive } from "../store/LiveContext";
import { api } from "../api/client";
import { Badge, Card, ErrorBox, Metric, SectionTitle, Spinner } from "../components/ui";

export default function Dashboard() {
  const { projectId, dashboard, loading, error } = useApp();
  const { live, byTag, receivedAt, stale } = useLive();
  const findings = useAsync(() => api.findings(projectId!), [projectId], !!projectId);
  const runs = useAsync(() => api.agentRuns(projectId!), [projectId], !!projectId);
  const equipment = useAsync(() => api.equipment(projectId!), [projectId], !!projectId);
  const tags = useAsync(() => api.tags(projectId!), [projectId], !!projectId);

  const zones = useMemo(() => {
    const tagMap = new Map((tags.data ?? []).map((t) => [t.tag, t]));
    const byZone = new Map<string, { objects: number; mapped: number; verified: number }>();
    for (const e of equipment.data ?? []) {
      const row = byZone.get(e.zone) ?? { objects: 0, mapped: 0, verified: 0 };
      row.objects += 1;
      const t = tagMap.get(e.tag);
      if (t?.equipment_id) row.mapped += 1;
      if (t?.verified) row.verified += 1;
      byZone.set(e.zone, row);
    }
    return [...byZone.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [equipment.data, tags.data]);

  if (loading) return <div className="p-6"><Spinner /></div>;
  if (error) return <div className="p-6"><ErrorBox message={error} /></div>;
  if (!dashboard) return <div className="p-6"><Spinner /></div>;

  const m = dashboard.metrics;
  const recent = (findings.data ?? []).slice(0, 8);
  const lastRun = runs.data?.[0];

  return (
    <div className="p-6 space-y-5">
      <SectionTitle title="Engineering project dashboard"
        subtitle={`${dashboard.project.code} — ${dashboard.project.name}. Metrics are measured from project records.`} />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Metric label="Drawings" value={m.drawings} hint={`${m.pages} pages processed`} />
        <Metric label="Tags" value={m.extracted_tags} hint={`${m.verified_tags} verified`} />
        <Metric label="3D coverage" value={`${m.mapping_coverage_pct}%`} accent hint={`${m.mapped_tags} mapped`} />
        <Metric label="Equipment" value={m.equipment_records} hint="registry records" />
        <Metric label="Findings" value={m.audit_findings} hint={`${m.unresolved_findings} open`} />
        <Metric label="Agent runs" value={m.agent_runs} hint={`${m.successful_agent_runs} successful`} />
      </div>

      <Card title="Live plant telemetry"
        right={
          <span className="flex items-center gap-2 text-2xs text-slate-500">
            <span className={live && !stale ? "live-dot" : "w-2 h-2 rounded-full bg-slate-600"} />
            {live
              ? <span>1 Hz scan <span className="font-mono text-slate-300">#{live.scan}</span> · {live.instrument_count} sensors · {live.source} · {receivedAt ? `${Math.max(0, Math.round((Date.now() - receivedAt) / 1000))}s ago` : "—"}</span>
              : <span>{stale ? "live feed stale" : "connecting to live scan…"}</span>}
          </span>
        }>
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2">
          {([
            ["Flow", "FT-101"], ["Level", "LT-101"], ["Temp", "TT-101"], ["Pressure", "PT-101"],
            ["Filter dP", "DPT-101"], ["Dose", "FT-201"], ["pH", "AIT-101"], ["Tank 102", "LT-102"],
          ] as const).map(([label, tag]) => {
            const l = byTag[tag];
            return (
              <div key={tag} className="panel-flat px-2.5 py-2">
                <div className="text-2xs text-slate-500">{label} <span className="font-mono text-slate-600">{tag}</span></div>
                <div className={`font-mono text-sm tabular-nums ${l?.alarm ? "text-signal-trip" : "text-slate-100"}`}>
                  {l ? l.value_text : "—"}
                </div>
                <div className="font-mono text-2xs text-slate-500">
                  {l ? (l.ma != null ? `${l.ma.toFixed(2)} mA · #${l.raw}` : "local") : ""}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-2xs text-slate-500">
          <span>{live?.note ?? "All values are simulated from the same plant state that drives the 3D scene."}</span>
          <Link to="/sensor-health" className="ml-auto text-cyanx-400">All 34 sensors →</Link>
          <Link to="/simulator" className="text-cyanx-400">Open 3D simulator →</Link>
        </div>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card title="Engineering workflow" className="xl:col-span-2"
          right={<Link to="/agents" className="text-xs text-cyanx-400">Agent centre →</Link>}>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
            {[
              ["1 · Design", "Problem, architecture, data model"],
              ["2 · Build", "3D plant, P&ID engine, thread"],
              ["3 · Operate", "Agents, audit, simulation, ops"],
              ["4 · Improve", "Revisions, reports, mapping"],
            ].map(([t, d]) => (
              <div key={t} className="rounded border border-slate-700/60 p-3 bg-navy-800/40">
                <div className="text-cyanx-300 font-semibold text-xs">{t}</div>
                <div className="text-[11px] text-slate-400 mt-1">{d}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="text-slate-400">Revision changes: <span className="text-slate-100">{m.revision_changes}</span></div>
            <div className="text-slate-400">Simulation events: <span className="text-slate-100">{m.simulation_events}</span></div>
            <div className="text-slate-400">Uncertain tags: <span className="text-slate-100">{m.uncertain_tags}</span></div>
            <div className="text-slate-400">Operational state: <span className="text-emerald-300">live</span></div>
          </div>
          {lastRun && (
            <div className="mt-4 text-xs text-slate-400">
              Last workflow: <Badge tone={lastRun.status === "completed" ? "low" : "high"}>{lastRun.status}</Badge>{" "}
              {(lastRun.steps ?? []).length} agent steps · LLM {lastRun.llm_enabled ? "enabled" : "disabled (deterministic)"}
            </div>
          )}

          <div className="mt-5 border-t border-slate-800/70 pt-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-2">
              Zone coverage — equipment records, 3D mapping and verification
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-500 text-[10px] uppercase tracking-wider">
                  <th className="text-left font-medium pb-1">Zone</th>
                  <th className="text-right font-medium pb-1">Objects</th>
                  <th className="text-right font-medium pb-1">Mapped</th>
                  <th className="text-right font-medium pb-1">Verified</th>
                </tr>
              </thead>
              <tbody>
                {zones.map(([zone, row]) => (
                  <tr key={zone} className="border-t border-slate-800/50">
                    <td className="py-1 text-slate-300">{zone.replace(/^Zone /, "Z")}</td>
                    <td className="py-1 text-right text-slate-400">{row.objects}</td>
                    <td className="py-1 text-right">
                      <span className={row.mapped === row.objects ? "text-emerald-300" : "text-orange-300"}>
                        {row.mapped}
                      </span>
                    </td>
                    <td className="py-1 text-right text-slate-400">{row.verified}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Open findings"
          right={<Link to="/audit" className="text-xs text-cyanx-400">Audit centre →</Link>}>
          {findings.loading ? <Spinner /> : findings.error ? <ErrorBox message={findings.error} /> : (
            <div className="space-y-2">
              {recent.length === 0 && <div className="text-xs text-slate-500">No findings.</div>}
              {recent.map((f) => (
                <div key={f.id} className="flex items-start justify-between gap-2 text-xs border-b border-slate-800/70 pb-1.5">
                  <div>
                    <span className="font-mono text-slate-300">{f.tag || f.code}</span>
                    <div className="text-slate-500">{f.issue_category.replaceAll("_", " ")}</div>
                  </div>
                  <Badge tone={f.severity}>{f.severity}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link to="/plant" className="panel p-4 hover:border-cyanx-500/50 transition-colors">
          <div className="text-sm font-semibold text-cyanx-300">Open 3D plant</div>
          <p className="text-xs text-slate-400 mt-1">Navigate the facility, select equipment and trace it to the P&ID.</p>
        </Link>
        <Link to="/pid" className="panel p-4 hover:border-cyanx-500/50 transition-colors">
          <div className="text-sm font-semibold text-cyanx-300">Open P&ID viewer</div>
          <p className="text-xs text-slate-400 mt-1">View drawings with extraction overlays and confidence review.</p>
        </Link>
        <Link to="/simulator" className="panel p-4 hover:border-cyanx-500/50 transition-colors">
          <div className="text-sm font-semibold text-cyanx-300">Run a simulation</div>
          <p className="text-xs text-slate-400 mt-1">Investigate valve, transmitter, pump and filter faults.</p>
        </Link>
      </div>
    </div>
  );
}
