import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { api } from "../api/client";
import type { DashboardData, Project } from "../types";

export type Theme = "dark" | "light";

export const ACCENT_PRESETS = [
  { id: "violet", label: "Ultraviolet", hex: "#8B5CF6" },
  { id: "amber", label: "Signal amber", hex: "#F59E0B" },
  { id: "teal", label: "Ice teal", hex: "#14B8A6" },
  { id: "rose", label: "Hot rose", hex: "#F43F5E" },
  { id: "lime", label: "Acid lime", hex: "#84CC16" },
  { id: "orange", label: "Molten orange", hex: "#F97316" },
] as const;
export const DEFAULT_ACCENT = "#8B5CF6";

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
  accent: string;
  setAccent: (hex: string) => void;
}

const Ctx = createContext<AppCtx | null>(null);

function readTheme(): Theme {
  const stored = localStorage.getItem("pt_theme");
  return stored === "light" ? "light" : "dark";   // dark is the default, always
}

type RGB = [number, number, number];

function parseHex(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

const triplet = (c: RGB) => `${c[0]} ${c[1]} ${c[2]}`;

function readAccent(): string {
  const stored = localStorage.getItem("pt_accent") || "";
  return parseHex(stored) ? normalizeHex(stored) : DEFAULT_ACCENT;
}

function normalizeHex(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  return m ? `#${m[1].toUpperCase()}` : DEFAULT_ACCENT;
}

/** Write one small <style> block with derived dark/light accent ramps.
 *  Inline custom properties cannot differ per theme, so the block carries
 *  both selectors; every Tailwind `accent-*` / `cyanx-*` class reads them. */
function applyAccent(hex: string) {
  const rgb = parseHex(hex) ?? parseHex(DEFAULT_ACCENT)!;
  const white: RGB = [255, 255, 255];
  const black: RGB = [0, 0, 0];
  const dark = {
    300: mix(rgb, white, 0.42),
    400: mix(rgb, white, 0.22),
    500: rgb,
    600: mix(rgb, black, 0.18),
  };
  const light = {
    300: mix(rgb, black, 0.38),
    400: mix(rgb, black, 0.24),
    500: rgb,
    600: mix(rgb, black, 0.16),
  };
  const lum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  const ink = lum > 0.55 ? "12 12 12" : "255 255 255";
  const css =
    `:root, :root[data-theme="dark"] {` +
    `--accent-300:${triplet(dark[300])};--accent-400:${triplet(dark[400])};` +
    `--accent-500:${triplet(dark[500])};--accent-600:${triplet(dark[600])};--accent-ink:${ink};}` +
    `:root[data-theme="light"] {` +
    `--accent-300:${triplet(light[300])};--accent-400:${triplet(light[400])};` +
    `--accent-500:${triplet(light[500])};--accent-600:${triplet(light[600])};--accent-ink:${ink};}`;
  let el = document.getElementById("pt-accent") as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = "pt-accent";
    document.head.appendChild(el);
  }
  el.textContent = css;
  // Mirror for the 3D scene (three.js materials cannot read CSS variables).
  (window as unknown as { __ptAccent?: string }).__ptAccent = normalizeHex(hex);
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
  const [accent, setAccentState] = useState<string>(readAccent);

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

  // Accent colour: persisted hex, any #RRGGBB accepted. The derived ramp is
  // written as CSS variables so charts, buttons, focus rings and the 3D
  // overlay follow the chosen colour everywhere.
  useEffect(() => {
    applyAccent(accent);
    localStorage.setItem("pt_accent", accent);
  }, [accent]);
  const setAccent = useCallback((hex: string) => {
    const rgb = parseHex(hex);
    if (rgb) setAccentState(normalizeHex(hex));
  }, []);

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
    operator, setOperator, theme, setTheme, toggleTheme, accent, setAccent,
  }), [projects, projectId, dashboard, loading, error, refresh, refreshKey, operator, theme, setTheme, toggleTheme, accent, setAccent]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}
