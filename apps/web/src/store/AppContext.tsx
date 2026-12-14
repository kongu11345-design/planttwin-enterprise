import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { api } from "../api/client";
import type { DashboardData, Project } from "../types";

export type Theme = "dark" | "light";

interface AppCtx {
  projects: Project[];
  projectId: number | null;
  setProjectId: (id: number) => void;
  dashboard: DashboardData | null;
  loading: boolean;
  error: string;
  refresh: () => void;
  refreshKey: number;
  operator: string;
  setOperator: (name: string) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
}

const Ctx = createContext<AppCtx | null>(null);

function readTheme(): Theme {
  const stored = localStorage.getItem("pt_theme");
  return stored === "light" ? "light" : "dark";   // dark is the default, always
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [operator, setOperator] = useState(() => localStorage.getItem("pt_operator") || "demo.engineer");
  const [theme, setThemeState] = useState<Theme>(readTheme);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  // The theme lives on <html data-theme>, so CSS variables (and every Tailwind
  // colour token built on them) switch together — charts, tables and modals
  // included.
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("pt_theme", theme);
  }, [theme]);

  const setTheme = useCallback((t: Theme) => setThemeState(t), []);
  const toggleTheme = useCallback(() => setThemeState((t) => (t === "dark" ? "light" : "dark")), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.projects()
      .then((ps) => {
        if (!alive) return;
        setProjects(ps);
        const stored = Number(localStorage.getItem("pt_project"));
        const id = ps.find((p) => p.id === stored)?.id ?? ps[0]?.id ?? null;
        setProjectId(id);
        if (id) localStorage.setItem("pt_project", String(id));
        setError("");
      })
      .catch((e) => alive && setError(String(e.message || e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    api.dashboard(projectId)
      .then((d) => alive && setDashboard(d))
      .catch((e) => alive && setError(String(e.message || e)));
    return () => { alive = false; };
  }, [projectId, refreshKey]);

  useEffect(() => { localStorage.setItem("pt_operator", operator); }, [operator]);

  const value = useMemo<AppCtx>(() => ({
    projects, projectId, setProjectId, dashboard, loading, error, refresh, refreshKey,
    operator, setOperator, theme, setTheme, toggleTheme,
  }), [projects, projectId, dashboard, loading, error, refresh, refreshKey, operator, theme, setTheme, toggleTheme]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}
