import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useAsync } from "../hooks/useAsync";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle, Spinner } from "../components/ui";
import type { Extraction } from "../types";

export default function PidViewer() {
  const { projectId, operator, refresh } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const preselect = params.get("tag");
  const drawings = useAsync(() => api.drawings(projectId!), [projectId], !!projectId);
  const [drawingId, setDrawingId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Extraction | null>(null);
  const [minConf, setMinConf] = useState(0.5);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!drawingId && drawings.data?.length) {
      const revB = drawings.data.find((d) => d.revision === "B" && d.document_type === "P&ID");
      setDrawingId((revB ?? drawings.data[0]).id);
    }
  }, [drawings.data, drawingId]);

  const pages = useAsync(() => api.drawingPages(drawingId!), [drawingId], !!drawingId);
  const extractions = useAsync(() => api.extractions(drawingId!), [drawingId], !!drawingId);

  const pageDims = pages.data?.find((p) => p.page_number === page) ?? { width: 1190, height: 842 };
  const onPage = useMemo(() =>
    (extractions.data ?? []).filter((e) => e.page_number === page && e.ocr_confidence >= minConf &&
      (!q || e.tag.toUpperCase().includes(q.toUpperCase()))),
    [extractions.data, page, minConf, q]);

  useEffect(() => {
    if (preselect && extractions.data) {
      const hit = extractions.data.find((e) => e.tag === preselect);
      if (hit) { setPage(hit.page_number); setSelected(hit); }
    }
  }, [preselect, extractions.data]);

  async function upload(file: File) {
    if (!projectId) return;
    setBusy(true); setMsg("");
    try {
      const d = await api.uploadDrawing(projectId, file);
      setMsg(`Processed ${d.drawing_no} (${d.page_count} pages), status ${d.status}.`);
      drawings.setData(drawings.data ? [...drawings.data, d] : [d]);
      setDrawingId(d.id); setPage(1); refresh();
    } catch (e) {
      setMsg(String((e as Error).message));
    } finally { setBusy(false); }
  }

  async function saveCorrection(tag: string, description: string) {
    if (!selected) return;
    const updated = await api.correctExtraction(selected.id, { tag, description, actor: operator });
    setSelected(updated);
    extractions.setData((extractions.data ?? []).map((e) => e.id === updated.id ? updated : e));
    setMsg(`Correction saved for ${updated.tag} by ${operator}.`);
  }

  if (drawings.loading) return <div className="p-6"><Spinner /></div>;
  if (drawings.error) return <div className="p-6"><ErrorBox message={drawings.error} /></div>;

  return (
    <div className="p-6 space-y-4">
      <SectionTitle title="P&ID viewer and drawing manager"
        subtitle="Multi-page drawings with extraction overlays, confidence filtering and manual correction. Synthetic documents are watermarked." />

      <div className="flex flex-wrap items-center gap-2">
        <select value={drawingId ?? ""} onChange={(e) => { setDrawingId(Number(e.target.value)); setPage(1); setSelected(null); }}
          className="bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs">
          {(drawings.data ?? []).map((d) => (
            <option key={d.id} value={d.id}>{d.drawing_no} Rev {d.revision} — {d.title} ({d.page_count}p)</option>
          ))}
        </select>
        <select value={page} onChange={(e) => setPage(Number(e.target.value))}
          className="bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs">
          {(pages.data ?? []).map((p) => <option key={p.page_number} value={p.page_number}>Page {p.page_number}</option>)}
        </select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tag…"
          className="bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs w-40" />
        <label className="text-xs text-slate-400 flex items-center gap-1">
          min conf
          <input type="range" min={0} max={1} step={0.05} value={minConf} onChange={(e) => setMinConf(Number(e.target.value))} />
          <span className="font-mono text-slate-200">{minConf.toFixed(2)}</span>
        </label>
        <input ref={fileRef} type="file" accept=".pdf,.png,.jpg,.jpeg" hidden
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <button className="btn text-xs" onClick={() => fileRef.current?.click()} disabled={busy}>
          {busy ? "Processing…" : "Upload drawing"}
        </button>
        {drawingId && <a className="btn text-xs" href={api.drawingFileUrl(drawingId)} target="_blank" rel="noreferrer">Open PDF</a>}
        <span className="text-xs text-slate-400">{onPage.length} candidates on page</span>
      </div>
      {msg && <div className="text-xs text-cyanx-300">{msg}</div>}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card title={`Drawing page ${page}`} className="xl:col-span-2">
          <div className="relative border border-slate-700 rounded overflow-hidden bg-white">
            {drawingId && <img src={api.pageRenderUrl(drawingId, page)} alt={`Page ${page}`} className="w-full block" />}
            {onPage.map((e) => {
              const left = (e.x0 / pageDims.width) * 100;
              const top = (e.y0 / pageDims.height) * 100;
              const w = Math.max(1.2, ((e.x1 - e.x0) / pageDims.width) * 100);
              const h = Math.max(0.8, ((e.y1 - e.y0) / pageDims.height) * 100);
              const isSel = selected?.id === e.id;
              return (
                <button key={e.id} onClick={() => setSelected(e)} title={`${e.tag} (${e.ocr_confidence.toFixed(2)})`}
                  style={{ left: `${left}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` }}
                  className={`absolute border-2 ${isSel
                    ? "border-cyanx-400 bg-cyanx-400/50 ring-2 ring-cyanx-400/60 z-10"
                    : e.needs_review
                      ? "border-orange-500 bg-orange-400/30 hover:bg-orange-400/45"
                      : "border-cyan-600 bg-cyan-500/20 hover:bg-cyan-400/35"}`} />
              );
            })}
          </div>
          <div className="flex gap-3 mt-2 text-[10px] text-slate-500">
            <span className="flex items-center gap-1"><span className="w-3 h-2 border border-cyan-600/60 inline-block" /> extracted</span>
            <span className="flex items-center gap-1"><span className="w-3 h-2 border border-orange-500/70 inline-block" /> needs review</span>
            <span className="flex items-center gap-1"><span className="w-3 h-2 border border-cyanx-400 inline-block" /> selected</span>
          </div>
        </Card>

        <div className="space-y-4">
          <Card title="Extraction detail">
            {!selected && <div className="text-xs text-slate-500">Click a highlighted box on the drawing.</div>}
            {selected && <CorrectionForm key={selected.id} extraction={selected} onSave={saveCorrection}
              onThread={() => nav(`/thread?tag=${encodeURIComponent(selected.tag)}`)}
              onPlant={() => nav(`/plant?tag=${encodeURIComponent(selected.tag)}`)} />}
          </Card>
          <Card title="Page tag list">
            <div className="max-h-72 overflow-y-auto scroll-thin divide-y divide-slate-800/70">
              {onPage.map((e) => (
                <button key={e.id} onClick={() => setSelected(e)}
                  className={`w-full flex items-center justify-between px-1 py-1.5 text-xs ${selected?.id === e.id ? "text-cyanx-300" : "text-slate-300"}`}>
                  <span className="font-mono">{e.tag}</span>
                  <span className="flex items-center gap-1">
                    {e.needs_review && <Badge tone="medium">review</Badge>}
                    <span className="text-slate-500">{e.ocr_confidence.toFixed(2)}</span>
                  </span>
                </button>
              ))}
              {!onPage.length && <div className="text-xs text-slate-500 py-2">No candidates above threshold.</div>}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function CorrectionForm({ extraction, onSave, onThread, onPlant }: {
  extraction: Extraction; onSave: (tag: string, desc: string) => void; onThread: () => void; onPlant: () => void;
}) {
  const [tag, setTag] = useState(extraction.tag);
  const [desc, setDesc] = useState(extraction.description);
  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-center gap-2">
        <span className="text-slate-500">page</span><span className="text-slate-200">{extraction.page_number}</span>
        <span className="text-slate-500 ml-2">method</span><span className="text-slate-200">{extraction.source_method}</span>
      </div>
      <div className="flex items-center gap-2">
        <Badge tone={extraction.needs_review ? "medium" : "low"}>{extraction.needs_review ? "needs review" : "confident"}</Badge>
        <span className="text-slate-500">OCR {extraction.ocr_confidence.toFixed(2)}</span>
      </div>
      <label className="block text-slate-500">Tag
        <input value={tag} onChange={(e) => setTag(e.target.value.toUpperCase())}
          className="mt-1 w-full bg-navy-800 border border-slate-700 rounded px-2 py-1 font-mono" />
      </label>
      <label className="block text-slate-500">Description
        <input value={desc} onChange={(e) => setDesc(e.target.value)}
          className="mt-1 w-full bg-navy-800 border border-slate-700 rounded px-2 py-1" />
      </label>
      <div className="flex gap-1.5 pt-1">
        <button className="btn btn-primary text-xs flex-1" onClick={() => onSave(tag, desc)}>Save correction</button>
        <button className="btn text-xs" onClick={onThread}>Thread</button>
        <button className="btn text-xs" onClick={onPlant}>3D</button>
      </div>
      <div className="text-[10px] text-slate-500">Corrected: {String(extraction.corrected)} · original preserved server-side.</div>
    </div>
  );
}
