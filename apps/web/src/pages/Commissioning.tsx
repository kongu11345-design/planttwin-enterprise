/** Commissioning studio: the 13-step workflow, the acceptance suite, the punch
 *  list, and the four field procedures that produce the evidence behind them.
 *
 * Nothing on this page is a pass because a template says pass. Each row is the
 * result of executing a check against the simulation.
 */
import { useCallback, useEffect, useState } from "react";
import {
  twin as twinApi,
  type TAcceptance, type TLoopCheck, type TPump, type TPunch, type TStroke, type TWorkflow,
} from "../api/client";
import type { TInstrument } from "../api/client";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle } from "../components/ui";
import { Bar } from "../components/charts";

const TABS = ["workflow", "fat/sat", "loop check", "stroke", "pump", "punch"] as const;
type Tab = (typeof TABS)[number];

const STATUS_TONE: Record<string, string> = {
  complete: "low", "in progress": "medium", blocked: "critical", ready: "low", open: "high",
  PASS: "low", FAIL: "critical", ADJUST: "medium", "not started": "low",
};

export default function Commissioning() {
  const { projectId } = useApp();
  const [tab, setTab] = useState<Tab>("workflow");
  const [workflow, setWorkflow] = useState<TWorkflow | null>(null);
  const [suite, setSuite] = useState<TAcceptance | null>(null);
  const [punch, setPunch] = useState<{ derived: TPunch[]; stored: TPunch[] } | null>(null);
  const [instruments, setInstruments] = useState<TInstrument[]>([]);
  const [tag, setTag] = useState("FT-101");
  const [loopCheck, setLoopCheck] = useState<TLoopCheck | null>(null);
  const [stroke, setStroke] = useState<TStroke | null>(null);
  const [pump, setPump] = useState<TPump | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    if (!projectId) return;
    setBusy(true); setError("");
    try {
      const [w, s, p, i] = await Promise.all([
        twinApi.workflow(projectId),
        twinApi.acceptance(projectId),
        twinApi.punch(projectId),
        twinApi.instruments(projectId),
      ]);
      setWorkflow(w); setSuite(s); setPunch(p); setInstruments(i.instruments);
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(false); }
  }, [projectId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function loadProcedure(kind: Tab) {
    if (!projectId) return;
    setBusy(true); setError("");
    try {
      if (kind === "loop check") setLoopCheck(await twinApi.loopCheck(projectId, tag));
      if (kind === "stroke") setStroke(await twinApi.stroke(projectId, tag));
      if (kind === "pump") setPump(await twinApi.pump(projectId, tag));
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (tab === "loop check" || tab === "stroke" || tab === "pump") loadProcedure(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, tag]);

  async function runSuite() {
    if (!projectId) return;
    setBusy(true); setError("");
    try {
      const s = await twinApi.runAcceptance(projectId);
      setSuite(s);
      setPunch(await twinApi.punch(projectId));
      setWorkflow(await twinApi.workflow(projectId));
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(false); }
  }

  return (
    <div className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionTitle title="Commissioning studio"
          subtitle="Virtual FAT/SAT: the checks execute against the same model the operator runs. Not a witnessed test." />
        <div className="flex items-center gap-2">
          {workflow && (
            <span className="chip">tool readiness {workflow.tool.score.toFixed(1)} %</span>
          )}
          <Badge tone="medium">SIMULATED FAT</Badge>
        </div>
      </div>
      {error && <ErrorBox message={error} />}

      <div className="flex flex-wrap gap-1">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`btn text-xs capitalize ${tab === t ? "border-accent-500 text-accent-400 bg-accent-500/10" : ""}`}>
            {t}
          </button>
        ))}
        <button className="btn text-xs ml-auto" onClick={loadAll} disabled={busy}>Reload</button>
      </div>

      {tab === "workflow" && workflow && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-4">
          <Card title="Workflow — 13 steps"
            right={<span className="text-2xs text-slate-500">{workflow.steps.filter((s) => s.status === "complete").length}/{workflow.steps.length} complete</span>}>
            <ol className="space-y-1.5">
              {workflow.steps.map((s) => (
                <li key={s.n} className={`rounded border px-3 py-2 ${s.status === "complete"
                  ? "border-accent-500/40 bg-accent-500/6"
                  : s.status === "blocked" ? "border-signal-trip/40 bg-[#e05252]/6"
                    : "border-slate-700/60"}`}>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-2xs text-slate-500 w-5">{s.n}</span>
                    <span className="text-xs font-medium text-slate-100">{s.name}</span>
                    <Badge tone={STATUS_TONE[s.status] ?? "low"}>{s.status}</Badge>
                    <span className="ml-auto text-2xs text-slate-500 truncate max-w-[45%]">{s.detail}</span>
                  </div>
                  <div className="mt-1 pl-7 text-2xs text-slate-400">
                    {s.description}
                    <span className="text-slate-600"> · evidence: {s.evidence_required}</span>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
          <div className="space-y-3">
            <Card title="Readiness">
              <div className="space-y-2">
                <div>
                  <div className="flex justify-between text-2xs mb-1">
                    <span className="text-slate-400">workflow score</span>
                    <span className="font-mono text-slate-100">{workflow.tool.score.toFixed(1)} %</span>
                  </div>
                  <Bar pct={workflow.tool.score} />
                </div>
                <div className="grid grid-cols-2 gap-2 text-2xs">
                  <div className="panel-flat px-2.5 py-2">
                    <div className="text-slate-500">punch open</div>
                    <div className="font-mono text-base text-slate-100">{workflow.tool.punch_open}</div>
                  </div>
                  <div className="panel-flat px-2.5 py-2">
                    <div className="text-slate-500">category A</div>
                    <div className={`font-mono text-base ${workflow.tool.punch_category_a ? "text-signal-trip" : "text-slate-100"}`}>
                      {workflow.tool.punch_category_a}
                    </div>
                  </div>
                </div>
                <div className="text-2xs text-slate-500">
                  The score is computed from how many workflow steps have evidence, not entered by hand.
                  A category A punch item holds the plant at readiness regardless of the percentage.
                </div>
              </div>
            </Card>
            <Card title="What this is not">
              <div className="text-xs text-slate-400 space-y-1.5">
                <p>This is not a witnessed factory acceptance test, not a site acceptance test, and not a
                  record of any real plant.</p>
                <p>It is a virtual commissioning exercise against a first-principles model, built to show
                  what the checks would be and what evidence each one produces.</p>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "fat/sat" && suite && (
        <div className="space-y-3">
          <div className="panel px-4 py-3 flex flex-wrap items-center gap-3">
            <span className={`font-mono text-lg font-bold ${suite.result === "PASS" ? "text-signal-ok" : "text-signal-trip"}`}>
              {suite.result}
            </span>
            <span className="text-xs text-slate-300">{suite.passed} of {suite.total} executed checks passed</span>
            <span className="chip font-mono">executed {new Date(suite.executed_at).toLocaleString()}</span>
            <button className="btn-primary ml-auto" onClick={runSuite} disabled={busy}>Re-run suite</button>
          </div>
          <Card title={suite.suite}>
            <table className="eng-table">
              <thead>
                <tr><th>check</th><th>category</th><th>expected</th><th>actual</th><th>result</th><th>evidence</th></tr>
              </thead>
              <tbody>
                {suite.tests.map((t) => (
                  <tr key={t.name}>
                    <td className="font-medium">{t.name}</td>
                    <td className="text-slate-400">{t.category}</td>
                    <td className="text-slate-400">{t.expected}</td>
                    <td className="font-mono text-2xs">{t.actual}</td>
                    <td><Badge tone={STATUS_TONE[t.status] ?? "low"}>{t.status}</Badge></td>
                    <td className="text-2xs text-slate-500">{t.evidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2 text-2xs text-slate-500">{suite.note}</div>
          </Card>
        </div>
      )}

      {(tab === "loop check" || tab === "stroke" || tab === "pump") && (
        <div className="panel px-4 py-2.5 flex flex-wrap items-end gap-3">
          <label className="text-2xs text-slate-400">
            instrument under test
            <select className="input block mt-0.5 text-xs min-w-[260px]" value={tag} onChange={(e) => setTag(e.target.value)}>
              {instruments.map((i) => <option key={i.tag} value={i.tag}>{i.tag} — {i.name}</option>)}
            </select>
          </label>
          <button className="btn text-xs" onClick={() => loadProcedure(tab)} disabled={busy}>Re-run procedure</button>
        </div>
      )}

      {tab === "loop check" && loopCheck && (
        <Card title={`Loop check lab — ${loopCheck.tag}`}
          right={<span className="text-2xs text-slate-500">{loopCheck.range[0]}–{loopCheck.range[1]} {loopCheck.unit}</span>}>
          <div className="text-xs text-slate-400 mb-2">
            Ten signal faults injected one at a time into a loop check. The observed current and the PV the
            PLC would compute are both given, so the fault can be recognised in the field.
          </div>
          <table className="eng-table">
            <thead>
              <tr><th>fault</th><th>symptom</th><th className="text-right">observed mA</th><th className="text-right">computed PV</th><th>likely cause</th><th>fix</th><th>how it is caught</th></tr>
            </thead>
            <tbody>
              {loopCheck.cases.map((c) => (
                <tr key={c.id}>
                  <td className="font-medium">{c.name}</td>
                  <td className="text-2xs text-slate-300">{c.symptom}</td>
                  <td className="text-right font-mono">{c.observed_ma.toFixed(2)}</td>
                  <td className="text-right font-mono">{c.observed_pv.toFixed(2)}</td>
                  <td className="text-2xs text-slate-400">{c.cause}</td>
                  <td className="text-2xs text-slate-400">{c.fix}</td>
                  <td className="text-2xs text-slate-500">{c.detect}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "stroke" && stroke && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-4">
          <Card title={`Valve stroke test — ${stroke.tag}`}
            right={<Badge tone={STATUS_TONE[stroke.result] ?? "low"}>{stroke.result}</Badge>}>
            <table className="eng-table">
              <thead>
                <tr><th>command %</th><th>direction</th><th className="text-right">feedback %</th><th className="text-right">deviation %</th><th>within ±{stroke.tolerance_pct} %</th></tr>
              </thead>
              <tbody>
                {stroke.rows.map((r, i) => (
                  <tr key={i}>
                    <td className="font-mono">{r.command_pct.toFixed(1)}</td>
                    <td className="capitalize text-2xs text-slate-400">{r.direction}</td>
                    <td className="text-right font-mono">{r.feedback_pct.toFixed(2)}</td>
                    <td className={`text-right font-mono ${r.pass ? "" : "text-signal-trip"}`}>{r.deviation_pct.toFixed(2)}</td>
                    <td>{r.pass ? "yes" : "no"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card title="Positioner model">
            <div className="space-y-1.5 text-2xs">
              <div className="flex justify-between"><span className="text-slate-400">max deviation</span><span className="font-mono text-slate-100">{stroke.max_deviation_pct.toFixed(2)} %</span></div>
              <div className="flex justify-between"><span className="text-slate-400">gain error</span><span className="font-mono text-slate-100">{stroke.gain_error_pct.toFixed(2)} %</span></div>
              <div className="flex justify-between"><span className="text-slate-400">deadband</span><span className="font-mono text-slate-100">{stroke.deadband_pct.toFixed(2)} %</span></div>
              <div className="flex justify-between"><span className="text-slate-400">hysteresis</span><span className="font-mono text-slate-100">{stroke.hysteresis_pct.toFixed(2)} %</span></div>
              <div className="flex justify-between"><span className="text-slate-400">stroke time</span><span className="font-mono text-slate-100">{stroke.travel_time_s.toFixed(1)} s</span></div>
              <p className="text-slate-500 pt-1.5">
                The model applies gain error, a deadband and a direction-dependent hysteresis. Deviation on
                the way up and on the way down is reported separately because that is what separates a
                sticky packing from a miscalibrated positioner.
              </p>
            </div>
          </Card>
        </div>
      )}

      {tab === "pump" && pump && (
        <Card title={`Pump commissioning — ${pump.tag}`}
          right={<Badge tone={STATUS_TONE[pump.result] ?? "low"}>{pump.result}</Badge>}>
          <table className="eng-table">
            <thead><tr><th>check</th><th>expected</th><th>actual</th><th>result</th><th>evidence</th></tr></thead>
            <tbody>
              {pump.results.map((r) => (
                <tr key={r.check}>
                  <td className="font-medium">{r.check}</td>
                  <td className="text-2xs text-slate-400">{r.expected}</td>
                  <td className="text-2xs font-mono">{r.actual}</td>
                  <td><Badge tone={r.pass ? "low" : "critical"}>{r.pass ? "PASS" : "FAIL"}</Badge></td>
                  <td className="text-2xs text-slate-500">{r.evidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "punch" && punch && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Card title="Derived from the last acceptance run">
            {punch.derived.length === 0 && <div className="text-xs text-slate-500">No findings — every check passed.</div>}
            {punch.derived.map((p) => (
              <div key={p.code} className="border-b border-slate-800/70 py-1.5 last:border-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-2xs text-slate-500">{p.code}</span>
                  <Badge tone={p.severity === "A" ? "critical" : "medium"}>cat {p.severity}</Badge>
                  <span className="text-xs text-slate-200">{p.description}</span>
                </div>
                <div className="text-2xs text-slate-500 pl-8">{p.source}</div>
              </div>
            ))}
          </Card>
          <Card title="Recorded punch items">
            {punch.stored.length === 0 && <div className="text-xs text-slate-500">None recorded.</div>}
            {punch.stored.map((p) => (
              <div key={p.id ?? p.code} className="flex items-center gap-2 border-b border-slate-800/70 py-1.5 last:border-0">
                <span className="font-mono text-2xs text-slate-500">{p.code}</span>
                <Badge tone={p.severity === "A" ? "critical" : "medium"}>{p.severity}</Badge>
                <span className="text-xs text-slate-200 flex-1">{p.description}</span>
                <span className="text-2xs text-slate-500">{p.status}</span>
              </div>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
}
