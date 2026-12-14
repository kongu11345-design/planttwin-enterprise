export interface Project {
  id: number;
  code: string;
  name: string;
  description: string;
  plant_type: string;
  created_at: string;
}

export interface DashboardMetrics {
  projects: number;
  drawings: number;
  pages: number;
  extracted_tags: number;
  verified_tags: number;
  uncertain_tags: number;
  equipment_records: number;
  mapping_coverage_pct: number;
  mapped_tags: number;
  audit_findings: number;
  unresolved_findings: number;
  revision_changes: number;
  simulation_events: number;
  agent_runs: number;
  successful_agent_runs: number;
}

export interface DashboardData {
  project: Project;
  metrics: DashboardMetrics;
  data_source: string;
}

export interface Drawing {
  id: number;
  project_id: number;
  drawing_no: string;
  title: string;
  revision: string;
  document_type: string;
  status: string;
  page_count: number;
  is_synthetic: boolean;
  uploaded_by: string;
  created_at: string;
}

export interface Extraction {
  id: number;
  drawing_id: number;
  page_number: number;
  raw_text: string;
  tag: string;
  category: string;
  description: string;
  x0: number; y0: number; x1: number; y1: number;
  ocr_confidence: number;
  ai_confidence: number;
  needs_review: boolean;
  corrected: boolean;
  source_method: string;
}

export interface Tag {
  id: number;
  project_id: number;
  tag: string;
  tag_class: string;
  category: string;
  description: string;
  loop_number: string;
  service: string;
  drawing_id: number | null;
  page_number: number | null;
  bbox: { x0: number; y0: number; x1: number; y1: number } | null;
  equipment_id: number | null;
  manufacturer_product_id: string | null;
  plc_io_ref: string;
  verified: boolean;
  confidence: number;
  source: string;
}

export interface Equipment {
  id: number;
  project_id: number;
  tag: string;
  name: string;
  category: string;
  zone: string;
  model_object_id: string;
  material: string;
  dimensions_note: string;
  manufacturer_product_id: string | null;
  position: { x: number; y: number; z: number } | null;
}

export interface Product {
  id: string;
  brand: string;
  model: string;
  category: string;
  overview: string;
  specs: Record<string, string>;
  product_url: string;
  datasheet_url: string | null;
  image_url: string | null;
  image_is_illustrative: boolean;
  attribution: string;
  verification: string;
}

export interface Finding {
  id: number;
  project_id: number;
  code: string;
  drawing_id: number | null;
  revision: string;
  tag: string;
  issue_category: string;
  severity: string;
  confidence: number;
  page_number: number | null;
  bbox: { x0: number; y0: number; x1: number; y1: number } | null;
  evidence: string;
  explanation: string;
  recommended_action: string;
  assigned_reviewer: string;
  status: string;
  agent: string;
  created_at: string;
  resolution: string;
}

export interface AgentStep {
  agent: string;
  status: string;
  summary: string;
  started: string;
  finished: string;
  findings: number;
  metrics: Record<string, unknown>;
}

export interface AgentRun {
  id: number;
  project_id: number;
  workflow: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  llm_enabled: boolean;
  token_usage: number;
  estimated_cost_usd: number;
  steps: AgentStep[] | null;
  error: string;
}

export interface ThreadNode { kind: string; id: string; label: string; meta: Record<string, unknown>; }
export interface ThreadEdge { source: string; target: string; relation: string; }
export interface ThreadGraph {
  tag: string;
  nodes: ThreadNode[];
  edges: ThreadEdge[];
  coverage: { total: number; mapped: number; pct: number };
}

export interface SimResult {
  scenario: string;
  simulated: boolean;
  note: string;
  series: Array<Record<string, unknown>>;
  final: Record<string, unknown>;
  alarms: Array<{ code: string; message: string; severity: string; equipment: string[]; t: number }>;
  affected_equipment: string[];
}
