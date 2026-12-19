import { useState } from "react";
import { api } from "../api/client";
import { useApp } from "../store/AppContext";
import { Card, ErrorBox, SectionTitle } from "../components/ui";

interface Generated { kind: string; filename: string; bytes: number; url: string; }

// Pages demo attached to a remote FastAPI backend: a relative /api/... URL
// belongs to the backend origin, not the static Pages host (where /api/... is
// a 404). In the full app there is no demo shim and the same-origin path works.
function resolveDownload(url: string): string {
  const backend = (window as unknown as { __ptDemo?: { backend?: () => string | null } }).__ptDemo?.backend?.();
  return backend && url.startsWith("/api/") ? `${backend}${url}` : url;
}

const KINDS: Array<["pdf" | "xlsx" | "pptx", string, string]> = [
  ["pdf", "PDF engineering package", "Project, registers, findings, coverage and verification recommendations."],
  ["xlsx", "Excel engineering package", "Nine worksheets: instrument, equipment, valve, pipeline, drawing, mapping, findings, revisions, products."],
  ["pptx", "PowerPoint presentation", "Editable 12-slide deck covering problem, architecture, agents, simulation and operations."],
];

export default function Reports() {
  const { projectId, dashboard } = useApp();
  const [items, setItems] = useState<Generated[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function generate(kind: "pdf" | "xlsx" | "pptx") {
    if (!projectId) return;
    setBusy(kind); setError("");
    try {
      const r = await api.generateReport(projectId, kind);
      setItems((cur) => [r, ...cur]);
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(null); }
  }

  return (
    <div className="p-6 space-y-4">
      <SectionTitle title="Engineering report centre"
        subtitle={`Generate downloadable packages for ${dashboard?.project.code ?? "the project"}. Reports are built from live project records.`} />
      {error && <ErrorBox message={error} />}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {KINDS.map(([kind, title, body]) => (
          <div key={kind} className="panel p-4 flex flex-col">
            <div className="text-sm font-semibold text-slate-100">{title}</div>
            <p className="text-xs text-slate-400 mt-1 flex-1">{body}</p>
            <button className="btn btn-primary text-xs mt-3" onClick={() => generate(kind)} disabled={busy === kind}>
              {busy === kind ? "Generating…" : `Generate ${kind.toUpperCase()}`}
            </button>
          </div>
        ))}
      </div>

      <Card title="Generated packages">
        {!items.length && <div className="text-xs text-slate-500">No packages generated in this session yet.</div>}
        <div className="space-y-2">
          {items.map((it) => (
            <div key={it.filename} className="flex items-center justify-between gap-3 text-xs border-b border-slate-800/70 pb-2">
              <div>
                <div className="font-mono text-slate-200">{it.filename}</div>
                <div className="text-slate-500">{it.kind.toUpperCase()} · {(it.bytes / 1024).toFixed(1)} KB</div>
              </div>
              <a className="btn text-xs" href={resolveDownload(it.url)} download>Download</a>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Package contents">
        <ul className="text-xs text-slate-400 grid grid-cols-1 md:grid-cols-2 gap-1">
          {["Project details and plant description", "Drawing references and revisions", "Instrument, equipment and valve registers",
            "Audit findings with evidence", "Revision comparison", "3D mapping coverage",
            "Verification recommendations", "Engineer review history"].map((x) => <li key={x}>• {x}</li>)}
        </ul>
        <p className="text-[11px] text-slate-500 mt-3">
          Reports are decision-support documents and do not certify engineering safety or replace qualified approval.
        </p>
      </Card>
    </div>
  );
}
