/** Sensor health: which field devices are out of tolerance, aged past their
 *  nominal service life, or carry a register/document defect.
 *
 *  Every number on this page is synthetic: the as-found error comes from the
 *  same simulated five-point calibration model the Calibration Lab uses, and
 *  the vintage is a deterministic stand-in for an asset register. The page
 *  says so instead of pretending these are real maintenance records.
 */
import { useEffect, useMemo, useState } from "react";
import { twin as twinApi, type TSensorHealth, type TSensorHealthItem } from "../api/client";
import { useApp } from "../store/AppContext";
import { qualityLabel, useLive } from "../store/LiveContext";
import { Badge, Card, ErrorBox, SectionTitle, Spinner } from "../components/ui";

type Filter = "all" | "replace" | "recalibrate" | "plan_replacement" | "ok";

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "all" },
  { id: "replace", label: "replace now" },
  { id: "recalibrate", label: "recalibrate" },
  { id: "plan_replacement", label: "plan replacement" },
  { id: "ok", label: "in tolerance" },
];

const TONE: Record<string, string> = {
  replace: "critical",
  recalibrate: "medium",
  plan_replacement: "high",
  ok: "low",
};

function Tile({ label, value, tone, hint }: { label: string; value: number; tone: string; hint: string }) {
  const color = tone === "critical" ? "text-signal-trip"
    : tone === "medium" ? "text-signal-warn"
      : tone === "high" ? "text-signal-high"
        : tone === "low" ? "text-signal-ok" : "text-slate-100";
  return (
    <div className="panel px-4 py-3">
      <div className="text-[11px] uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`text-2xl font-bold mt-1 tabular-nums ${color}`}>{value}</div>
      <div className="text-[11px] text-slate-500 mt-0.5">{hint}</div>
    </div>
  );
}

export default function SensorHealth() {
  const { projectId } = useApp();
  const { live, byTag, receivedAt, stale } = useLive();
  const [data, setData] = useState<TSensorHealth | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    setData(null);
    setError("");
    twinApi.sensorHealth(projectId)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setSelected((s) => s ?? d.items[0]?.tag ?? null);
      })
      .catch((e) => alive && setError(String((e as Error).message || e)));
    return () => { alive = false; };
  }, [projectId]);

  const shown = useMemo(() => {
    if (!data) return [];
    return filter === "all" ? data.items : data.items.filter((i) => i.status === filter);
  }, [data, filter]);

  const current: TSensorHealthItem | null = useMemo(() => {
    if (!data) return null;
    return data.items.find((i) => i.tag === selected) ?? shown[0] ?? null;
  }, [data, selected, shown]);

  async function raiseWorkOrder(item: TSensorHealthItem) {
    if (!projectId) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await twinApi.createWorkOrder(projectId, {
        title: `${item.status === "replace" ? "Replace" : "Service"} ${item.tag} — ${item.name}`,
        equipment_tag: item.tag,
        priority: item.status === "replace" ? "high" : item.status === "ok" ? "low" : "routine",
        description: `${item.action} ${item.replacement_item}.`,
        source: "sensor-health",
      });
      setMsg(`${res.code} raised for ${item.tag}.`);
    } catch (e) {
      setMsg(String((e as Error).message || e));
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="p-5"><ErrorBox message={error} /></div>;
  if (!data) return <div className="p-5"><Spinner label="Loading sensor audit" /></div>;

  const s = data.summary;
  const replaceItems = data.items.filter((i) => i.status === "replace");
  const recalItems = data.items.filter((i) => i.status === "recalibrate");
  const issueItems = data.items.filter((i) => i.record_issues.length > 0);

  return (
    <div className="p-5 space-y-4">
      <SectionTitle title="Sensor Health & Replacement Audit"
        subtitle="Which instruments are out of tolerance, past simulated service life, or carrying a register defect — and the item to change for each." />

      <div className="panel border-signal-warn/40 bg-signal-warn/5 px-4 py-2.5 text-xs text-signal-warn">
        SIMULATED CONDITION DATA — {data.note}
      </div>

      {/* 1 Hz live readings from the same simulated plant the 3D scene steps */}
      <div className="panel px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-2xs">
        <span className="inline-flex items-center gap-1.5">
          <span className={live && !stale ? "live-dot" : "w-2 h-2 rounded-full bg-slate-600"} />
          <span className="font-semibold text-slate-200">{live && !stale ? "LIVE TELEMETRY" : "TELEMETRY STALE"}</span>
        </span>
        {live ? (
          <>
            <span className="text-slate-400">scan <span className="font-mono text-slate-100">#{live.scan}</span></span>
            <span className="text-slate-400">refreshes <span className="font-mono text-slate-100">{live.scan_interval_ms} ms</span></span>
            <span className="text-slate-400">source <span className="font-mono text-slate-100">{live.source}</span></span>
            <span className="text-slate-400">scenario <span className="font-mono text-slate-100">{live.scenario_name}</span></span>
            <span className="text-slate-400">plant t=<span className="font-mono text-slate-100">{live.sim_time_s.toFixed(0)}s</span></span>
            <span className="text-slate-400">active alarms <span className="font-mono text-slate-100">{live.active_alarms}</span></span>
            <span className="ml-auto font-mono text-slate-500">
              {receivedAt ? `${Math.max(0, Math.round((Date.now() - receivedAt) / 1000))}s ago` : "—"}
            </span>
          </>
        ) : (
          <span className="text-slate-500">{stale ? "live feed unavailable" : "waiting for first scan…"}</span>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Tile label="Replace now" value={s.replace} tone="critical" hint={`error > ${data.replace_ratio}× tolerance`} />
        <Tile label="Recalibrate" value={s.recalibrate} tone="medium" hint="error > tolerance, within 2×" />
        <Tile label="Plan replacement" value={s.plan_replacement} tone="high" hint="in tolerance, aged past life" />
        <Tile label="In tolerance" value={s.ok} tone="low" hint="no action required" />
        <Tile label="Record defects" value={s.with_record_issues} tone="slate" hint={`${s.record_issue_rows} finding rows`} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px] gap-4">
        <div className="space-y-4">
          <Card title={`Items to change now (${replaceItems.length})`}>
            {replaceItems.length === 0 && <div className="text-xs text-slate-500">No device exceeds the replacement threshold.</div>}
            <div className="space-y-2">
              {replaceItems.map((it) => (
                <div key={it.tag} className="flex items-start gap-3 border border-signal-trip/30 bg-signal-trip/5 rounded px-3 py-2">
                  <Badge tone="critical">replace</Badge>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-slate-100">
                      <span className="font-mono text-signal-trip font-semibold">{it.tag}</span> · {it.name}
                    </div>
                    <div className="text-2xs text-slate-400 mt-0.5">{it.replacement_item}</div>
                    <div className="text-2xs text-slate-500 mt-0.5">
                      as-found {it.as_found_error_pct.toFixed(2)} % of span vs ±{it.tolerance_pct.toFixed(2)} % tolerance ({it.error_ratio.toFixed(1)}×) · simulated age {it.age_years} y / {it.service_life_years} y
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card title={`Recalibrate (${recalItems.length})`}>
            <div className="flex flex-wrap gap-1.5">
              {recalItems.map((it) => (
                <button key={it.tag} onClick={() => setSelected(it.tag)}
                  className="chip font-mono hover:border-accent-500/60" title={`${it.as_found_error_pct.toFixed(2)} % vs ±${it.tolerance_pct.toFixed(2)} %`}>
                  {it.tag} <span className="text-slate-500">{it.error_ratio.toFixed(1)}×</span>
                </button>
              ))}
              {recalItems.length === 0 && <span className="text-xs text-slate-500">Nothing in this band.</span>}
            </div>
            <p className="text-2xs text-slate-500 mt-3">
              Zero/span trim should bring these back inside tolerance; record the as-left certificate in the Calibration Lab afterwards.
            </p>
          </Card>

          {issueItems.length > 0 && (
            <Card title={`Register / document defects to fix (${issueItems.length} tags)`}>
              <table className="eng-table">
                <thead><tr><th>tag</th><th>defect</th><th>evidence</th><th>action</th></tr></thead>
                <tbody>
                  {issueItems.flatMap((it) => it.record_issues.map((q) => (
                    <tr key={`${it.tag}-${q.code}`}>
                      <td className="font-mono text-2xs text-accent-400">{it.tag}</td>
                      <td><Badge tone={q.severity === "high" ? "high" : q.severity === "medium" ? "medium" : "low"}>{q.category.replaceAll("_", " ")}</Badge></td>
                      <td className="text-2xs text-slate-400">{q.evidence}</td>
                      <td className="text-2xs text-slate-500">{q.action}</td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </Card>
          )}

          <Card title={`All field devices (${shown.length} shown of ${s.total})`}
            right={
              <div className="flex flex-wrap gap-1">
                {FILTERS.map((f) => (
                  <button key={f.id} onClick={() => setFilter(f.id)}
                    className={`btn-ghost text-2xs ${filter === f.id ? "text-accent-400 border-accent-500/40" : ""}`}>
                    {f.label}
                  </button>
                ))}
              </div>
            }>
            <div className="overflow-x-auto">
              <table className="eng-table">
                <thead>
                  <tr><th>tag</th><th>instrument</th><th>live reading</th><th className="text-right">mA</th><th>kind</th><th>loop / zone</th><th>as-found</th><th>tol</th><th>ratio</th><th>age (sim)</th><th>status</th></tr>
                </thead>
                <tbody>
                  {shown.map((it) => {
                    const l = byTag[it.tag];
                    return (
                    <tr key={it.tag} onClick={() => setSelected(it.tag)}
                      className={`cursor-pointer ${current?.tag === it.tag ? "bg-accent-500/5" : ""}`}>
                      <td className="font-mono text-2xs text-accent-400">{it.tag}</td>
                      <td className="text-xs text-slate-200">{it.name}</td>
                      <td className={`mono-num text-xs ${l?.alarm ? "text-signal-trip" : l?.quality === "under_range" || l?.quality === "over_range" ? "text-signal-warn" : "text-slate-100"}`}>
                        {l ? l.value_text : "—"}
                      </td>
                      <td className="mono-num text-right text-2xs text-slate-400">
                        {l ? (l.ma != null ? l.ma.toFixed(2) : "local") : "—"}
                      </td>
                      <td className="text-2xs text-slate-500">{it.kind}</td>
                      <td className="text-2xs text-slate-400">{it.loop || "—"} · {it.zone.replace(/^Zone \d+ /, "")}</td>
                      <td className="mono-num text-xs">{it.as_found_error_pct.toFixed(2)} %</td>
                      <td className="mono-num text-2xs text-slate-500">±{it.tolerance_pct.toFixed(2)} %</td>
                      <td className={`mono-num text-xs ${it.error_ratio > 1 ? "text-signal-warn" : "text-slate-400"}`}>{it.error_ratio.toFixed(2)}×</td>
                      <td className={`mono-num text-2xs ${it.past_service_life ? "text-signal-high" : "text-slate-400"}`}>{it.age_years} / {it.service_life_years} y</td>
                      <td><Badge tone={TONE[it.status] ?? "slate"}>{it.status_label}</Badge></td>
                    </tr>
                    );
                  })}
                  {shown.length === 0 && <tr><td colSpan={11} className="text-slate-500">Nothing in this filter.</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          {current && (
            <Card title="Selected instrument" right={<Badge tone={TONE[current.status] ?? "slate"}>{current.status_label}</Badge>}>
              <div className="font-mono text-lg font-bold text-accent-400">{current.tag}</div>
              <div className="text-sm text-slate-200">{current.name}</div>
              <div className="text-2xs text-slate-500 mt-0.5">{current.zone} · {current.location}</div>

              <div className="mt-3 space-y-1.5 text-xs">
                {(() => {
                  const l = byTag[current.tag];
                  return (
                    <>
                      <Row k="Live reading" v={l ? `${l.value_text}${l.alarm ? ` · ALARM ${l.alarm_codes.join(",")}` : ""}` : "—"} />
                      <Row k="Loop current" v={l ? (l.ma != null ? `${l.ma.toFixed(2)} mA` : "no current loop (local)") : "—"} />
                      <Row k="Raw PLC count" v={l && l.raw != null ? `${l.raw} · ${l.pct.toFixed(1)} % of range` : "—"} />
                      <Row k="Signal quality" v={l ? `${qualityLabel(l.quality)} · scan #${live?.scan ?? "—"}` : "—"} />
                    </>
                  );
                })()}
                <Row k="Kind" v={`${current.kind} · ${current.variable}`} />
                <Row k="Range" v={`${current.range[0]}–${current.range[1]} ${current.unit}`} />
                <Row k="Signal / channel" v={current.signal + (current.plc_channel ? ` · ${current.plc_channel}` : "")} />
                <Row k="Loop" v={current.loop || "—"} />
                <Row k="As-found error" v={`${current.as_found_error_pct.toFixed(2)} % of span`} />
                <Row k="Tolerance" v={`±${current.tolerance_pct.toFixed(2)} % of span (${current.error_ratio.toFixed(2)}×)`} />
                <Row k="Simulated vintage" v={`${current.simulated_install_year} · ${current.age_years} y / ${current.service_life_years} y life`} />
                <Row k="Certificate" v={current.calibration_certificate} />
              </div>

              <div className="mt-3 border-t border-slate-800 pt-3">
                <div className="label">Action</div>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{current.action}</p>
              </div>

              <div className="mt-3 border-t border-slate-800 pt-3">
                <div className="label">Item to change</div>
                <p className="text-xs text-slate-200 mt-1 font-mono leading-relaxed">{current.replacement_item}</p>
              </div>

              {current.record_issues.length > 0 && (
                <div className="mt-3 border-t border-slate-800 pt-3 space-y-1.5">
                  <div className="label">Register / document defects</div>
                  {current.record_issues.map((q) => (
                    <div key={q.code} className="text-2xs text-slate-400">
                      <span className="font-mono text-signal-warn">{q.code}</span> · {q.evidence}
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-4 flex items-center gap-2">
                <button className="btn text-xs" disabled={busy} onClick={() => raiseWorkOrder(current)}>
                  {busy ? "Raising…" : "Raise work order"}
                </button>
                {msg && <span className="text-2xs text-accent-400">{msg}</span>}
              </div>
            </Card>
          )}

          <Card title="Decision rules">
            <div className="space-y-2 text-xs">
              {Object.entries(data.rules).map(([k, v]) => (
                <div key={k} className="flex gap-2">
                  <span className="w-28 shrink-0"><Badge tone={TONE[k] ?? "slate"}>{k.replaceAll("_", " ")}</Badge></span>
                  <span className="text-slate-400">{v}</span>
                </div>
              ))}
            </div>
            <p className="text-2xs text-slate-500 mt-3">
              Audit year {data.audit_year}. Service life by class (simulated): {Object.entries(data.service_life_years).map(([k, v]) => `${k} ${v} y`).join(", ")}.
              Controllers, pumps and vessels are outside this sensor audit.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-800/60 py-0.5">
      <span className="text-slate-500 shrink-0">{k}</span>
      <span className="text-slate-200 text-right font-mono">{v}</span>
    </div>
  );
}
