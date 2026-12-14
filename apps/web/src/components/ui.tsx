import type { ReactNode } from "react";

export function Card({ title, right, children, className = "" }: {
  title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <div className={`panel ${className}`}>
      {(title || right) && (
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-700/60">
          <div className="text-sm font-semibold text-slate-200">{title}</div>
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
      <div className={`text-2xl font-bold mt-1 ${accent ? "text-cyanx-400" : "text-slate-100"}`}>{value}</div>
      {hint && <div className="text-[11px] text-slate-500 mt-0.5">{hint}</div>}
    </div>
  );
}

const SEV_COLORS: Record<string, string> = {
  critical: "bg-red-500/15 text-red-300 border-red-500/40",
  high: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  medium: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  low: "bg-slate-500/15 text-slate-300 border-slate-500/40",
};

export function Badge({ children, tone = "slate" }: { children: ReactNode; tone?: string }) {
  const cls = SEV_COLORS[tone] ?? "bg-cyanx-500/10 text-cyanx-300 border-cyanx-500/30";
  return <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] uppercase tracking-wide ${cls}`}>{children}</span>;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <div className="text-sm text-slate-400 animate-pulse">{label}…</div>;
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="panel border-red-500/40 bg-red-500/4 p-3 text-sm text-red-300">{message}</div>;
}

export function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-4">
      <h1 className="text-xl font-bold text-slate-100">{title}</h1>
      {subtitle && <p className="text-sm text-slate-400 mt-0.5">{subtitle}</p>}
    </div>
  );
}
