import { useState } from "react";
import { api } from "../api/client";
import { useAsync } from "../hooks/useAsync";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle, Spinner } from "../components/ui";

export default function AgentCentre() {
  const { projectId, refresh } = useApp();
  const runs = useAsync(() => api.agentRuns(projectId!), [projectId], !!projectId);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  async function run() {
    if (!projectId) return;
    setBusy(true);
    try {
      const r = await api.runAgents(projectId);
      runs.setData([r, ...(runs.data ?? [])]);
      setOpen(r.id);
      refresh();
    } finally { setBusy(false); }
  }

  const active = (runs.data ?? []).find((r) => r.id === open) ?? runs.data?.[0];

  return (
    <div className="p-6 space-y-4">
      <SectionTitle title="AI agent execution centre"
        subtitle="Seven agents with deterministic validation. LLM explanation is optional; without a key the run is deterministic-only." />
      <div className="flex items-center gap-2">
        <button className="btn btn-primary text-sm" onClick={run} disabled={busy}>
          {busy ? "Running workflow…" : "Run full P&ID audit workflow"}
        </button>
        <span className="text-xs text-slate-500">{(runs.data ?? []).length} historical runs</span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card title="Runs" className="xl:col-span-1">
          {runs.loading ? <Spinner /> : runs.error ? <ErrorBox message={runs.error} /> : (
            <div className="space-y-1.5">
              {(runs.data ?? []).map((r) => (
                <button key={r.id} onClick={() => setOpen(r.id)}
                  className={`w-full text-left px-2 py-2 rounded border ${active?.id === r.id ? "border-cyanx-500/60 bg-cyanx-500/5" : "border-slate-800 hover:border-slate-700"}`}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-slate-200">run #{r.id}</span>
                    <Badge tone={r.status === "completed" ? "low" : r.status === "failed" ? "critical" : "medium"}>{r.status}</Badge>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    {(r.steps ?? []).length} steps · LLM {r.llm_enabled ? "on" : "off"}
                  </div>
                  <div className="text-[10px] text-slate-600">{new Date(r.started_at).toLocaleString()}</div>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card title="Execution timeline" className="xl:col-span-2">
          {!active && <div className="text-xs text-slate-500">Run the workflow to see agent steps.</div>}
          {active && (
            <div className="space-y-2">
              {active.error && <ErrorBox message={active.error} />}
              {(active.steps ?? []).map((s, i) => (
                <div key={i} className="border border-slate-800 rounded p-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-sm text-slate-200">{i + 1}. {s.agent}</div>
                    <Badge tone={s.status === "completed" ? "low" : s.status === "skipped" ? "medium" : "high"}>{s.status}</Badge>
                  </div>
                  <div className="text-xs text-slate-400 mt-1">{s.summary}</div>
                  {s.findings > 0 && <div className="text-[11px] text-orange-300 mt-1">{s.findings} finding(s)</div>}
                  <div className="flex flex-wrap gap-2 mt-1.5">
                    {Object.entries(s.metrics ?? {}).map(([k, v]) => (
                      <span key={k} className="text-[10px] text-slate-500 border border-slate-800 rounded px-1.5 py-0.5">
                        {k}: {typeof v === "object" ? JSON.stringify(v) : String(v)}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              <div className="text-[11px] text-slate-500 pt-1">
                Agents never approve engineering changes. Findings remain open until a reviewer accepts or resolves them.
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
