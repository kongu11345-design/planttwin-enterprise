import { api } from "../api/client";
import { useAsync } from "../hooks/useAsync";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, Metric, SectionTitle, Spinner } from "../components/ui";

export default function Revisions() {
  const { projectId } = useApp();
  const rev = useAsync(() => api.revisions(projectId!), [projectId], !!projectId);
  const changes = rev.data?.changes ?? [];
  const counts = changes.reduce<Record<string, number>>((acc, c) => {
    acc[c.change_type] = (acc[c.change_type] ?? 0) + 1; return acc;
  }, {});

  if (rev.loading) return <div className="p-6"><Spinner /></div>;
  if (rev.error) return <div className="p-6"><ErrorBox message={rev.error} /></div>;

  return (
    <div className="p-6 space-y-4">
      <SectionTitle title="Revision comparison workspace"
        subtitle="Revision A vs B computed from real extracted drawing text, not hand-entered diffs." />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Metric label="Total changes" value={changes.length} accent />
        <Metric label="Added" value={counts.added ?? 0} />
        <Metric label="Removed" value={counts.removed ?? 0} />
        <Metric label="Changed" value={(counts.changed_description ?? 0) + (counts.changed_reference ?? 0)} />
      </div>

      <Card title="Side-by-side revision changes">
        <div className="overflow-x-auto">
          <table className="eng-table">
            <thead><tr><th>Type</th><th>Tag</th><th>Field</th><th>Revision A</th><th>Revision B</th><th>3D affected</th></tr></thead>
            <tbody>
              {changes.map((c, i) => (
                <tr key={i}>
                  <td><Badge tone={c.change_type === "removed" ? "high" : c.change_type === "added" ? "low" : "medium"}>{c.change_type.replaceAll("_", " ")}</Badge></td>
                  <td className="font-mono text-cyanx-300">{c.tag}</td>
                  <td className="text-slate-400">{c.field}</td>
                  <td className="text-slate-400 max-w-[240px] truncate" title={c.old_value}>{c.old_value || "—"}</td>
                  <td className="text-slate-200 max-w-[240px] truncate" title={c.new_value}>{c.new_value || "—"}</td>
                  <td>{c.affected_3d ? <Badge tone="low">yes</Badge> : <Badge tone="low">no</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
