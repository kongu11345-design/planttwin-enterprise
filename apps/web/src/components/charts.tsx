/** Chart primitives drawn as plain SVG.
 *
 * No chart library: every trace here is a polyline over numbers the API
 * returned, so there is nothing to theme away and nothing to lazy-load. Colours
 * come from CSS variables, which means the light/dark toggle re-colours every
 * trace without a re-render.
 */
import { useId, useMemo } from "react";

export interface Series {
  label: string;
  values: number[];
  color: string;          // CSS colour, usually `rgb(var(--signal-ok))`
  dashed?: boolean;
  axis?: "left" | "right";
}

interface LineChartProps {
  series: Series[];
  height?: number;
  yLabel?: string;
  y2Label?: string;
  xLabel?: string;
  setpointLine?: { value: number; label: string };
  bands?: Array<{ from: number; to: number; color: string; label?: string }>;
  markers?: Array<{ index: number; label: string; color?: string }>;
  zeroBased?: boolean;
  rightZeroBased?: boolean;
}

const PAD = { l: 52, r: 52, t: 12, b: 26 };
const W = 720;

function niceRange(values: number[], zero: boolean): [number, number] {
  const clean = values.filter((v) => Number.isFinite(v));
  if (!clean.length) return [0, 1];
  let lo = Math.min(...clean);
  let hi = Math.max(...clean);
  if (zero) lo = 0;
  if (hi === lo) { hi = lo + 1; lo = zero ? 0 : lo - 1; }
  const span = hi - lo;
  const pad = span * 0.12;
  return [lo - (zero ? 0 : pad), hi + pad];
}

export function LineChart({
  series, height = 220, yLabel, y2Label, xLabel, setpointLine, bands, markers,
  zeroBased = false, rightZeroBased = false,
}: LineChartProps) {
  const uid = useId().replace(/:/g, "");
  const h = height;
  const innerW = W - PAD.l - PAD.r;
  const innerH = h - PAD.t - PAD.b;

  const left = series.filter((s) => (s.axis ?? "left") === "left");
  const right = series.filter((s) => s.axis === "right");

  const [lMin, lMax] = useMemo(
    () => niceRange(left.flatMap((s) => s.values).concat(setpointLine ? [setpointLine.value] : []), zeroBased),
    [series, setpointLine, zeroBased],
  );
  const [rMin, rMax] = useMemo(
    () => (right.length ? niceRange(right.flatMap((s) => s.values), rightZeroBased) : [0, 1]),
    [series, rightZeroBased],
  );

  const n = Math.max(1, ...series.map((s) => s.values.length));
  const x = (i: number) => PAD.l + (i / Math.max(1, n - 1)) * innerW;
  const yLeft = (v: number) => PAD.t + innerH - ((v - lMin) / (lMax - lMin || 1)) * innerH;
  const yRight = (v: number) => PAD.t + innerH - ((v - rMin) / (rMax - rMin || 1)) * innerH;

  const ticks = 5;
  const leftTicks = Array.from({ length: ticks }, (_, i) => lMin + (i / (ticks - 1)) * (lMax - lMin));
  const rightTicks = Array.from({ length: ticks }, (_, i) => rMin + (i / (ticks - 1)) * (rMax - rMin));

  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="w-full" role="img"
      aria-label={series.map((s) => s.label).join(", ")}>
      <defs>
        <clipPath id={`clip-${uid}`}>
          <rect x={PAD.l} y={PAD.t} width={innerW} height={innerH} />
        </clipPath>
      </defs>

      {bands?.map((b, i) => (
        <rect key={i} x={PAD.l} y={yLeft(Math.max(b.from, b.to))} width={innerW}
          height={Math.abs(yLeft(b.from) - yLeft(b.to))}
          fill={b.color} opacity={0.10} />
      ))}

      {leftTicks.map((v, i) => (
        <g key={i}>
          <line x1={PAD.l} x2={PAD.l + innerW} y1={yLeft(v)} y2={yLeft(v)}
            stroke="rgb(var(--ink-700))" strokeWidth={0.7} opacity={0.8} />
          <text x={PAD.l - 6} y={yLeft(v) + 3} textAnchor="end"
            fontSize={9} fill="rgb(var(--ink-300))" fontFamily="ui-monospace, monospace">
            {v.toFixed(Math.abs(lMax - lMin) < 5 ? 2 : 0)}
          </text>
        </g>
      ))}
      {right.length > 0 && rightTicks.map((v, i) => (
        <text key={i} x={PAD.l + innerW + 6} y={yRight(v) + 3} textAnchor="start"
          fontSize={9} fill="rgb(var(--ink-400))" fontFamily="ui-monospace, monospace">
          {v.toFixed(Math.abs(rMax - rMin) < 5 ? 2 : 0)}
        </text>
      ))}

      {setpointLine && (
        <g>
          <line x1={PAD.l} x2={PAD.l + innerW} y1={yLeft(setpointLine.value)} y2={yLeft(setpointLine.value)}
            stroke="rgb(var(--signal-warn))" strokeWidth={1} strokeDasharray="5 4" opacity={0.85} />
          <text x={PAD.l + 4} y={yLeft(setpointLine.value) - 4} fontSize={9}
            fill="rgb(var(--signal-warn))" fontFamily="ui-monospace, monospace">
            {setpointLine.label}
          </text>
        </g>
      )}

      <g clipPath={`url(#clip-${uid})`}>
        {series.map((s) => {
          const yy = s.axis === "right" ? yRight : yLeft;
          const pts = s.values.map((v, i) => `${x(i).toFixed(2)},${yy(v).toFixed(2)}`).join(" ");
          return (
            <polyline key={s.label} points={pts} fill="none" stroke={s.color}
              strokeWidth={1.6} strokeDasharray={s.dashed ? "4 3" : undefined}
              strokeLinejoin="round" strokeLinecap="round" />
          );
        })}
        {markers?.map((m, i) => (
          <g key={i}>
            <line x1={x(m.index)} x2={x(m.index)} y1={PAD.t} y2={PAD.t + innerH}
              stroke={m.color ?? "rgb(var(--signal-trip))"} strokeWidth={1} opacity={0.5} />
            <text x={x(m.index) + 3} y={PAD.t + 10} fontSize={8}
              fill={m.color ?? "rgb(var(--signal-trip))"} fontFamily="ui-monospace, monospace">
              {m.label}
            </text>
          </g>
        ))}
      </g>

      <line x1={PAD.l} x2={PAD.l + innerW} y1={PAD.t + innerH} y2={PAD.t + innerH}
        stroke="rgb(var(--ink-600))" strokeWidth={1} />

      {/* unit label sits bottom-left, clear of the top tick it used to collide with */}
      {yLabel && <text x={8} y={h - 6} fontSize={9} fill="rgb(var(--ink-400))"
        fontFamily="ui-monospace, monospace">{yLabel}</text>}
      {y2Label && right.length > 0 && (
        /* sits above the first right-hand tick rather than on top of it */
        <text x={W - PAD.r + 4} y={PAD.t - 3} fontSize={9} fill="rgb(var(--ink-400))">{y2Label}</text>
      )}
      {xLabel && (
        <text x={PAD.l + innerW} y={h - 6} fontSize={9} textAnchor="end" fill="rgb(var(--ink-400))">
          {xLabel}
        </text>
      )}
    </svg>
  );
}

export function Sparkline({ values, color = "rgb(var(--accent-500))", height = 28 }: {
  values: number[]; color?: string; height?: number;
}) {
  if (values.length < 2) return <div style={{ height }} />;
  const lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) =>
    `${(i / (values.length - 1)) * 120},${height - 2 - ((v - lo) / span) * (height - 4)}`).join(" ");
  return (
    <svg viewBox={`0 0 120 ${height}`} width="100%" height={height} preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Horizontal bar used for loop output / valve position, drawn from the token
 *  palette so a saturated loop reads red without a special case. */
export function Bar({ pct, color, height = 6 }: { pct: number; color?: string; height?: number }) {
  const v = Math.max(0, Math.min(100, pct));
  return (
    <div className="w-full rounded-sm overflow-hidden bg-slate-700/60" style={{ height }}>
      <div style={{
        width: `${v}%`, height: "100%",
        background: color ?? (v > 95 || v < 2 ? "rgb(var(--signal-trip))"
          : v > 85 ? "rgb(var(--signal-warn))" : "rgb(var(--accent-500))"),
        transition: "width 140ms linear",
      }} />
    </div>
  );
}

export function Legend({ items }: { items: Array<{ label: string; color: string; dashed?: boolean }> }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-2xs text-slate-400">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span style={{
            width: 14, height: 2, background: i.color, display: "inline-block",
            opacity: i.dashed ? 0.6 : 1,
          }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
