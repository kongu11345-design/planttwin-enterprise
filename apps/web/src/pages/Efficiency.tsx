/** Efficiency — specific energy and treatment balance at the operating point.
 *
 * Every number is computed by the process model from flow and pressure. Pump and
 * motor efficiency are stated assumptions, the tariff is an input, and none of it
 * is a plant benchmark: the plant is synthetic.
 *
 * The comparison table is ordered by specific energy but shows duty beside it,
 * because a scenario that starves the plant moves less water and can look cheap
 * per cubic metre while failing to deliver.
 */
import { useEffect, useMemo, useState } from "react";
import {
  twin as twinApi,
  type TEfficiency, type TEnergyRow, type TScenario,
} from "../api/client";
import { sim as simApi } from "../api/client";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, Metric, SectionTitle, Spinner } from "../components/ui";

export default function Efficiency() {
  const { projectId } = useApp();
  const [scenarios, setScenarios] = useState<TScenario[]>([]);
  const [scenario, setScenario] = useState("normal");
  const [data, setData] = useState<TEfficiency | null>(null);
  const [rows, setRows] = useState<TEnergyRow[]>([]);
  const [pumpEff, setPumpEff] = useState(0.68);
  const [tariff, setTariff] = useState(0.18);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!projectId) return;
    simApi.scenarios(projectId).then((r) => setScenarios(r.scenarios)).catch(() => undefined);
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    Promise.all([
      twinApi.efficiency(projectId, { scenario, seconds: 300, pumpEfficiency: pumpEff, tariff }),
      twinApi.efficiencyCompare(projectId, { seconds: 300, pumpEfficiency: pumpEff, tariff }),
    ])
      .then(([e, c]) => { setData(e); setRows(c.rows); setError(""); })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [projectId, scenario, pumpEff, tariff]);

  const maxSpec = useMemo(
    () => Math.max(...rows.map((r) => r.specific_kwh_per_m3), 0.0001),
    [rows],
  );

  const waterfall = useMemo(() => {
    if (!data) return [];
    const e = data.energy;
    return [
      { label: "hydraulic", value: e.hydraulic_kw, note: "Q × ΔP / 36" },
      { label: "shaft", value: e.shaft_kw, note: "hydraulic ÷ pump efficiency" },
      { label: "motor input", value: e.motor_kw, note: "shaft ÷ motor efficiency" },
      { label: "filter penalty", value: e.filter_penalty_kw, note: "dP the header sensor does not see" },
      { label: "total", value: e.total_kw, note: "motor input + filter penalty" },
    ];
  }, [data]);

  return (
    <div className="p-5 space-y-4">
      <SectionTitle
        title="Energy and treatment efficiency"
        subtitle="Specific energy, cost per cubic metre and the treatment balance, all computed from the simulated model. Efficiency and tariff are stated inputs, not measurements."
      />
      {error && <ErrorBox message={error} />}

      {/* inputs */}
      <div className="panel px-4 py-3 flex flex-wrap items-end gap-4 text-xs">
        <label className="flex flex-col gap-1">
          <span className="label">scenario</span>
          <select className="input w-56" value={scenario} onChange={(e) => setScenario(e.target.value)}>
            {(scenarios.length ? scenarios : [{ id: "normal", name: "Normal operation" } as TScenario])
              .map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="label">pump efficiency · {(pumpEff * 100).toFixed(0)} %</span>
          <input type="range" min={0.35} max={0.85} step={0.01} value={pumpEff}
            onChange={(e) => setPumpEff(Number(e.target.value))}
            className="w-48 accent-[rgb(var(--accent-500))]" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="label">tariff · per kWh</span>
          <input type="number" step={0.01} min={0} value={tariff}
            onChange={(e) => setTariff(Number(e.target.value))}
            className="input w-28" />
        </label>
        <span className="ml-auto text-2xs text-slate-500 self-center">
          {loading ? "computing…" : data ? `${data.run_id} · ${data.seconds} s simulated` : ""}
        </span>
      </div>

      {!data && !error && <Spinner label="Running the model" />}

      {data && (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Metric label="Total power" value={`${data.energy.total_kw.toFixed(2)} kW`}
              hint={`${data.energy.motor_kw.toFixed(2)} kW motor + ${data.energy.filter_penalty_kw.toFixed(2)} kW filter`} accent />
            <Metric label="Specific energy" value={`${data.energy.specific_kwh_per_m3.toFixed(3)}`}
              hint="kWh per m³ at this operating point" />
            <Metric label="Cost per m³" value={`${data.energy.cost_per_m3.toFixed(4)} ${data.energy.currency}`}
              hint={`daily ${data.energy.daily_kwh.toFixed(0)} kWh · ${data.energy.daily_cost.toFixed(2)} ${data.energy.currency}`} />
            <Metric label="Duty" value={`${data.treatment.duty_pct.toFixed(0)} %`}
              hint={`${data.operating_point.flow_m3h.toFixed(1)} of ${data.treatment.flow_sp_m3h.toFixed(1)} m³/h setpoint`} />
          </div>

          <div className="grid lg:grid-cols-2 gap-4 items-start">
            <Card title="Power stack">
              <div className="space-y-2">
                {waterfall.map((w) => (
                  <div key={w.label}>
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="text-slate-300">{w.label}</span>
                      <span className="font-mono tabular-nums text-slate-100">{w.value.toFixed(2)} kW</span>
                    </div>
                    <div className="h-1.5 rounded bg-slate-800 mt-1 overflow-hidden">
                      <div className="h-full rounded"
                        style={{
                          width: `${Math.min(100, (w.value / Math.max(0.01, data.energy.total_kw)) * 100)}%`,
                          background: w.label === "total" ? "rgb(var(--accent-500))"
                            : w.label === "filter penalty" ? "rgb(var(--signal-warn))"
                            : "rgb(var(--ink-400))",
                        }} />
                    </div>
                    <div className="text-2xs text-slate-500 mt-0.5">{w.note}</div>
                  </div>
                ))}
              </div>
              <p className="text-2xs text-slate-500 mt-3 leading-relaxed">
                Pump {data.assumptions.pump_efficiency.toFixed(2)} and motor {data.assumptions.motor_efficiency.toFixed(2)}.
                Changing the pump efficiency slider rescales every number on this page — that is the point of stating it.
              </p>
            </Card>

            <Card title="Treatment balance">
              <table className="eng-table">
                <tbody className="text-xs">
                  <tr><td className="text-slate-400">raw intake</td>
                    <td className="text-right font-mono">{data.treatment.inlet_m3h.toFixed(2)} m³/h</td></tr>
                  <tr><td className="text-slate-400">pump draw</td>
                    <td className="text-right font-mono">{data.treatment.process_m3h.toFixed(2)} m³/h</td></tr>
                  <tr><td className="text-slate-400">to distribution</td>
                    <td className="text-right font-mono">{data.treatment.outlet_m3h.toFixed(2)} m³/h</td></tr>
                  <tr><td className="text-slate-400">distribution / process</td>
                    <td className="text-right font-mono">{data.treatment.distribution_ratio_pct.toFixed(1)} %</td></tr>
                  <tr><td className="text-slate-400">tank net</td>
                    <td className="text-right font-mono">{data.treatment.tank_net_m3h.toFixed(2)} m³/h</td></tr>
                  <tr><td className="text-slate-400">level trend</td>
                    <td className="text-right font-mono">{data.treatment.tank_trend_pct_per_h.toFixed(2)} %/h</td></tr>
                  <tr><td className="text-slate-400">dosing ratio</td>
                    <td className="text-right font-mono">{data.treatment.dosing_ratio_l_per_m3.toFixed(4)} L/m³</td></tr>
                  <tr><td className="text-slate-400">outlet temperature band</td>
                    <td className="text-right font-mono">
                      {data.treatment.temperature_band_c[0].toFixed(2)} – {data.treatment.temperature_band_c[1].toFixed(2)} °C
                    </td></tr>
                  <tr><td className="text-slate-400">alarms in run</td>
                    <td className="text-right font-mono">{data.treatment.alarms}</td></tr>
                </tbody>
              </table>
              <p className="text-2xs text-slate-500 mt-2 leading-relaxed">
                {data.treatment.tank_note}. A single "recovery %" would hide this, so the balance is shown as rates.
              </p>
            </Card>
          </div>

          <Card title="Every scenario, ordered by specific energy"
            right={<span className="text-2xs text-slate-500">{rows.length} scenarios · 300 s each</span>}>
            <div className="overflow-auto scroll-thin">
              <table className="eng-table">
                <thead>
                  <tr>
                    <th>scenario</th>
                    <th className="text-right">flow m³/h</th>
                    <th className="text-right">duty %</th>
                    <th className="text-right">kW</th>
                    <th className="text-right">kWh/m³</th>
                    <th className="text-right">vs normal</th>
                    <th className="text-right">cost/m³</th>
                    <th>read</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const over = r.duty_pct < 90;
                    return (
                      <tr key={r.scenario} className={r.scenario === scenario ? "bg-slate-700/30" : ""}>
                        <td className="whitespace-nowrap">
                          <span className="font-medium text-slate-200">{r.name}</span>
                          <span className="text-2xs text-slate-500 ml-1.5 font-mono">{r.scenario}</span>
                        </td>
                        <td className="text-right font-mono tabular-nums">{r.flow_m3h.toFixed(2)}</td>
                        <td className={`text-right font-mono tabular-nums ${over ? "text-signal-trip" : ""}`}>
                          {r.duty_pct.toFixed(1)}
                        </td>
                        <td className="text-right font-mono tabular-nums">{r.total_kw.toFixed(2)}</td>
                        <td className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-16 h-1.5 rounded bg-slate-800 overflow-hidden">
                              <div className="h-full rounded" style={{
                                width: `${Math.min(100, (r.specific_kwh_per_m3 / maxSpec) * 100)}%`,
                                background: over ? "rgb(var(--signal-trip))" : "rgb(var(--accent-500))",
                              }} />
                            </div>
                            <span className="font-mono tabular-nums w-16 text-right">
                              {r.specific_kwh_per_m3.toFixed(4)}
                            </span>
                          </div>
                        </td>
                        <td className={`text-right font-mono tabular-nums ${r.pct_vs_normal > 0 ? "text-signal-high" : "text-slate-400"}`}>
                          {r.pct_vs_normal > 0 ? "+" : ""}{r.pct_vs_normal.toFixed(1)} %
                        </td>
                        <td className="text-right font-mono tabular-nums text-slate-400">
                          {r.cost_per_m3.toFixed(4)}
                        </td>
                        <td className="text-2xs whitespace-nowrap">
                          {over ? <Badge tone="critical">duty not met</Badge> : <Badge tone="low">duty met</Badge>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="panel px-4 py-3 text-2xs text-slate-500 leading-relaxed">
            <strong className="text-slate-300">What this is not.</strong>{" "}
            {data.note} Pump and motor efficiency are assumed values, the tariff is an input, and the
            plant is synthetic — so these figures are useful for comparing scenarios and tuning against
            each other, and are not a claim about any real installation's consumption, savings or carbon.
            Cost per m³ is calculated at the arithmetic daily equivalent of the current operating point
            held for 24 hours; it is not a metered bill.
          </div>
        </>
      )}
    </div>
  );
}
