/** Calibration lab: five-point as-found and as-left checks with a certificate.
 *
 * The deviation at each point is computed from the instrument's own range and
 * the error model in the twin, then compared against the stated tolerance. A
 * failed point produces ADJUST on as-found and PASS on as-left — the standard
 * loop, in that order.
 */
import { useEffect, useState } from "react";
import { twin as twinApi, type TCalibration, type TInstrument } from "../api/client";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle } from "../components/ui";
import { LineChart, Legend } from "../components/charts";

const TONE: Record<string, string> = { PASS: "low", FAIL: "critical", ADJUST: "medium" };

export default function Calibration() {
  const { projectId } = useApp();
  const [tags, setTags] = useState<TInstrument[]>([]);
  const [tag, setTag] = useState("PT-101");
  const [phase, setPhase] = useState<"as-found" | "as-left">("as-found");
  const [data, setData] = useState<TCalibration | null>(null);
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    if (!projectId) return;
    twinApi.instruments(projectId).then((r) => setTags(r.instruments)).catch((e) => setError(String(e)));
    twinApi.calibrationRecords(projectId).then(setRecords).catch(() => setRecords([]));
  }, [projectId]);

  useEffect(() => {
    if (!projectId || !tag) return;
    setSaved("");
    twinApi.calibration(projectId, tag, phase).then(setData).catch((e) => setError(String(e)));
  }, [projectId, tag, phase]);

  async function record() {
    if (!projectId) return;
    try {
      const r = await twinApi.recordCalibration(projectId, tag, phase);
      setSaved(r.certificate);
      setRecords(await twinApi.calibrationRecords(projectId));
    } catch (e) { setError(String((e as Error).message)); }
  }

  return (
    <div className="p-5 space-y-4">
      <SectionTitle title="Calibration lab"
        subtitle="Five-point check at 0 / 25 / 50 / 75 / 100 % of span. Deviation is reported as a percentage of span, which is the unit a tolerance is written in." />
      {error && <ErrorBox message={error} />}

      <div className="panel px-4 py-2.5 flex flex-wrap items-end gap-3">
        <label className="text-2xs text-slate-400">
          instrument
          <select className="input block mt-0.5 text-xs min-w-[280px]" value={tag} onChange={(e) => setTag(e.target.value)}>
            {tags.map((t) => <option key={t.tag} value={t.tag}>{t.tag} — {t.name}</option>)}
          </select>
        </label>
        <label className="text-2xs text-slate-400">
          phase
          <select className="input block mt-0.5 text-xs" value={phase} onChange={(e) => setPhase(e.target.value as "as-found" | "as-left")}>
            <option value="as-found">as found</option>
            <option value="as-left">as left</option>
          </select>
        </label>
        <button className="btn text-xs" onClick={record} disabled={!data}>Record certificate</button>
        {saved && <span className="chip font-mono text-signal-ok">recorded {saved}</span>}
        <div className="ml-auto text-2xs text-slate-500">
          A certificate records the check; it is not an accredited calibration.
        </div>
      </div>

      {data && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4">
          <div className="space-y-3">
            <Card title={`${data.tag} — ${data.name}`}
              right={<Badge tone={TONE[data.result] ?? "low"}>{data.result}</Badge>}>
              <table className="eng-table">
                <thead>
                  <tr><th className="text-right">input %</th><th className="text-right">applied ({data.unit})</th>
                    <th className="text-right">indicated ({data.unit})</th><th className="text-right">error % span</th>
                    <th className="text-right">tolerance %</th><th>result</th></tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.input_pct}>
                      <td className="text-right font-mono">{r.input_pct}</td>
                      <td className="text-right font-mono">{r.applied.toFixed(2)}</td>
                      <td className="text-right font-mono">{r.indicated.toFixed(2)}</td>
                      <td className={`text-right font-mono ${r.pass ? "" : "text-signal-trip"}`}>{r.error_pct_span.toFixed(3)}</td>
                      <td className="text-right font-mono text-slate-500">±{r.tolerance_pct.toFixed(2)}</td>
                      <td><Badge tone={r.pass ? "low" : "critical"}>{r.pass ? "PASS" : "OUT"}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-2xs">
                <span className="text-slate-400">max error <span className="font-mono text-slate-100">{data.max_error_pct_span.toFixed(3)} % span</span></span>
                <span className="text-slate-400">tolerance <span className="font-mono text-slate-100">±{data.tolerance_pct_span.toFixed(2)} %</span></span>
                <span className="text-slate-400">range <span className="font-mono text-slate-100">{data.range[0]}–{data.range[1]} {data.unit}</span></span>
              </div>
              <div className="mt-1.5 text-2xs text-slate-500">{data.note}</div>
            </Card>

            <Card title="Deviation across the span">
              <LineChart height={190}
                yLabel="error % of span"
                xLabel="input %"
                zeroBased={false}
                series={[
                  { label: "as measured", values: data.rows.map((r) => r.error_pct_span), color: "rgb(var(--signal-warn))" },
                  { label: "tolerance", values: data.rows.map((r) => r.tolerance_pct), color: "rgb(var(--signal-trip))", dashed: true },
                  { label: "tolerance (negative)", values: data.rows.map((r) => -r.tolerance_pct), color: "rgb(var(--signal-trip))", dashed: true },
                ]} />
              <Legend items={[
                { label: "error % span", color: "rgb(var(--signal-warn))" },
                { label: "± tolerance", color: "rgb(var(--signal-trip))", dashed: true },
              ]} />
            </Card>
          </div>

          <div className="space-y-3">
            <Card title="Certificate">
              <div className="space-y-1.5 text-2xs font-mono">
                <div className="flex justify-between"><span className="text-slate-400">certificate</span><span className="text-slate-100">{data.certificate}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">tag</span><span className="text-slate-100">{data.tag}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">phase</span><span className="text-slate-100">{data.phase}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">result</span><span className={data.result === "PASS" ? "text-signal-ok" : "text-signal-warn"}>{data.result}</span></div>
              </div>
              <div className="mt-2 text-2xs text-slate-500">
                An as-found failure followed by an as-left pass is the normal outcome of a routine
                calibration: the instrument was drifting, it was trimmed, and it now reads within tolerance.
              </div>
            </Card>

            <Card title="Recorded certificates">
              {records.length === 0 && <div className="text-xs text-slate-500">None recorded on this project yet.</div>}
              <div className="space-y-1">
                {records.map((r, i) => (
                  <div key={i} className="flex items-center gap-2 text-2xs border-b border-slate-800/70 py-1 last:border-0">
                    <span className="font-mono text-slate-300">{String(r.certificate)}</span>
                    <span className="font-mono text-slate-500">{String(r.tag)}</span>
                    <span className="text-slate-500">{String(r.phase)}</span>
                    <span className="ml-auto font-mono">{Number(r.max_error_pct).toFixed(3)} %</span>
                    <Badge tone={TONE[String(r.result)] ?? "low"}>{String(r.result)}</Badge>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
