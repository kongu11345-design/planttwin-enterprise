/** Document register: every drawing on the project, its completeness, and what
 *  the last revision changed.
 *
 * Completeness is computed from the register — verified tags, mapped equipment,
 * open findings — not typed in.
 */
import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import type { Drawing, Tag } from "../types";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle } from "../components/ui";
import { Bar } from "../components/charts";

export default function Documents() {
  const { projectId } = useApp();
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [revisions, setRevisions] = useState<{ change_count: number; changes: Array<{ change_type: string; tag: string; field: string; old_value: string; new_value: string; affected_3d: boolean }> } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!projectId) return;
    Promise.all([api.drawings(projectId), api.tags(projectId), api.revisions(projectId)])
      .then(([d, t, r]) => { setDrawings(d); setTags(t); setRevisions(r); })
      .catch((e) => setError(String(e)));
  }, [projectId]);

  const perDrawing = useMemo(() => drawings.map((d) => {
    const onDrawing = tags.filter((t) => t.drawing_id === d.id);
    const verified = onDrawing.filter((t) => t.verified).length;
    const mapped = onDrawing.filter((t) => t.equipment_id).length;
    const completeness = onDrawing.length
      ? Math.round((verified / onDrawing.length * 60 + mapped / onDrawing.length * 40))
      : 0;
    return { d, total: onDrawing.length, verified, mapped, completeness };
  }), [drawings, tags]);

  const overall = useMemo(() => {
    const total = tags.length;
    const verified = tags.filter((t) => t.verified).length;
    const mapped = tags.filter((t) => t.equipment_id).length;
    return { total, verified, mapped };
  }, [tags]);

  return (
    <div className="p-5 space-y-4">
      <SectionTitle title="Document register"
        subtitle="Drawings, their revision status and how complete each one is against the tag register." />
      {error && <ErrorBox message={error} />}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="panel px-4 py-3">
          <div className="label">drawings</div>
          <div className="text-2xl font-bold text-slate-100">{drawings.length}</div>
          <div className="text-2xs text-slate-500">{drawings.filter((d) => d.is_synthetic).length} synthetic</div>
        </div>
        <div className="panel px-4 py-3">
          <div className="label">tags on register</div>
          <div className="text-2xl font-bold text-slate-100">{overall.total}</div>
          <div className="text-2xs text-slate-500">{overall.verified} verified</div>
        </div>
        <div className="panel px-4 py-3">
          <div className="label">mapped to equipment</div>
          <div className="text-2xl font-bold text-slate-100">{overall.mapped}</div>
          <div className="text-2xs text-slate-500">
            {overall.total ? Math.round(overall.mapped / overall.total * 100) : 0} % of register
          </div>
        </div>
        <div className="panel px-4 py-3">
          <div className="label">revision changes</div>
          <div className="text-2xl font-bold text-slate-100">{revisions?.change_count ?? 0}</div>
          <div className="text-2xs text-slate-500">last revision impact</div>
        </div>
      </div>

      <Card title="Drawings">
        <table className="eng-table">
          <thead>
            <tr>
              <th>drawing no</th><th>title</th><th>type</th><th>rev</th><th>status</th>
              <th className="text-right">pages</th><th className="text-right">tags</th>
              <th className="text-right">verified</th><th className="text-right">mapped</th>
              <th>completeness</th>
            </tr>
          </thead>
          <tbody>
            {perDrawing.map(({ d, total, verified, mapped, completeness }) => (
              <tr key={d.id}>
                <td className="font-mono font-medium">{d.drawing_no}</td>
                <td>{d.title}</td>
                <td className="text-2xs text-slate-400">{d.document_type}</td>
                <td><span className="chip font-mono">{d.revision}</span></td>
                <td>
                  <Badge tone={d.status === "issued" || d.status === "approved" ? "low" : "medium"}>{d.status}</Badge>
                  {d.is_synthetic && <span className="ml-1 text-2xs text-slate-500">synthetic</span>}
                </td>
                <td className="text-right font-mono">{d.page_count}</td>
                <td className="text-right font-mono">{total}</td>
                <td className="text-right font-mono">{verified}</td>
                <td className="text-right font-mono">{mapped}</td>
                <td className="w-40">
                  <div className="flex items-center gap-2">
                    <Bar pct={completeness} />
                    <span className="font-mono text-2xs text-slate-400 w-8 text-right">{completeness}%</span>
                  </div>
                </td>
              </tr>
            ))}
            {drawings.length === 0 && <tr><td colSpan={10} className="text-slate-500">No drawings on this project.</td></tr>}
          </tbody>
        </table>
        <div className="mt-2 text-2xs text-slate-500">
          Completeness weights verification at 60 % and equipment mapping at 40 %. It describes the
          register in this application — it is not an engineering document control audit.
        </div>
      </Card>

      {revisions && (
        <Card title="Revision impact" right={<span className="text-2xs text-slate-500">{revisions.change_count} changes</span>}>
          <table className="eng-table">
            <thead><tr><th>change</th><th>tag</th><th>field</th><th>old</th><th>new</th><th>3D affected</th></tr></thead>
            <tbody>
              {revisions.changes.map((c, i) => (
                <tr key={i}>
                  <td><span className="chip">{c.change_type}</span></td>
                  <td className="font-mono">{c.tag}</td>
                  <td className="text-slate-400">{c.field}</td>
                  <td className="text-2xs text-slate-400">{c.old_value || "—"}</td>
                  <td className="text-2xs text-signal-warn">{c.new_value || "—"}</td>
                  <td>{c.affected_3d ? <Badge tone="medium">yes</Badge> : <span className="text-2xs text-slate-500">no</span>}</td>
                </tr>
              ))}
              {revisions.changes.length === 0 && <tr><td colSpan={6} className="text-slate-500">No changes recorded.</td></tr>}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
