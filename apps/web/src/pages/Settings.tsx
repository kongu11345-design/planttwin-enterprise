import { useState } from "react";
import { api } from "../api/client";
import { useAsync } from "../hooks/useAsync";
import { useApp } from "../store/AppContext";
import { Card, SectionTitle, Spinner } from "../components/ui";

export default function Settings() {
  const { projectId, dashboard, operator, setOperator, refresh } = useApp();
  const [health, setHealth] = useState<Awaited<ReturnType<typeof api.health>> | null>(null);
  const [msg, setMsg] = useState("");
  const audit = useAsync(() => api.auditLog(projectId!, 25), [projectId], !!projectId);

  async function check() {
    try { const h = await api.health(); setHealth(h); setMsg(""); }
    catch (e) { setMsg(String((e as Error).message)); }
  }

  return (
    <div className="p-6 space-y-4">
      <SectionTitle title="Project configuration and administration"
        subtitle="Runtime configuration, operator identity and environment status." />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card title="Project">
          <div className="text-xs space-y-1.5">
            <Row k="Code" v={dashboard?.project.code ?? "—"} />
            <Row k="Name" v={dashboard?.project.name ?? "—"} />
            <Row k="Plant type" v={dashboard?.project.plant_type ?? "—"} />
            <Row k="Description" v={dashboard?.project.description ?? "—"} />
            <Row k="Data source" v={dashboard?.data_source ?? "—"} />
          </div>
        </Card>

        <Card title="Operator and environment">
          <label className="block text-xs text-slate-400">Operator name
            <input value={operator} onChange={(e) => setOperator(e.target.value)}
              className="mt-1 w-full bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-sm" />
          </label>
          <div className="flex gap-2 mt-3">
            <button className="btn text-xs" onClick={check}>Check API health</button>
            <button className="btn text-xs" onClick={refresh}>Refresh dashboard</button>
            <button className="btn text-xs" onClick={() => { localStorage.removeItem("pt_operator"); setOperator("demo.engineer"); }}>Reset operator</button>
          </div>
          {health && (
            <div className="mt-3 text-xs text-slate-400 space-y-1">
              <Row k="Status" v={health.status} />
              <Row k="Database" v={health.database} />
              <Row k="LLM" v={health.llm_enabled ? "enabled" : "disabled"} />
              <Row k="Version" v={health.version} />
            </div>
          )}
          {msg && <div className="mt-2 text-xs text-red-300">{msg}</div>}
        </Card>

        <Card title="Environment configuration">
          <div className="text-xs text-slate-400 space-y-1 font-mono">
            <div>DATABASE_URL • SQLite (dev) / PostgreSQL (prod)</div>
            <div>UPLOAD_DIR • uploaded drawings</div>
            <div>REPORT_DIR • generated packages</div>
            <div>MAX_UPLOAD_MB • upload size limit</div>
            <div>CORS_ORIGINS • allowed web origins</div>
            <div>LLM_API_KEY / LLM_MODEL • optional agent explanations</div>
          </div>
          <p className="text-[11px] text-slate-500 mt-3">
            Secrets are read from environment variables only. Never commit a key.
          </p>
        </Card>

        <Card title="Data governance">
          <ul className="text-xs text-slate-400 space-y-1.5">
            <li>• Uploaded drawings are treated as confidential and served through authenticated API routes.</li>
            <li>• Upload validation enforces type and size limits.</li>
            <li>• No drawing content is used to train or fine-tune models.</li>
            <li>• Sample data is synthetic and labelled as such throughout the UI.</li>
            <li>• Corrections and mappings record the operator and timestamp.</li>
          </ul>
        </Card>

        <Card title="Governance audit trail" className="xl:col-span-2">
          {audit.loading ? <Spinner /> : (
            <div className="overflow-x-auto max-h-64 scroll-thin">
              <table className="eng-table">
                <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th></tr></thead>
                <tbody>
                  {(audit.data ?? []).map((a) => (
                    <tr key={a.id}>
                      <td className="text-slate-500 text-[11px] whitespace-nowrap">{new Date(a.created_at).toLocaleString()}</td>
                      <td className="text-slate-300">{a.actor}</td>
                      <td className="text-slate-400">{a.action}</td>
                      <td className="font-mono text-cyanx-300 text-[11px]">{a.target}</td>
                    </tr>
                  ))}
                  {!(audit.data ?? []).length && (
                    <tr><td colSpan={4} className="text-slate-500">No recorded actions yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-800/60 py-0.5">
      <span className="text-slate-500 shrink-0">{k}</span>
      <span className="text-slate-200 text-right">{v}</span>
    </div>
  );
}
