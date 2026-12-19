/** Live plant telemetry - every instrument on the project, refreshed at 1 Hz.
 *
 * Reads the single shared `useLive()` feed (one poller for the whole app).
 * The table shows each instrument's current value, the change against the
 * previous scan, loop current, raw PLC counts, quality and a 24-scan trend so
 * the regular once-per-second update is visible at a glance. A scan log lists
 * the last scans with the number of values that moved on each one.
 *
 * In the standalone GitHub Pages demo the feed comes from the in-browser 1 Hz
 * engine (or the attached FastAPI backend when reachable); in the full app it
 * is always the backend's `/twin/live`.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useLive, qualityLabel } from "../store/LiveContext";
import { Badge, Card, ErrorBox, Metric, SectionTitle, Spinner } from "../components/ui";
import type { TLiveInstrument } from "../api/client";

interface SnapshotMeta { value: number; text: string }
interface DeltaInfo { dv: number; dir: -1 | 0 | 1; changed: boolean }
interface TrackState {
  last: Record<string, SnapshotMeta>;
  delta: Record<string, DeltaInfo>;
  hist: Record<string, number[]>;
  scans: Array<{ scan: number; at: string; changed: number }>;
}

const EMPTY_TRACK: TrackState = { last: {}, delta: {}, hist: {}, scans: [] };
const HIST_LEN = 24;
const SCAN_LOG = 10;

function isDiscrete(row: TLiveInstrument): boolean {
  return row.signal === "24 VDC DI" || row.signal === "24 VDC DO";
}

function decimalsOf(text: string): number {
  const m = /\.(\d+)/.exec(text);
  return m ? Math.min(4, m[1].length) : 0;
}

function Spark({ samples }: { samples: number[] }) {
  if (!samples || samples.length < 2) {
    return <span className="text-[10px] text-slate-600">waiting…</span>;
  }
  const w = 96, h = 22, pad = 2;
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  const span = max - min || 1;
  const xy = samples.map((v, i) => {
    const x = pad + (i / (samples.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return { x, y };
  });
  const pts = xy.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const lastPt = xy[xy.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="recent trend" className="overflow-visible">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.3" className="text-cyanx-400" />
      <circle cx={lastPt.x} cy={lastPt.y} r="1.7" fill="currentColor" className="text-cyanx-300" />
    </svg>
  );
}

function feedLabel(): string {
  const demo = (window as unknown as { __ptDemo?: { backend?: () => string | null } }).__ptDemo;
  if (!demo) return "FastAPI backend";
  const backend = demo.backend?.();
  if (backend) return `FastAPI backend (attached: ${backend.replace(/^https?:\/\//, "")})`;
  return "in-browser 1 Hz engine (captured snapshot + noise)";
}

export default function LiveData() {
  const { live, receivedAt, stale, error } = useLive();
  const [track, setTrack] = useState<TrackState>(EMPTY_TRACK);

  useEffect(() => {
    if (!live) return;
    setTrack((cur) => {
      if (cur.scans[0]?.scan === live.scan) return cur;
      const last: Record<string, SnapshotMeta> = {};
      const delta: Record<string, DeltaInfo> = {};
      const hist: Record<string, number[]> = {};
      let changed = 0;
      for (const row of live.instruments) {
        const prev = cur.last[row.tag];
        const discrete = isDiscrete(row);
        const same = prev ? (discrete ? prev.text === row.value_text : prev.value === row.value) : true;
        const moved = !!prev && !same;
        if (moved) changed += 1;
        const dv = prev && !discrete ? row.value - prev.value : 0;
        delta[row.tag] = {
          dv,
          dir: dv > 1e-12 ? 1 : dv < -1e-12 ? -1 : 0,
          changed: moved,
        };
        last[row.tag] = { value: row.value, text: row.value_text };
        const prevHist = cur.hist[row.tag] ?? [];
        hist[row.tag] = discrete ? prevHist.slice(-HIST_LEN) : [...prevHist, row.value].slice(-HIST_LEN);
      }
      const at = new Date().toTimeString().slice(0, 8);
      const scans = [{ scan: live.scan, at, changed }, ...cur.scans].slice(0, SCAN_LOG);
      return { last, delta, hist, scans };
    });
  }, [live]);

  const rows = useMemo(() => {
    const list = [...(live?.instruments ?? [])];
    list.sort((a, b) => a.zone.localeCompare(b.zone) || a.tag.localeCompare(b.tag));
    return list;
  }, [live]);

  if (error && !live) return <div className="p-6"><ErrorBox message={error} /></div>;
  if (!live) return <div className="p-6"><Spinner label="Connecting to the 1 Hz live scan" /></div>;

  const analogCount = rows.filter((r) => !isDiscrete(r)).length;
  const lastChanged = track.scans[0]?.changed ?? 0;
  const ageS = receivedAt ? Math.max(0, Math.floor((Date.now() - receivedAt) / 1000)) : null;
  const updatedAt = new Date(receivedAt || Date.now()).toTimeString().slice(0, 8);
  const alarmRows = rows.filter((r) => r.alarm).length;

  return (
    <div className="p-6 space-y-5">
      <SectionTitle
        title="Live plant telemetry"
        subtitle={`Every instrument on ${live.instrument_count ? "the project" : "this plant"} - ${rows.length} points - re-read once per second (${live.scan_interval_ms ?? 1000} ms cadence). Values, loop current, raw counts, trends and the scan log all advance on every scan.`}
      />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Metric label="Scan" value={`#${live.scan}`} hint={`1 Hz · ${live.scan_interval_ms ?? 1000} ms interval`} accent />
        <Metric label="Last update" value={ageS != null ? `${ageS}s ago` : "—"} hint={`local clock ${updatedAt}`} />
        <Metric label="Changed last scan" value={`${lastChanged} / ${live.instrument_count}`} hint="values vs previous scan" />
        <Metric label="Instruments" value={live.instrument_count} hint={`${analogCount} analog · ${live.instrument_count - analogCount} discrete`} />
        <Metric label="Active alarms" value={live.active_alarms ?? alarmRows} hint={live.scenario_name || live.scenario} />
        <Metric label="Feed" value="1 Hz" hint={feedLabel()} />
      </div>

      <Card
        title="All instruments - live values"
        right={
          <span className="flex items-center gap-2 text-2xs text-slate-500">
            <span className={stale ? "w-2 h-2 rounded-full bg-slate-600" : "live-dot"} />
            {stale ? "feed stale - retrying" : "live · updates every second"}
          </span>
        }
      >
        {error && <div className="mb-2"><ErrorBox message={error} /></div>}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-slate-500">
                <th className="text-left font-medium pb-1.5 pr-3">Tag</th>
                <th className="text-left font-medium pb-1.5 pr-3">Instrument</th>
                <th className="text-left font-medium pb-1.5 pr-3">Zone</th>
                <th className="text-left font-medium pb-1.5 pr-3">Signal</th>
                <th className="text-right font-medium pb-1.5 pr-3">Value</th>
                <th className="text-right font-medium pb-1.5 pr-3">Change</th>
                <th className="text-right font-medium pb-1.5 pr-3">Loop mA</th>
                <th className="text-right font-medium pb-1.5 pr-3">Raw counts</th>
                <th className="text-left font-medium pb-1.5 pr-3">Quality</th>
                <th className="text-left font-medium pb-1.5">Last {HIST_LEN} scans</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const d = track.delta[row.tag];
                const discrete = isDiscrete(row);
                const dp = decimalsOf(row.value_text);
                const spark = track.hist[row.tag] ?? [];
                return (
                  <tr key={row.tag} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                    <td className="py-1.5 pr-3 font-mono text-slate-200 whitespace-nowrap">{row.tag}</td>
                    <td className="py-1.5 pr-3 text-slate-300 whitespace-nowrap">{row.name}</td>
                    <td className="py-1.5 pr-3 text-slate-500 whitespace-nowrap" title={row.zone}>{row.zone.replace(/^Zone /, "")}</td>
                    <td className="py-1.5 pr-3 font-mono text-2xs text-slate-500 whitespace-nowrap">{row.signal}</td>
                    <td className={`py-1.5 pr-3 text-right font-mono tabular-nums whitespace-nowrap ${row.alarm ? "text-signal-trip" : "text-slate-100"}`}>
                      {row.value_text}
                    </td>
                    <td className="py-1.5 pr-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {discrete ? (
                        <span className="text-slate-500">{d?.changed ? "state changed" : "—"}</span>
                      ) : d && d.changed ? (
                        <span className={d.dir > 0 ? "text-emerald-300" : d.dir < 0 ? "text-orange-300" : "text-slate-400"}>
                          {d.dir > 0 ? "▲" : d.dir < 0 ? "▼" : "·"} {d.dv > 0 ? "+" : ""}{d.dv.toFixed(dp)}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {row.ma != null ? row.ma.toFixed(2) : "local"}
                    </td>
                    <td className="py-1.5 pr-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {row.raw != null ? row.raw : "—"}
                    </td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">
                      <Badge tone={row.alarm ? "critical" : row.quality === "good" ? "low" : row.quality === "local" ? "idle" : "medium"}>
                        {qualityLabel(row.quality)}
                      </Badge>
                    </td>
                    <td className="py-1.5">
                      {discrete ? <span className="text-[10px] text-slate-600">state point</span> : <Spark samples={spark} />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-2xs text-slate-500">
          <span>{live.note || "Values are simulated from the plant state."}</span>
          <Link to="/sensor-health" className="ml-auto text-cyanx-400">Sensor health audit →</Link>
          <Link to="/simulator" className="text-cyanx-400">Open 3D simulator →</Link>
          <Link to="/dashboard" className="text-cyanx-400">Dashboard →</Link>
        </div>
      </Card>

      <Card
        title="Scan log - one scan per second"
        right={<span className="text-2xs text-slate-500">latest first · showing last {SCAN_LOG}</span>}
      >
        {track.scans.length === 0 ? (
          <span className="text-xs text-slate-500">waiting for the first scan…</span>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            {track.scans.map((s, i) => (
              <div key={`${s.scan}-${i}`} className={`rounded border px-2.5 py-1.5 ${i === 0 ? "border-cyanx-500/50 bg-cyanx-500/5" : "border-slate-700/60 bg-navy-800/40"}`}>
                <div className="font-mono text-sm text-cyanx-300">#{s.scan}</div>
                <div className="font-mono text-2xs text-slate-500">{s.at}</div>
                <div className="text-2xs text-slate-400">{s.changed} of {live.instrument_count} values changed</div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
