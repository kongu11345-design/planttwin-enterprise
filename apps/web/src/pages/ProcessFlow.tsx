/** Process flow tracer.
 *
 * The piping graph is a declared engineering model (apps/api/app/twin/topology.py),
 * not something inferred from 3D proximity or tag numbering. This page renders
 * that graph, traces the route through one tag, and shows the two things a
 * trace is actually for: which branches exist, and where flow stops.
 *
 * Routes are enumerated as simple paths server-side. That matters: a breadth-first
 * walk would flatten the two parallel pumps into one series chain and the drawing
 * would then claim a connection the plant does not have.
 */
import { useEffect, useMemo, useState } from "react";
import {
  twin as twinApi, sim as simApi,
  type TTopology, type TTrace, type TTopologyReport, type TTopoEdge, type TPipeStatus,
} from "../api/client";
import { useApp } from "../store/AppContext";
import { useLive } from "../store/LiveContext";
import { Badge, Card, ErrorBox, SectionTitle, Spinner } from "../components/ui";

// ---------------------------------------------------------------------------
// fixed layout — hand-placed so parallel paths read as parallel, not as a chain
// ---------------------------------------------------------------------------
const POS: Record<string, [number, number]> = {
  "SRC-RAW": [40, 160], "TK-101": [150, 160], "ST-101": [262, 78],
  "P-101B": [262, 250], "P-101A": [372, 78], "FLT-101": [486, 160],
  "TK-201": [262, 368], "DP-201": [372, 368], "HX-101": [610, 160],
  "P-101C": [610, 340], "TK-102": [740, 78], "P-102": [740, 232],
  "OUT-DIST": [872, 160],
};

const W = 940;
const H = 430;

// Tokens are raw RGB triplets in index.css, so SVG attributes must wrap them in
// rgb() — `var(--accent-500)` resolves to "89 169 106" and silently fails as a
// paint value.
const STATUS_STROKE: Record<TPipeStatus, string> = {
  flowing: "rgb(var(--signal-ok))",
  restricted: "rgb(var(--signal-warn))",
  closed: "rgb(var(--ink-400))",
  "no flow": "rgb(var(--signal-trip))",
};

const STATUS_TONE: Record<TPipeStatus, string> = {
  flowing: "low", restricted: "medium", closed: "idle", "no flow": "critical",
};

const MEDIUM_CHIP: Record<string, string> = {
  "raw water": "border-[#6A7A5E]/60 text-[#9FB08D]",
  "filtered water": "border-[#8A8F6B]/60 text-[#B4B98C]",
  "treated water": "border-[#59a96a]/60 text-signal-ok",
  "hot water": "border-[#e47735]/60 text-signal-high",
  chemical: "border-[#d6a348]/60 text-signal-warn",
};

/** Per-pipe label nudges, in SVG units, so no line number lands on a node box. */
const LABEL_NUDGE: Record<string, [number, number]> = {
  "L-100": [0, -7], "L-101": [0, -7], "L-103": [0, 9],
  "L-102": [0, -7], "L-104": [0, -7], "L-105": [0, 9],
  "L-106": [0, -7], "L-107": [0, -7],
  "L-108": [-16, -22], "L-109": [18, 26],
  "L-110": [0, 13], "L-111": [0, 10],
  "L-112": [17, 0], "L-113": [0, 9],
};

function offsetPair(edges: TTopoEdge[]) {
  // L-108 and L-109 are the same physical leg in opposite directions; nudge one
  // so the recirculation reads as two directions rather than one line.
  const seen = new Map<string, number>();
  const shift = new Map<string, number>();
  for (const e of edges) {
    const key = [e.frm, e.to].sort().join("|");
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    if (n > 0) shift.set(e.tag, n * 14);
  }
  return shift;
}

export default function ProcessFlow() {
  const { projectId } = useApp();
  const { live, byTag, receivedAt, stale } = useLive();
  const [scenario, setScenario] = useState("normal");
  const [runId, setRunId] = useState<string>("");
  const [liveRuns, setLiveRuns] = useState<string[]>([]);
  const [scenarios, setScenarios] = useState<Array<{ id: string; name: string }>>([]);
  const [graph, setGraph] = useState<TTopology | null>(null);
  const [trace, setTrace] = useState<TTrace | null>(null);
  const [report, setReport] = useState<TTopologyReport | null>(null);
  const [tag, setTag] = useState("TK-101");
  const [dir, setDir] = useState<"upstream" | "downstream" | "both">("downstream");
  const [hover, setHover] = useState<TTopoEdge | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!projectId) return;
    simApi.scenarios(projectId).then((r) => setScenarios(r.scenarios)).catch(() => undefined);
    simApi.runs(projectId).then((r) => setLiveRuns(r.live)).catch(() => undefined);
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;
    setBusy(true);
    const rid = runId || undefined;
    Promise.all([
      twinApi.topology(projectId, scenario, rid),
      twinApi.trace(projectId, tag, dir, scenario, rid),
      twinApi.validateTopology(projectId),
    ])
      .then(([g, t, r]) => { setGraph(g); setTrace(t); setReport(r); setError(""); })
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  }, [projectId, scenario, runId, tag, dir]);

  const highlighted = useMemo(() => {
    const set = new Set<string>();
    if (!trace) return set;
    for (const side of [trace.downstream, trace.upstream]) {
      for (const p of side?.pipes ?? []) set.add(p.tag);
    }
    return set;
  }, [trace]);

  const routeNodes = useMemo(() => {
    const set = new Set<string>();
    if (!trace) return set;
    set.add(trace.tag);
    for (const side of [trace.downstream, trace.upstream]) {
      for (const p of side?.pipes ?? []) { set.add(p.frm); set.add(p.to); }
    }
    return set;
  }, [trace]);

  const edges = graph?.graph.edges ?? [];
  const shift = useMemo(() => offsetPair(edges), [edges]);
  // Dim pipes first, live route last — the selected route must sit on top.
  const orderedEdges = useMemo(
    () => [...edges].sort((a, b) =>
      Number(highlighted.has(a.tag)) - Number(highlighted.has(b.tag))),
    [edges, highlighted],
  );
  const tags = useMemo(
    () => (graph?.graph.nodes ?? []).filter((n) => n.kind === "equipment").map((n) => n.tag),
    [graph],
  );

  const routes = useMemo(() => {
    if (!trace) return [];
    const out: Array<{ side: string; route: NonNullable<TTrace["downstream"]>["routes"][number] }> = [];
    if (dir !== "upstream") for (const r of trace.downstream?.routes ?? []) out.push({ side: "downstream", route: r });
    if (dir !== "downstream") for (const r of trace.upstream?.routes ?? []) out.push({ side: "upstream", route: r });
    return out;
  }, [trace, dir]);

  return (
    <div className="p-5 space-y-4">
      <SectionTitle
        title="Process flow tracer"
        subtitle="Walk the declared piping model from any tag. Branches are enumerated as separate routes so a parallel path never renders as a series chain."
      />
      {error && <ErrorBox message={error} />}

      <div className="panel px-4 py-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-2xs">
        <span className="inline-flex items-center gap-1.5">
          <span className={live && !stale ? "live-dot" : "w-2 h-2 rounded-full bg-slate-600"} />
          <span className="font-semibold text-slate-200">{live && !stale ? "LIVE PROCESS VALUES · 1 Hz" : "LIVE VALUES STALE"}</span>
        </span>
        {live ? (
          <>
            <span className="text-slate-400">scan <span className="font-mono text-slate-100">#{live.scan}</span></span>
            <span className="text-slate-400">flow <span className="font-mono text-slate-100">{byTag["FT-101"]?.value_text ?? "—"}</span></span>
            <span className="text-slate-400">level <span className="font-mono text-slate-100">{byTag["LT-101"]?.value_text ?? "—"}</span></span>
            <span className="text-slate-400">pressure <span className="font-mono text-slate-100">{byTag["PT-101"]?.value_text ?? "—"}</span></span>
            <span className="text-slate-400">temp <span className="font-mono text-slate-100">{byTag["TT-101"]?.value_text ?? "—"}</span></span>
            <span className="text-slate-400">filter dP <span className="font-mono text-slate-100">{byTag["DPT-101"]?.value_text ?? "—"}</span></span>
            <span className="ml-auto font-mono text-slate-500">{receivedAt ? `${Math.max(0, Math.round((Date.now() - receivedAt) / 1000))}s ago` : "—"}</span>
          </>
        ) : <span className="text-slate-500">waiting for first scan…</span>}
      </div>

      {/* controls */}
      <div className="panel px-4 py-3 flex flex-wrap items-end gap-3 text-xs">
        <label className="flex flex-col gap-1">
          <span className="label">start tag</span>
          <select className="input w-40" value={tag} onChange={(e) => setTag(e.target.value)}>
            {(tags.length ? tags : ["TK-101"]).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <div className="flex flex-col gap-1">
          <span className="label">direction</span>
          <div className="flex">
            {(["upstream", "downstream", "both"] as const).map((d) => (
              <button key={d}
                className={`btn px-2.5 py-1 text-2xs ${dir === d ? "btn-primary" : ""}`}
                onClick={() => setDir(d)}>{d}</button>
            ))}
          </div>
        </div>
        <label className="flex flex-col gap-1">
          <span className="label">scenario</span>
          <select className="input w-52" value={scenario} onChange={(e) => setScenario(e.target.value)}>
            {(scenarios.length ? scenarios : [{ id: "normal", name: "Normal operation" }]).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="label">condition source</span>
          <select className="input w-52" value={runId} onChange={(e) => setRunId(e.target.value)}>
            <option value="">declared model only</option>
            {liveRuns.map((r) => <option key={r} value={r}>{r} (live)</option>)}
          </select>
        </label>
        <div className="ml-auto text-2xs text-slate-500 self-center">
          {busy ? "tracing…" : graph ? `${graph.graph.counts.edges} pipes · ${graph.graph.counts.nodes} nodes · source: ${graph.source}` : ""}
        </div>
      </div>

      {!graph && !error && <Spinner label="Loading piping model" />}

      {graph && (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">
          {/* map */}
          <Card title="Piping network" right={
            <span className="text-2xs text-slate-500">
              selected route highlighted · click a pipe for its record
            </span>
          }>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
              aria-label="Declared piping network with the selected route highlighted">
              <defs>
                {(Object.keys(STATUS_STROKE) as Array<TPipeStatus | "idle">).map((s) => (
                  <marker key={s} id={`arw-${String(s).replace(" ", "-")}`} viewBox="0 0 10 10"
                    refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z"
                      fill={s === "idle" ? "rgb(var(--ink-500))" : STATUS_STROKE[s as TPipeStatus]} />
                  </marker>
                ))}
              </defs>

              {orderedEdges.map((e) => {
                const a = POS[e.frm], b = POS[e.to];
                if (!a || !b) return null;
                // Recirculation legs share a node pair; nudge one sideways so the
                // two directions read as two lines rather than one.
                const s = shift.get(e.tag) ?? 0;
                const x1 = a[0] + s, x2 = b[0] + s;
                const on = highlighted.has(e.tag);
                const dashed = e.status === "no flow" || e.status === "closed";
                const [nx, ny] = LABEL_NUDGE[e.tag] ?? [0, -6];
                // Off-route pipes go neutral: the trace carries the condition
                // colour, everything else stays out of the way.
                const stroke = on ? STATUS_STROKE[e.status] : "rgb(var(--ink-500))";
                return (
                  <g key={e.tag} onMouseEnter={() => setHover(e)} onMouseLeave={() => setHover(null)}>
                    <line x1={x1} y1={a[1]} x2={x2} y2={b[1]}
                      stroke="transparent" strokeWidth={14} style={{ cursor: "pointer" }} />
                    <line
                      x1={x1} y1={a[1]} x2={x2} y2={b[1]}
                      stroke={stroke}
                      strokeOpacity={on ? 1 : 0.75}
                      strokeWidth={on ? 3 : 1.4}
                      strokeDasharray={dashed ? "5 4" : undefined}
                      strokeLinecap="round"
                      markerEnd={`url(#arw-${on ? e.status.replace(" ", "-") : "idle"})`}
                    />
                    {on && (
                      <circle r={3.2} fill={STATUS_STROKE[e.status]}>
                        <animateMotion dur="2.4s" repeatCount="indefinite"
                          path={`M ${x1} ${a[1]} L ${x2} ${b[1]}`} />
                      </circle>
                    )}
                    <text x={(x1 + x2) / 2 + nx} y={(a[1] + b[1]) / 2 + ny}
                      textAnchor="middle" fontSize={8.5}
                      fill={on ? "rgb(var(--ink-50))" : "rgb(var(--ink-400))"}
                      className="font-mono select-none">
                      {e.tag}
                    </text>
                  </g>
                );
              })}

              {(graph.graph.nodes ?? []).map((n) => {
                const p = POS[n.tag];
                if (!p) return null;
                const boundary = n.kind === "boundary";
                const on = routeNodes.has(n.tag);
                return (
                  <g key={n.tag}>
                    <rect x={p[0] - 34} y={p[1] - 15} width={68} height={30} rx={boundary ? 15 : 4}
                      fill="rgb(var(--surface-1))"
                      stroke={n.tag === tag ? "rgb(var(--accent-500))"
                        : on ? "rgb(var(--ink-400))" : "rgb(var(--ink-600))"}
                      strokeWidth={n.tag === tag ? 2 : 1} />
                    <text x={p[0]} y={p[1] + 3.5} textAnchor="middle" fontSize={9.5}
                      fill={on || boundary ? "rgb(var(--ink-50))" : "rgb(var(--ink-300))"}
                      className="font-mono select-none">
                      {n.tag}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="flex flex-wrap gap-3 mt-2 text-2xs">
              {(Object.keys(STATUS_STROKE) as TPipeStatus[]).map((s) => (
                <span key={s} className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-4 h-[3px] rounded" style={{ background: STATUS_STROKE[s] }} />
                  <span className="text-slate-400">{s}</span>
                </span>
              ))}
              <span className="text-slate-600 ml-auto">vertical positions are layout, not geography</span>
            </div>
          </Card>

          {/* trace panel */}
          <div className="space-y-4">
            <Card title={`Trace from ${trace?.tag ?? tag}`}>
              {trace && (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap gap-1.5">
                    {trace.media.map((m) => (
                      <span key={m} className={`px-1.5 py-0.5 rounded border text-2xs shrink-0 whitespace-nowrap ${MEDIUM_CHIP[m] ?? "border-slate-600 text-slate-300"}`}>{m}</span>
                    ))}
                    {trace.blocked && <span className="shrink-0"><Badge tone="critical">route blocked</Badge></span>}
                    {!trace.blocked && trace.degraded && <span className="shrink-0"><Badge tone="medium">degraded</Badge></span>}
                    {!trace.blocked && !trace.degraded && <span className="shrink-0"><Badge tone="low">clear</Badge></span>}
                  </div>

                  <div>
                    <div className="label mb-1">routes ({routes.length})</div>
                    <div className="space-y-1.5">
                      {routes.map(({ side, route }, i) => (
                        <div key={`${side}-${i}`} className="panel px-2.5 py-2">
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className="text-2xs uppercase tracking-wide text-slate-500">{side}</span>
                            {route.blocked && <Badge tone="critical">blocked</Badge>}
                            {!route.blocked && route.degraded && <Badge tone="medium">degraded</Badge>}
                          </div>
                          <div className="font-mono text-[11px] leading-relaxed text-slate-200 break-words">
                            {route.nodes.join(" → ")}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                            {route.pipes.join(" · ")}
                          </div>
                        </div>
                      ))}
                      {routes.length === 0 && <div className="text-slate-500">No route in this direction.</div>}
                    </div>
                  </div>

                  {trace.downstream && trace.downstream.branches.length > 0 && (
                    <div>
                      <div className="label mb-1">branches</div>
                      {trace.downstream.branches.map((b) => (
                        <div key={b.node} className="text-[11px] text-slate-300 mb-1">
                          <span className="font-mono text-slate-100">{b.node}</span>
                          <span className="text-slate-500"> splits into </span>
                          {b.routes.map((r, i) => (
                            <span key={r.pipe}>
                              {i > 0 && <span className="text-slate-600"> | </span>}
                              <span className="font-mono">{r.pipe}</span>
                              <span className="text-slate-500"> → {r.to}</span>
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <div className="label mb-1">instruments on route — live</div>
                      {trace.instruments.length === 0 ? <span className="text-slate-500 text-[10px]">—</span> : (
                        <div className="space-y-0.5">
                          {trace.instruments.map((t) => {
                            const l = byTag[t];
                            return (
                              <div key={t} className="flex items-baseline gap-1.5 text-[10px]">
                                <span className="font-mono text-slate-300">{t}</span>
                                <span className={`font-mono tabular-nums ${l?.alarm ? "text-signal-trip" : "text-slate-100"}`}>
                                  {l ? l.value_text : "—"}
                                </span>
                                {l?.ma != null && <span className="font-mono text-slate-500">{l.ma.toFixed(2)} mA</span>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="label mb-1">valves on route</div>
                      <div className="font-mono text-[10px] text-slate-300 leading-relaxed break-words">
                        {trace.valves.length ? trace.valves.join(", ") : "—"}
                      </div>
                    </div>
                  </div>

                  {trace.blockers.length > 0 && (
                    <div>
                      <div className="label mb-1">blockers</div>
                      {trace.blockers.map((b) => (
                        <div key={b.pipe} className="text-[11px] mb-1">
                          <span className="font-mono text-slate-100">{b.pipe}</span>{" "}
                          <Badge tone={STATUS_TONE[b.status]}>{b.status}</Badge>
                          <div className="text-slate-400 mt-0.5">{b.notes.join("; ")}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Card>

            {hover && (
              <Card title={`Pipe ${hover.tag}`}>
                <div className="text-xs space-y-1">
                  <div className="text-slate-300">{hover.service}</div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                    <span className="text-slate-500">from / to</span>
                    <span className="font-mono text-slate-200">{hover.frm} → {hover.to}</span>
                    <span className="text-slate-500">medium</span>
                    <span className="text-slate-200">{hover.medium}</span>
                    <span className="text-slate-500">size</span>
                    <span className="text-slate-200">DN{hover.dn} (demonstration)</span>
                    <span className="text-slate-500">status</span>
                    <span><Badge tone={STATUS_TONE[hover.status]}>{hover.status}</Badge></span>
                    <span className="text-slate-500">valves</span>
                    <span className="font-mono text-slate-200">{hover.valves.join(", ") || "—"}</span>
                    <span className="text-slate-500">instruments</span>
                    <span className="font-mono text-slate-200">
                      {hover.instruments.length ? hover.instruments.map((t) => `${t}${byTag[t] ? ` ${byTag[t].value_text}` : ""}`).join(", ") : "—"}
                    </span>
                  </div>
                  {hover.notes.length > 0 && (
                    <div className="text-slate-400 pt-1 border-t border-slate-800">{hover.notes.join("; ")}</div>
                  )}
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* model validation */}
      {report && (
        <Card title="Piping model validation" right={
          <Badge tone={report.result === "PASS" ? "low" : "high"}>{report.result}</Badge>
        }>
          <div className="grid md:grid-cols-3 gap-3 text-xs mb-3">
            {[
              ["pipes", report.pipes],
              ["nodes", report.nodes],
              ["components", report.components.length],
              ["equipment checked", report.checked_equipment],
              ["instruments checked", report.checked_instruments],
              ["model findings", report.model_findings.length],
            ].map(([k, v]) => (
              <div key={String(k)} className="panel px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">{k}</div>
                <div className="text-lg font-bold tabular-nums text-slate-100">{v}</div>
              </div>
            ))}
          </div>

          {report.model_findings.length === 0 ? (
            <p className="text-xs text-signal-ok">
              No defect in the piping table: every endpoint exists, no undeclared cycle,
              no dangling end, one connected component.
            </p>
          ) : (
            <div className="space-y-1">
              {report.model_findings.map((f, i) => (
                <div key={i} className="text-[11px]">
                  <span className="font-mono text-signal-high">{f.code}</span>{" "}
                  <span className="font-mono text-slate-200">{f.tag ?? f.pipe ?? f.pipes?.join("/")}</span>
                  <div className="text-slate-400">{f.detail}</div>
                </div>
              ))}
            </div>
          )}

          {report.register_findings.length > 0 && (
            <details className="mt-3">
              <summary className="text-[11px] text-slate-400 cursor-pointer">
                {report.register_findings.length} register assets carry no process piping (informational)
              </summary>
              <div className="mt-1.5 font-mono text-[10px] text-slate-500 leading-relaxed">
                {report.register_findings.map((f) => f.tag).join(", ")}
              </div>
            </details>
          )}

          <p className="text-2xs text-slate-500 mt-3 leading-relaxed">
            {report.note}
          </p>
        </Card>
      )}
    </div>
  );
}
