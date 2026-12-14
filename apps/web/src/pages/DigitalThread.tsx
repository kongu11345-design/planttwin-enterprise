import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useAsync } from "../hooks/useAsync";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle, Spinner } from "../components/ui";

const KIND_COLORS: Record<string, string> = {
  tag: "#22d3ee", drawing: "#60a5fa", extraction: "#818cf8", equipment: "#34d399",
  zone: "#a78bfa", product: "#fbbf24", datasheet: "#f59e0b", finding: "#f87171", unmapped: "#fb923c",
};

export default function DigitalThread() {
  const { projectId, refresh } = useApp();
  const [params] = useSearchParams();
  const tags = useAsync(() => api.tags(projectId!), [projectId], !!projectId);
  const equipment = useAsync(() => api.equipment(projectId!), [projectId], !!projectId);
  const [tag, setTag] = useState(params.get("tag") || "PT-101");
  const [mapEq, setMapEq] = useState<number | "">("");
  const [msg, setMsg] = useState("");
  const graph = useAsync(() => api.thread(projectId!, tag), [projectId, tag], !!projectId);
  const cov = useAsync(() => api.coverage(projectId!), [projectId, projectId], !!projectId);

  useEffect(() => { const t = params.get("tag"); if (t) setTag(t); }, [params]);

  const layout = useMemo(() => {
    if (!graph.data) return [];
    const nodes = graph.data.nodes;
    const cols: Record<string, number> = { tag: 0, drawing: 1, extraction: 2, equipment: 1, zone: 2, product: 1, datasheet: 2, finding: 1, unmapped: 1 };
    const rowsByCol: Record<number, number> = {};
    return nodes.map((n) => {
      const col = cols[n.kind] ?? 1;
      const row = rowsByCol[col] ?? 0; rowsByCol[col] = row + 1;
      const truncated = n.label.length > 19 ? n.label.slice(0, 18) + "…" : n.label;
      const text = `${n.kind}: ${truncated}`;
      return {
        ...n, text,
        x: 62 + col * 252,
        y: 70 + row * 64,
        w: Math.max(96, text.length * 6.35 + 22),
      };
    });
  }, [graph.data]);
  const posById = useMemo(() => new Map(layout.map((n) => [n.id, n])), [layout]);
  const graphHeight = useMemo(
    () => Math.max(300, 120 + Math.max(0, ...layout.map((n) => n.y))),
    [layout],
  );

  async function doMap() {
    if (!projectId || mapEq === "" || !graph.data) return;
    try {
      await api.mapTag(projectId, tag, Number(mapEq));
      setMsg(`Mapped ${tag} → equipment #${mapEq}. Coverage updated.`);
      graph.setData(null as never);
      cov.setData(null as never);
      refresh();
      const g = await api.thread(projectId, tag);
      graph.setData(g);
      setMsg(`Mapped ${tag} → equipment #${mapEq}. Coverage ${g.coverage.pct}%.`);
    } catch (e) { setMsg(String((e as Error).message)); }
  }

  if (tags.error) return <div className="p-6"><ErrorBox message={tags.error} /></div>;

  return (
    <div className="p-6 space-y-4">
      <SectionTitle title="Engineering digital thread"
        subtitle="One persistent relationship graph per tag: drawing → bbox → register → product → 3D → process → finding." />

      <div className="flex flex-wrap gap-2 items-center">
        <select value={tag} onChange={(e) => setTag(e.target.value)}
          className="bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs font-mono">
          {(tags.data ?? []).map((t) => <option key={t.id} value={t.tag}>{t.tag} — {t.description.slice(0, 32)}</option>)}
        </select>
        {cov.data && (
          <div className="text-xs text-slate-400 flex items-center gap-2">
            <div className="w-32 h-1.5 bg-slate-800 rounded overflow-hidden">
              <div className="h-full bg-cyanx-500" style={{ width: `${cov.data.coverage_pct}%` }} />
            </div>
            3D mapping coverage {cov.data.coverage_pct}% ({cov.data.mapped}/{cov.data.total_tags})
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card title={`Relationship graph — ${tag}`} className="xl:col-span-2">
          {graph.loading ? <Spinner /> : graph.error ? <ErrorBox message={graph.error} /> : graph.data && (
            <div className="overflow-x-auto">
              <svg width={820} height={graphHeight} className="min-w-full">
                {graph.data.edges.map((e, i) => {
                  const a = posById.get(e.source); const b = posById.get(e.target);
                  if (!a || !b) return null;
                  return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#1e3a5f" strokeWidth={1.5} />;
                })}
                {graph.data.edges.map((e, i) => {
                  const a = posById.get(e.source); const b = posById.get(e.target);
                  if (!a || !b) return null;
                  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 5;
                  const w = e.relation.length * 4.6 + 8;
                  return (
                    <g key={`l${i}`}>
                      <rect x={mx - w / 2} y={my - 8} width={w} height={11} rx={2} fill="#060d17" opacity={0.92} />
                      <text x={mx} y={my} fontSize={8} fill="#7c93a8" textAnchor="middle">{e.relation}</text>
                    </g>
                  );
                })}
                {layout.map((n) => (
                  <g key={n.id}>
                    <rect x={n.x - 8} y={n.y - 12} width={n.w} height={26} rx={4}
                      fill="#0b1626" stroke={KIND_COLORS[n.kind] ?? "#334155"} strokeWidth={1.2} />
                    <text x={n.x} y={n.y + 4} fontSize={10} fill="#e2e8f0" fontFamily="ui-monospace, monospace">
                      {n.text}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card title="Thread contents">
            {graph.data && (
              <div className="space-y-1.5 text-xs">
                {graph.data.nodes.map((n) => (
                  <div key={n.id} className="flex items-center justify-between gap-2 border-b border-slate-800/70 pb-1">
                    <span className="text-slate-300 truncate"><span className="text-slate-500">{n.kind}</span> {n.label}</span>
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: KIND_COLORS[n.kind] }} />
                  </div>
                ))}
                {graph.data.nodes.some((n) => n.kind === "unmapped") && (
                  <div className="mt-3 space-y-2 border-t border-slate-800 pt-3">
                    <div className="text-orange-300">This tag is not mapped to a 3D object.</div>
                    <select value={mapEq} onChange={(e) => setMapEq(Number(e.target.value))}
                      className="w-full bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs">
                      <option value="">Select equipment…</option>
                      {(equipment.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.tag} — {e.name}</option>)}
                    </select>
                    <button className="btn btn-primary text-xs w-full" onClick={doMap}>Save mapping</button>
                    {msg && <div className="text-[11px] text-cyanx-300">{msg}</div>}
                  </div>
                )}
              </div>
            )}
          </Card>
          <Card title="Interaction notes">
            <div className="text-xs text-slate-400 space-y-2">
              <p><span className="text-cyanx-300">3D → P&amp;ID:</span> select PT-101 in the 3D plant to open its drawing location.</p>
              <p><span className="text-cyanx-300">P&amp;ID → 3D:</span> click a tag overlay in the P&amp;ID viewer and jump to the 3D camera.</p>
              <p><span className="text-cyanx-300">Unmapped:</span> tags without a 3D object show an unmapped node and can be linked here. Every mapping records its author.</p>
              <div className="pt-1"><Badge tone="low">no fabricated relationships</Badge></div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
