import { useMemo, useState } from "react";
import { api } from "../api/client";
import { useAsync } from "../hooks/useAsync";
import { Badge, Card, ErrorBox, SectionTitle, Spinner } from "../components/ui";
import type { Product } from "../types";

export default function EquipmentLibrary() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [detail, setDetail] = useState<Product | null>(null);
  const [compare, setCompare] = useState<string[]>([]);
  const catalog = useAsync(() => api.catalog(q, cat), [q, cat]);

  const categories = useMemo(() => [...new Set((catalog.data ?? []).map((p) => p.category))], [catalog.data]);
  const selected = (catalog.data ?? []).filter((p) => compare.includes(p.id));

  function toggleCompare(id: string) {
    setCompare((c) => c.includes(id) ? c.filter((x) => x !== id) : c.length >= 3 ? c : [...c, id]);
  }

  if (catalog.error) return <div className="p-6"><ErrorBox message={catalog.error} /></div>;

  return (
    <div className="p-6 space-y-4">
      <SectionTitle title="Manufacturer equipment library"
        subtitle="Verified product families with official links. Unknown values render as '—' and are never invented." />

      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search brand, model, category…"
          className="bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs w-64" />
        <select value={cat} onChange={(e) => setCat(e.target.value)}
          className="bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        {compare.length > 0 && (
          <button className="btn text-xs" onClick={() => setCompare([])}>Clear comparison ({compare.length})</button>
        )}
      </div>

      {selected.length > 0 && (
        <Card title="Equipment comparison — verified specifications only">
          <div className="overflow-x-auto">
            <table className="eng-table">
              <thead>
                <tr><th>Spec</th>{selected.map((p) => <th key={p.id}>{p.brand} {p.model}</th>)}</tr>
              </thead>
              <tbody>
                {[...new Set(selected.flatMap((p) => Object.keys(p.specs)))].map((k) => (
                  <tr key={k}>
                    <td className="text-slate-400">{k}</td>
                    {selected.map((p) => <td key={p.id}>{p.specs[k] ?? "—"}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {catalog.loading ? <Spinner /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {(catalog.data ?? []).map((p) => (
            <div key={p.id} className="panel p-4 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-cyanx-400">{p.brand}</div>
                  <div className="text-sm font-semibold text-slate-100">{p.model}</div>
                  <div className="text-xs text-slate-500">{p.category}</div>
                </div>
                <Badge tone="low">illustrative model</Badge>
              </div>
              <p className="text-xs text-slate-400 mt-2 flex-1">{p.overview}</p>
              <div className="mt-3 flex items-center gap-2 text-xs">
                <button className="btn text-xs" onClick={() => setDetail(p)}>Details</button>
                <button className={`btn text-xs ${compare.includes(p.id) ? "border-cyanx-500 text-cyanx-300" : ""}`}
                  onClick={() => toggleCompare(p.id)}>{compare.includes(p.id) ? "In comparison" : "Compare"}</button>
                <a className="text-cyanx-400 hover:underline ml-auto" href={p.product_url} target="_blank" rel="noreferrer">Official page ↗</a>
              </div>
            </div>
          ))}
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/60 grid place-items-center p-6 z-50" onClick={() => setDetail(null)}>
          <div className="panel max-w-2xl w-full max-h-[85vh] overflow-y-auto scroll-thin p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs uppercase tracking-wider text-cyanx-400">{detail.brand}</div>
                <div className="text-lg font-bold">{detail.model}</div>
                <div className="text-xs text-slate-500">{detail.category}</div>
              </div>
              <button className="btn text-xs" onClick={() => setDetail(null)}>Close</button>
            </div>
            <p className="text-sm text-slate-300 mt-3">{detail.overview}</p>
            <div className="mt-4">
              <div className="text-xs uppercase tracking-wider text-slate-500 mb-1">Verified specifications</div>
              <table className="eng-table">
                <tbody>
                  {Object.entries(detail.specs).map(([k, v]) => (
                    <tr key={k}><td className="text-slate-400 w-1/2">{k}</td><td>{v}</td></tr>
                  ))}
                </tbody>
              </table>
              <div className="text-[11px] text-slate-500 mt-2">Values not listed are not asserted. Verification: {detail.verification}</div>
            </div>
            <div className="mt-4 flex gap-2 text-xs">
              <a className="btn" href={detail.product_url} target="_blank" rel="noreferrer">Manufacturer page ↗</a>
              {detail.datasheet_url && <a className="btn" href={detail.datasheet_url} target="_blank" rel="noreferrer">Datasheet ↗</a>}
            </div>
            <div className="mt-4 text-[11px] text-slate-500 border-t border-slate-800 pt-2">{detail.attribution}</div>
          </div>
        </div>
      )}
    </div>
  );
}
