import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useApp } from "../store/AppContext";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: "▦" },
  { to: "/plant", label: "3D Plant", icon: "◈" },
  { to: "/pid", label: "P&ID Viewer", icon: "▤" },
  { to: "/registers", label: "Registers", icon: "≡" },
  { to: "/library", label: "Equipment Library", icon: "⛭" },
  { to: "/thread", label: "Digital Thread", icon: "⇄" },
  { to: "/agents", label: "Agent Centre", icon: "◉" },
  { to: "/audit", label: "Audit Centre", icon: "⚑" },
  { to: "/revisions", label: "Revisions", icon: "⎇" },
  { to: "/simulator", label: "Simulator", icon: "∿" },
  { to: "/reports", label: "Reports", icon: "⤓" },
  { to: "/ops", label: "Operations", icon: "◐" },
  { to: "/settings", label: "Settings", icon: "⚙" },
];

export default function Layout() {
  const { dashboard, projectId, projects, setProjectId, operator } = useApp();
  const loc = useLocation();
  return (
    <div className="flex h-full">
      <aside className="w-60 shrink-0 border-r border-slate-800/80 bg-navy-900/60 flex flex-col">
        <div className="px-4 py-4 border-b border-slate-800/80">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded bg-cyanx-500/15 border border-cyanx-500/40 grid place-items-center text-cyanx-400 font-bold">P</div>
            <div>
              <div className="text-sm font-bold text-slate-100 leading-tight">PlantTwin</div>
              <div className="text-[10px] uppercase tracking-widest text-cyanx-400/80">Enterprise</div>
            </div>
          </div>
          <div className="mt-3">
            <select
              value={projectId ?? ""}
              onChange={(e) => setProjectId(Number(e.target.value))}
              className="w-full bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-200"
            >
              {projects.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
              {!projects.length && <option>no projects</option>}
            </select>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto scroll-thin py-2">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to}
              className={({ isActive }) => `flex items-center gap-2.5 px-4 py-2 text-[13px] border-l-2 ${
                isActive ? "border-cyanx-500 bg-cyanx-500/10 text-cyanx-300" : "border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"}`}>
              <span className="w-4 text-center opacity-80">{n.icon}</span>{n.label}
            </NavLink>
          ))}
        </nav>
        <div className="px-4 py-3 border-t border-slate-800/80 text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> API live</div>
          <div className="mt-1 truncate">operator: {operator}</div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-12 shrink-0 border-b border-slate-800/80 bg-navy-900/50 flex items-center justify-between px-5">
          <div className="text-xs text-slate-500">
            <span className="text-slate-300">{dashboard?.project.code ?? "—"}</span>
            <span className="mx-2">/</span>
            <span>{dashboard?.project.name ?? "Industrial Water Treatment Demonstration Plant"}</span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="px-2 py-0.5 rounded border border-amber-500/40 text-amber-300">SYNTHETIC DEMO DATA</span>
            <span className="hidden md:inline">DESIGN → BUILD → OPERATE</span>
          </div>
        </header>
        <main className="flex-1 overflow-auto scroll-thin" key={loc.pathname}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
