import type {
  AgentRun, DashboardData, Drawing, Equipment, Extraction, Finding, Product,
  Project, SimResult, Tag, ThreadGraph,
} from "../types";

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.body instanceof FormData ? {} : {}) },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}${text ? `: ${text.slice(0, 200)}` : ""}`);
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => req<{ status: string; database: string; llm_enabled: boolean; version: string }>("/api/health"),
  projects: () => req<Project[]>("/api/projects"),
  dashboard: (projectId: number) => req<DashboardData>(`/api/projects/${projectId}/dashboard`),
  drawings: (projectId: number) => req<Drawing[]>(`/api/projects/${projectId}/drawings`),
  drawingFileUrl: (drawingId: number) => `${BASE}/api/drawings/${drawingId}/file`,
  drawingPages: (drawingId: number) =>
    req<Array<{ page_number: number; width: number; height: number }>>(`/api/drawings/${drawingId}/pages`),
  pageRenderUrl: (drawingId: number, page: number) => `${BASE}/api/drawings/${drawingId}/pages/${page}/render`,
  extractions: (drawingId: number) => req<Extraction[]>(`/api/drawings/${drawingId}/extractions`),
  correctExtraction: (id: number, payload: { tag?: string; description?: string; actor?: string }) =>
    req<Extraction>(`/api/extractions/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  uploadDrawing: async (projectId: number, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${BASE}/api/projects/${projectId}/drawings`, { method: "POST", body: fd });
    if (!res.ok) throw new Error(await res.text());
    return (await res.json()) as Drawing;
  },
  tags: (projectId: number, q = "") => req<Tag[]>(`/api/projects/${projectId}/tags?q=${encodeURIComponent(q)}`),
  equipment: (projectId: number, q = "") => req<Equipment[]>(`/api/projects/${projectId}/equipment?q=${encodeURIComponent(q)}`),
  catalog: (q = "", category = "") =>
    req<Product[]>(`/api/catalog?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}`),
  thread: (projectId: number, tag: string) => req<ThreadGraph>(`/api/thread/${projectId}/${encodeURIComponent(tag)}`),
  coverage: (projectId: number) => req<{ total_tags: number; mapped: number; coverage_pct: number }>(`/api/thread/${projectId}/coverage`),
  mapTag: (projectId: number, tag: string, equipmentId: number, actor = "web.user") =>
    req<{ ok: boolean; coverage: { pct: number } }>(`/api/thread/map`, {
      method: "POST", body: JSON.stringify({ project_id: projectId, tag, equipment_id: equipmentId, actor }),
    }),
  runAgents: (projectId: number, drawingId?: number) =>
    req<AgentRun>(`/api/projects/${projectId}/agents/run${drawingId ? `?drawing_id=${drawingId}` : ""}`, { method: "POST" }),
  agentRuns: (projectId: number) => req<AgentRun[]>(`/api/projects/${projectId}/agents/runs`),
  findings: (projectId: number) => req<Finding[]>(`/api/projects/${projectId}/findings`),
  updateFinding: (id: number, payload: Partial<Pick<Finding, "status" | "assigned_reviewer" | "resolution">> & { actor?: string }) =>
    req<Finding>(`/api/findings/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  auditLog: (projectId: number, limit = 200) =>
    req<Array<{ id: number; actor: string; action: string; target: string; detail: Record<string, unknown>; created_at: string }>>(
      `/api/projects/${projectId}/audit?limit=${limit}`),
  revisions: (projectId: number) =>
    req<{ change_count: number; changes: Array<{ change_type: string; tag: string; field: string; old_value: string; new_value: string; affected_3d: boolean }> }>(
      `/api/projects/${projectId}/revisions`),
  simulate: (projectId: number, scenario: string, steps = 60) =>
    req<SimResult>(`/api/projects/${projectId}/simulate`, {
      method: "POST", body: JSON.stringify({ scenario, steps, dt_seconds: 1.0 }),
    }),
  simulations: (projectId: number) => req<Array<{ id: number; scenario: string; created_at: string }>>(`/api/projects/${projectId}/simulations`),
  generateReport: (projectId: number, kind: "pdf" | "xlsx" | "pptx") =>
    req<{ kind: string; filename: string; bytes: number; url: string }>(`/api/projects/${projectId}/reports/${kind}`, { method: "POST" }),
  opsMetrics: () => req<{
    application: { requests_total: number; errors_total: number; latency_ms_p50: number; latency_ms_p95: number; latency_ms_max: number; top_paths: [string, number][]; samples: number };
    data: Record<string, number>;
    llm_enabled: boolean;
    note: string;
  }>("/api/ops/metrics"),
};
