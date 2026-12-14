import { useState } from "react";
import { api } from "../api/client";
import { useAsync } from "../hooks/useAsync";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle, Spinner } from "../components/ui";
import type { Finding } from "../types";

const STATUSES = ["new", "under_review", "accepted", "rejected", "resolved"];

export default function AuditCentre() {
  const { projectId, operator } = useApp();
  const findings = useAsync(() => api.findings(projectId!), [projectId], !!projectId);
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<Finding | null>(null);
  const [msg, setMsg] = useState("");

  const rows = (findings.data ?? []).filter((f) =>
    (!severity || f.severity === severity) && (!status || f.status === status));

  async function update(id: number, patch: Partial<Finding>) {
    const updated = await api.updateFinding(id, {
      status: patch.status, assigned_reviewer: patch.assigned_reviewer,
      resolution: patch.resolution, actor: operator,
    });
    findings.setData((findings.data ?? []).map((f) => f.id === updated.id ? updated : f));
    if (selected?.id === updated.id) setSelected(updated);
    setMsg(`Finding ${updated.code} → ${updated.status}.`);
  }

  if (findings.error) return <div className="p-6"><ErrorBox message={findings.error} /></div>;

  return (
    <div className="p-6 space-y-4">
      <SectionTitle title="Engineering audit centre"
        subtitle="Every finding carries evidence, page, confidence and an agent. Uncertain OCR is never auto-classified as a defect." />
      <div className="flex flex-wrap gap-2 items-center">
        <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs">
          <option value="">All severities</option>
          {["critical", "high", "medium", "low"].map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <span className="text-xs text-slate-500">{rows.length} findings</span>
        {msg && <span className="text-xs text-cyanx-300">{msg}</span>}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card title="Findings" className="xl:col-span-2">
          {findings.loading ? <Spinner /> : (
            <div className="overflow-x-auto max-h-[70vh] scroll-thin">
              <table className="eng-table">
                <thead><tr><th>Code</th><th>Tag</th><th>Category</th><th>Severity</th><th>Conf.</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((f) => (
                    <tr key={f.id} onClick={() => setSelected(f)} className="cursor-pointer">
                      <td className="font-mono text-[11px] text-slate-300">{f.code}</td>
                      <td className="font-mono text-cyanx-300">{f.tag || "—"}</td>
                      <td className="text-slate-400">{f.issue_category.replaceAll("_", " ")}</td>
                      <td><Badge tone={f.severity}>{f.severity}</Badge></td>
                      <td className="text-slate-500">{f.confidence.toFixed(2)}</td>
                      <td><span className="text-[11px] text-slate-400">{f.status.replaceAll("_", " ")}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Finding detail">
          {!selected && <div className="text-xs text-slate-500">Select a finding.</div>}
          {selected && (
            <div className="space-y-2 text-xs">
              <div className="font-mono text-cyanx-300">{selected.code}</div>
              <div className="text-sm text-slate-100">{selected.issue_category.replaceAll("_", " ")}</div>
              <div className="flex gap-2"><Badge tone={selected.severity}>{selected.severity}</Badge><Badge tone="low">{selected.agent}</Badge></div>
              <p className="text-slate-400"><span className="text-slate-500">Evidence:</span> {selected.evidence}</p>
              <p className="text-slate-400"><span className="text-slate-500">Explanation:</span> {selected.explanation}</p>
              <p className="text-slate-400"><span className="text-slate-500">Action:</span> {selected.recommended_action}</p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="text-slate-500">Status
                  <select value={selected.status} onChange={(e) => update(selected.id, { status: e.target.value })}
                    className="mt-1 w-full bg-navy-800 border border-slate-700 rounded px-2 py-1">
                    {STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </label>
                <label className="text-slate-500">Reviewer
                  <input defaultValue={selected.assigned_reviewer}
                    onBlur={(e) => update(selected.id, { assigned_reviewer: e.target.value })}
                    className="mt-1 w-full bg-navy-800 border border-slate-700 rounded px-2 py-1" />
                </label>
              </div>
              <label className="block text-slate-500">Resolution
                <textarea defaultValue={selected.resolution} rows={2}
                  onBlur={(e) => update(selected.id, { resolution: e.target.value })}
                  className="mt-1 w-full bg-navy-800 border border-slate-700 rounded px-2 py-1" />
              </label>
              <div className="text-[10px] text-slate-600">Reviewer actions are recorded under operator “{operator}”.</div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
