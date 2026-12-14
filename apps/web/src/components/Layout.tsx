import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useApp } from "../store/AppContext";

interface NavItem { to: string; label: string; icon: string }

const GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Process",
    items: [
      { to: "/dashboard", label: "Dashboard", icon: "▦" },
      { to: "/plant", label: "3D Plant", icon: "◈" },
      { to: "/simulator", label: "3D Process Simulator", icon: "∿" },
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
  const { dashboard, projectId, projects, setProjectId, operator, theme, toggleTheme } = useApp();
  const loc = useLocation();
  return (
    <div className="flex h-full">
      <aside className="w-64 shrink-0 border-r border-slate-700/70 bg-navy-900 flex flex-col">
        <div className="px-4 py-4 border-b border-slate-700/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded grid place-items-center font-bold text-[#04120a] bg-cyanx-500">P</div>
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
            <span className="live-dot" />
            <span>API live</span>
            <button onClick={toggleTheme} title="Toggle light / dark"
              className="ml-auto px-2 py-0.5 rounded border border-slate-700 text-slate-300 hover:border-cyanx-500 hover:text-cyanx-400 transition-colors">
              {theme === "dark" ? "☾ dark" : "☀ light"}
            </button>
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
            <span className="px-2 py-0.5 rounded border border-signal-warn/40 text-signal-warn">
              SYNTHETIC DEMO DATA
            </span>
            <span className="hidden md:inline text-slate-500 tracking-[0.16em]">DESIGN → BUILD → OPERATE</span>
          </div>
        </header>
        <main className="flex-1 overflow-auto scroll-thin" key={loc.pathname}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
