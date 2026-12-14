/** Maintenance: work orders raised from commissioning findings or by hand. */
import { useEffect, useState } from "react";
import { twin as twinApi, type TWorkOrder } from "../api/client";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle } from "../components/ui";

const PRIORITY_TONE: Record<string, string> = { high: "critical", routine: "medium", low: "low" };

export default function Maintenance() {
  const { projectId } = useApp();
  const [orders, setOrders] = useState<TWorkOrder[]>([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ title: "", equipment_tag: "", priority: "routine", description: "" });
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "open" | "closed">("all");

  async function load() {
    if (!projectId) return;
    try { setOrders(await twinApi.workOrders(projectId)); }
    catch (e) { setError(String(e)); }
  }

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [projectId]);

  async function create() {
    if (!projectId || !form.title.trim()) return;
    setBusy(true);
    try {
      await twinApi.createWorkOrder(projectId, form);
      setForm({ title: "", equipment_tag: "", priority: "routine", description: "" });
      await load();
    } catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }

  async function close(id: number) {
    if (!projectId) return;
    try { await twinApi.closeWorkOrder(projectId, id); await load(); }
    catch (e) { setError(String(e)); }
  }

  const shown = orders.filter((o) => filter === "all" ? true : filter === "open" ? o.status !== "closed" : o.status === "closed");

  return (
    <div className="p-5 space-y-4">
      <SectionTitle title="Maintenance"
        subtitle="Work orders raised from commissioning findings, or entered by hand. Nothing here is dispatched to a real maintenance system." />
      {error && <ErrorBox message={error} />}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4">
        <Card title={`Work orders (${shown.length})`}
          right={
            <div className="flex gap-1">
              {(["all", "open", "closed"] as const).map((f) => (
                <button key={f} className={`btn-ghost text-2xs ${filter === f ? "text-accent-400 border-accent-500/40" : ""}`}
                  onClick={() => setFilter(f)}>{f}</button>
              ))}
            </div>
          }>
          <table className="eng-table">
            <thead>
              <tr><th>code</th><th>title</th><th>equipment</th><th>priority</th><th>status</th><th>source</th><th></th></tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <tr key={o.id}>
                  <td className="font-mono text-2xs">{o.code}</td>
                  <td>
                    <div className="text-xs text-slate-100">{o.title}</div>
                    {o.description && <div className="text-2xs text-slate-500">{o.description}</div>}
                  </td>
                  <td className="font-mono text-2xs">{o.equipment_tag || "—"}</td>
                  <td><Badge tone={PRIORITY_TONE[o.priority] ?? "low"}>{o.priority}</Badge></td>
                  <td><Badge tone={o.status === "closed" ? "low" : "medium"}>{o.status}</Badge></td>
                  <td className="text-2xs text-slate-500">{o.source}</td>
                  <td>
                    {o.status !== "closed" && (
                      <button className="btn-ghost text-2xs" onClick={() => close(o.id)}>close</button>
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={7} className="text-slate-500">Nothing in this filter.</td></tr>}
            </tbody>
          </table>
        </Card>

        <Card title="Raise a work order">
          <div className="space-y-2">
            <label className="block text-2xs text-slate-400">
              title
              <input className="input w-full mt-0.5 text-xs" value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. FCV-101 positioner zero trim" />
            </label>
            <label className="block text-2xs text-slate-400">
              equipment tag
              <input className="input w-full mt-0.5 text-xs" value={form.equipment_tag}
                onChange={(e) => setForm((f) => ({ ...f, equipment_tag: e.target.value }))}
                placeholder="FCV-101" />
            </label>
            <label className="block text-2xs text-slate-400">
              priority
              <select className="input w-full mt-0.5 text-xs" value={form.priority}
                onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}>
                <option value="high">high</option>
                <option value="routine">routine</option>
                <option value="low">low</option>
              </select>
            </label>
            <label className="block text-2xs text-slate-400">
              description
              <textarea className="input w-full mt-0.5 text-xs h-20" value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="what was found and what it affects" />
            </label>
            <button className="btn-primary w-full" onClick={create} disabled={busy || !form.title.trim()}>
              Raise order
            </button>
            <p className="text-2xs text-slate-500">
              Orders are stored on the project and appear in the audit trail. The three seeded orders
              describe findings the commissioning checks actually produced, not invented history.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
