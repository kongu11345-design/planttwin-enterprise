import { api } from "../api/client";
import { useAsync } from "../hooks/useAsync";
import { Card, ErrorBox, Metric, SectionTitle, Spinner } from "../components/ui";

export default function Operations() {
  const ops = useAsync(() => api.opsMetrics(), []);
  if (ops.loading) return <div className="p-6"><Spinner /></div>;
  if (ops.error) return <div className="p-6"><ErrorBox message={ops.error} /></div>;
  if (!ops.data) return null;
  const { application: a, data: d } = ops.data;

  return (
    <div className="p-6 space-y-4">
      <SectionTitle title="Cloud operations and monitoring"
        subtitle="Measured in-process metrics since API start. No fabricated uptime, latency or cost savings." />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Metric label="Requests" value={a.requests_total} hint={`${a.samples} timed samples`} />
        <Metric label="Errors" value={a.errors_total} hint="status ≥ 500 or exceptions" />
        <Metric label="p50 latency" value={`${a.latency_ms_p50} ms`} accent />
        <Metric label="p95 latency" value={`${a.latency_ms_p95} ms`} accent />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Metric label="Tags" value={d.tags ?? 0} hint={`${d.mapped_tags ?? 0} mapped`} />
        <Metric label="Mapping coverage" value={`${d.mapping_coverage_pct ?? 0}%`} />
        <Metric label="Open findings" value={d.open_findings ?? 0} hint={`${d.findings ?? 0} total`} />
        <Metric label="Agent runs" value={d.agent_runs ?? 0} hint={`${d.failed_agent_runs ?? 0} failed`} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card title="Top request paths">
          <table className="eng-table">
            <thead><tr><th>Path</th><th>Count</th></tr></thead>
            <tbody>
              {a.top_paths.map(([p, c]) => <tr key={p}><td className="font-mono text-[11px]">{p}</td><td>{c}</td></tr>)}
              {!a.top_paths.length && <tr><td colSpan={2} className="text-slate-500">No requests recorded.</td></tr>}
            </tbody>
          </table>
        </Card>
        <Card title="Operational notes">
          <div className="text-xs text-slate-400 space-y-2">
            <p>LLM provider: <span className={ops.data.llm_enabled ? "text-emerald-300" : "text-amber-300"}>{ops.data.llm_enabled ? "enabled" : "disabled (deterministic-only)"}</span></p>
            <p>Health endpoint: <code className="text-cyanx-300">/api/health</code> · Metrics: <code className="text-cyanx-300">/api/ops/metrics</code></p>
            <p>Structured JSON request logs include a per-request id (<code className="text-cyanx-300">x-request-id</code>).</p>
            <p className="text-[11px] text-slate-500">{ops.data.note}</p>
          </div>
        </Card>
      </div>
    </div>
  );
}
