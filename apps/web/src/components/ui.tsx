import type { ReactNode } from "react";

export function Card({ title, right, children, className = "" }: {
  title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <div className={`panel ${className}`}>
      {(title || right) && (
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-700/60">
          <div className="text-sm font-semibold text-slate-200 truncate">{title}</div>
          {right}
        </div>
      )}
      <div className="p-4">{children}</div>
    </div>
  );
}

export function Metric({ label, value, hint, accent = false }: {
  label: string; value: ReactNode; hint?: string; accent?: boolean;
}) {
  return (
    <div className="panel px-4 py-3">
      <div className="text-[11px] uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`text-2xl font-bold mt-1 tabular-nums ${accent ? "text-accent-400" : "text-slate-100"}`}>{value}</div>
      {hint && <div className="text-[11px] text-slate-500 mt-0.5">{hint}</div>}
    </div>
  );
}

const TONES: Record<string, string> = {
  critical: "bg-signal-trip/15 text-signal-trip border-signal-trip/40",
  high: "bg-signal-high/15 text-signal-high border-signal-high/40",
  medium: "bg-signal-warn/15 text-signal-warn border-signal-warn/40",
  low: "bg-signal-ok/12 text-signal-ok border-signal-ok/40",
  idle: "bg-slate-600/20 text-slate-400 border-slate-600/50",
  slate: "bg-slate-600/20 text-slate-300 border-slate-600/50",
};

export function Badge({ children, tone = "slate" }: { children: ReactNode; tone?: string }) {
  const cls = TONES[tone] ?? TONES.slate;
  return <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] uppercase tracking-wide whitespace-nowrap ${cls}`}>{children}</span>;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <div className="text-sm text-slate-400 animate-pulse">{label}…</div>;
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="panel border-signal-trip/40 bg-signal-trip/5 p-3 text-sm text-signal-trip">{message}</div>;
}

export function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-1">
      <h1 className="text-xl font-bold text-slate-100">{title}</h1>
      {subtitle && <p className="text-sm text-slate-400 mt-0.5 max-w-3xl">{subtitle}</p>}
    </div>
  );
}
