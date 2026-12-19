import { NavLink, Outlet, useLocation } from "react-router-dom";
import { ACCENT_PRESETS, useApp } from "../store/AppContext";
import { useLive } from "../store/LiveContext";
import ErrorBoundary from "./ErrorBoundary";

interface NavItem { to: string; label: string; icon: string }

const GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Process",
    items: [
      { to: "/dashboard", label: "Dashboard", icon: "▦" },
      { to: "/plant", label: "3D Plant", icon: "◈" },
      { to: "/simulator", label: "3D Process Simulator", icon: "∿" },
      { to: "/flow", label: "Process Flow Tracer", icon: "⇢" },
      { to: "/replay", label: "Replay", icon: "⏵" },
      { to: "/efficiency", label: "Efficiency", icon: "◍" },
      { to: "/loops", label: "Control Loops", icon: "⟳" },
      { to: "/alarms", label: "Alarm Investigation", icon: "⚑" },
    ],
  },
  {
    title: "Engineering",
    items: [
      { to: "/pid", label: "P&ID Viewer", icon: "▤" },
      { to: "/registers", label: "Registers", icon: "≡" },
      { to: "/library", label: "Equipment Library", icon: "⛭" },
      { to: "/thread", label: "Digital Thread", icon: "⇄" },
      { to: "/revisions", label: "Revisions", icon: "⎇" },
      { to: "/documents", label: "Document Register", icon: "▥" },
    ],
  },
  {
    title: "Commissioning",
    items: [
      { to: "/commissioning", label: "Commissioning Studio", icon: "⌁" },
      { to: "/plc", label: "Virtual PLC", icon: "▣" },
      { to: "/calibration", label: "Calibration Lab", icon: "◎" },
      { to: "/sensor-health", label: "Sensor Health", icon: "♥" },
      { to: "/cause-effect", label: "Cause & Effect", icon: "⊞" },
    ],
  },
  {
    title: "Operations",
    items: [
      { to: "/agents", label: "Agent Centre", icon: "◉" },
      { to: "/audit", label: "Audit Centre", icon: "⚑" },
      { to: "/maintenance", label: "Maintenance", icon: "✚" },
      { to: "/training", label: "Training Academy", icon: "▤" },
      { to: "/reports", label: "Reports", icon: "⤓" },
      { to: "/ops", label: "Operations", icon: "◐" },
      { to: "/settings", label: "Settings", icon: "⚙" },
    ],
  },
];

export default function Layout() {
  const { dashboard, projectId, projects, setProjectId, operator, theme, setTheme, accent, setAccent } = useApp();
  const { live, receivedAt, stale } = useLive();
  const loc = useLocation();
  const liveAge = receivedAt ? Math.max(0, Math.round((Date.now() - receivedAt) / 1000)) : null;
  const liveOk = !!live && !stale;
  return (
    <div className="flex h-full">
      <aside className="w-64 shrink-0 border-r border-slate-700/70 bg-navy-900 flex flex-col">
        <div className="px-4 py-4 border-b border-slate-700/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded grid place-items-center font-bold text-accent-ink bg-cyanx-500">P</div>
            <div>
              <div className="text-sm font-bold text-slate-50 leading-tight tracking-tight">PlantTwin</div>
              <div className="text-2xs uppercase tracking-[0.18em] text-cyanx-400">Digital twin 3.0</div>
            </div>
          </div>
          <div className="mt-3">
            <select
              value={projectId ?? ""}
              onChange={(e) => setProjectId(Number(e.target.value))}
              className="w-full bg-navy-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyanx-500"
            >
              {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
              {!projects.length && <option>no projects</option>}
            </select>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto scroll-thin py-2">
          {GROUPS.map((g) => (
            <div key={g.title} className="mb-2">
              <div className="px-4 pt-2 pb-1 text-2xs uppercase tracking-[0.16em] text-slate-500 font-semibold">
                {g.title}
              </div>
              {g.items.map((n) => (
                <NavLink key={n.to} to={n.to}
                  className={({ isActive }) => `flex items-center gap-2.5 px-4 py-[7px] text-[13px] border-l-2 transition-colors ${
                    isActive
                      ? "border-cyanx-500 bg-cyanx-500/10 text-cyanx-400 font-medium"
                      : "border-transparent text-slate-400 hover:text-slate-100 hover:bg-slate-800/50"}`}>
                  <span className="w-4 text-center opacity-80 text-xs">{n.icon}</span>{n.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="px-4 py-3 border-t border-slate-700/70 text-[11px] text-slate-400 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <span className={liveOk ? "live-dot" : "w-2 h-2 rounded-full bg-slate-600"} />
            <span>{liveOk ? "live 1 Hz" : stale ? "live stale" : "connecting"}</span>
            <span className="ml-auto font-mono text-2xs text-slate-500">
              {live ? `scan #${live.scan}` : "—"}
            </span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-2xs text-slate-500">
            <span>{live ? `${live.instrument_count} sensors` : "no scan"}</span>
            <span>·</span>
            <span>{liveAge != null ? `${liveAge}s ago` : "—"}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full border border-slate-600" style={{ background: accent }} />
            <span className="font-mono text-2xs text-slate-500">accent {accent}</span>
          </div>
          <div className="truncate">operator: {operator}</div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-12 shrink-0 border-b border-slate-700/70 bg-navy-900 flex items-center justify-between px-5">
          <div className="text-xs text-slate-400">
            <span className="text-slate-200 font-medium">{dashboard?.project.code ?? "—"}</span>
            <span className="mx-2 text-slate-600">/</span>
            <span>{dashboard?.project.name ?? "Industrial Water Treatment Demonstration Plant"}</span>
          </div>
          <div className="flex items-center gap-3 text-2xs">
            {/* Accent presets — a full custom picker lives in Settings. Clicking a
                swatch rewrites the accent CSS ramp and persists the hex. */}
            <div className="hidden sm:flex items-center gap-1 rounded border border-slate-700 px-1.5 py-1"
              role="group" aria-label="Accent colour">
              {ACCENT_PRESETS.map((p) => (
                <button key={p.id} type="button" onClick={() => setAccent(p.hex)}
                  aria-label={`Accent ${p.label}`} aria-pressed={accent.toUpperCase() === p.hex}
                  title={`Accent: ${p.label} ${p.hex}`}
                  className={`w-3.5 h-3.5 rounded-full border transition-transform ${
                    accent.toUpperCase() === p.hex
                      ? "border-slate-100 scale-110"
                      : "border-transparent opacity-70 hover:opacity-100"}`}
                  style={{ background: p.hex }} />
              ))}
            </div>
            {/* Colour mode. Two explicit states rather than one button whose label
                could be read as either the current mode or the target. */}
            <div className="flex items-center rounded border border-slate-700 overflow-hidden"
              role="group" aria-label="Colour mode">
              <button type="button" onClick={() => setTheme("dark")} aria-pressed={theme === "dark"}
                title="Dark mode"
                className={`px-2.5 py-1 transition-colors ${theme === "dark"
                  ? "bg-slate-600 text-slate-50 font-medium"
                  : "text-slate-400 hover:text-slate-200"}`}>
                ☾ dark
              </button>
              <button type="button" onClick={() => setTheme("light")} aria-pressed={theme === "light"}
                title="Light mode"
                className={`px-2.5 py-1 border-l border-slate-700 transition-colors ${theme === "light"
                  ? "bg-slate-600 text-slate-50 font-medium"
                  : "text-slate-400 hover:text-slate-200"}`}>
                ☀ light
              </button>
            </div>
            <span className={`px-2 py-0.5 rounded border font-mono text-2xs ${
              liveOk ? "border-signal-ok/40 text-signal-ok" : "border-signal-warn/40 text-signal-warn"}`}
              title="Every instrument and transducer is re-read once per second from the simulated plant">
              {live ? `${live.instrument_count} tags · scan #${live.scan} · ${liveAge ?? "—"}s` : "live scan —"}
            </span>
            <span className="px-2 py-0.5 rounded border border-signal-warn/40 text-signal-warn">
              SYNTHETIC DEMO DATA
            </span>
            <span className="hidden md:inline text-slate-500 tracking-[0.16em]">DESIGN → BUILD → OPERATE</span>
          </div>
        </header>
        <main className="flex-1 overflow-auto scroll-thin" key={loc.pathname}>
          {/* keyed on the route so a failed page resets when you navigate away */}
          <ErrorBoundary key={loc.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
