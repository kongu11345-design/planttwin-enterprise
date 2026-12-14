import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useAsync } from "../hooks/useAsync";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle, Spinner } from "../components/ui";

type Tab = "instruments" | "equipment" | "valves";

export default function Registers() {
  const { projectId } = useApp();
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>("instruments");
  const [q, setQ] = useState("");
  const tags = useAsync(() => api.tags(projectId!, q), [projectId, q], !!projectId);
  const equip = useAsync(() => api.equipment(projectId!, q), [projectId, q], !!projectId);

  const rows = useMemo(() => {
    const list = tags.data ?? [];
    if (tab === "instruments") return list.filter((t) => t.tag_class === "instrument");
    if (tab === "valves") return list.filter((t) => t.category.toLowerCase().includes("valve"));
    return list.filter((t) => t.tag_class === "equipment");
  }, [tags.data, tab]);

  if (tags.error) return <div className="p-6"><ErrorBox message={tags.error} /></div>;

  return (
    <div className="p-6 space-y-4">
      <SectionTitle title="Instrument and equipment registers"
        subtitle="Register records are the hub of the digital thread — each links to drawing, product, 3D object and findings." />
      <div className="flex flex-wrap gap-2 items-center">
        {(["instruments", "equipment", "valves"] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`btn text-xs capitalize ${tab === t ? "border-cyanx-500 text-cyanx-300 bg-cyanx-500/10" : ""}`}>{t}</button>
        ))}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter tag or description…"
          className="ml-auto bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs w-56" />
        <span className="text-xs text-slate-500">{rows.length} rows</span>
      </div>

      <Card>
        {tags.loading ? <Spinner /> : (
          <div className="overflow-x-auto max-h-[70vh] scroll-thin">
            <table className="eng-table">
              <thead>
                <tr>
                  <th>Tag</th><th>Category</th><th>Description</th><th>Loop</th><th>Verified</th>
                  <th>Product</th><th>PLC I/O</th><th>3D mapped</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} onClick={() => nav(`/thread?tag=${encodeURIComponent(t.tag)}`)} className="cursor-pointer">
                    <td className="font-mono text-cyanx-300">{t.tag}</td>
                    <td>{t.category}</td>
                    <td className="text-slate-400">{t.description}</td>
                    <td className="text-slate-500">{t.loop_number}</td>
                    <td>{t.verified ? <Badge tone="low">yes</Badge> : <Badge tone="medium">unverified</Badge>}</td>
                    <td className="text-slate-500 font-mono text-[11px]">{t.manufacturer_product_id || "—"}</td>
                    <td className="text-slate-500">{t.plc_io_ref || "—"}</td>
                    <td>{t.equipment_id ? <Badge tone="low">mapped</Badge> : <Badge tone="high">unmapped</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Equipment registry records">
        {equip.loading ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table className="eng-table">
              <thead><tr><th>Tag</th><th>Name</th><th>Category</th><th>Zone</th><th>Object ID</th><th>Material</th><th>Dimensions</th></tr></thead>
              <tbody>
                {(equip.data ?? []).map((e) => (
                  <tr key={e.id}>
                    <td className="font-mono text-cyanx-300 cursor-pointer" onClick={() => nav(`/plant?tag=${encodeURIComponent(e.tag)}`)}>{e.tag}</td>
                    <td>{e.name}</td><td>{e.category}</td><td className="text-slate-400">{e.zone}</td>
                    <td className="font-mono text-[11px] text-slate-500">{e.model_object_id}</td>
                    <td className="text-slate-400">{e.material}</td>
                    <td className="text-slate-500 text-[11px]">{e.dimensions_note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
