/** Cause and effect matrix.
 *
 * One row per cause, one column per effect. The cells are the action the
 * program takes — trip, stop, open, alarm — and the matrix is checked for
 * completeness by the acceptance suite rather than by eye.
 */
import { useEffect, useState } from "react";
import { twin as twinApi, type TCauseEffect } from "../api/client";
import { useApp } from "../store/AppContext";
import { Card, ErrorBox, SectionTitle } from "../components/ui";

const CELL_STYLE: Record<string, string> = {
  "": "text-slate-700",
  trip: "bg-[#e05252]/15 text-signal-trip",
  stop: "bg-[#e47735]/15 text-signal-high",
  close: "bg-[#d6a348]/15 text-signal-warn",
  open: "bg-[#59a96a]/15 text-signal-ok",
  alarm: "bg-slate-600/20 text-slate-300",
  start: "bg-[#59a96a]/20 text-signal-ok",
};

export default function CauseEffect() {
  const { projectId } = useApp();
  const [data, setData] = useState<TCauseEffect | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!projectId) return;
    twinApi.causeEffect(projectId).then(setData).catch((e) => setError(String(e)));
  }, [projectId]);

  return (
    <div className="p-5 space-y-4">
      <SectionTitle title="Cause and effect matrix"
        subtitle="What the control program does for each trip cause. Read across a row to see the full response to one event." />
      {error && <ErrorBox message={error} />}

      {data && (
        <>
          <div className="panel px-4 py-2.5 flex flex-wrap gap-4 text-2xs">
            {Object.entries(data.legend).map(([action, meaning]) => (
              <span key={action} className="inline-flex items-center gap-1.5">
                <span className={`px-1.5 py-0.5 rounded font-mono ${CELL_STYLE[action] ?? "bg-slate-700/40 text-slate-300"}`}>{action}</span>
                <span className="text-slate-400">{meaning}</span>
              </span>
            ))}
          </div>

          <Card title={`${data.causes.length} causes × ${data.effects.length} effects`}>
            <div className="overflow-auto scroll-thin">
              <table className="eng-table">
                <thead>
                  <tr>
                    <th className="sticky left-0 bg-navy-800 z-20">cause</th>
                    {data.effects.map((e) => (
                      <th key={e} className="text-center text-2xs whitespace-nowrap">{e}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.cause}>
                      <td className="sticky left-0 bg-navy-900 z-10 font-medium whitespace-nowrap">{r.cause}</td>
                      {data.effects.map((e) => {
                        const v = r.effects[e] ?? "";
                        return (
                          <td key={e} className="text-center">
                            <span className={`inline-block px-1.5 py-0.5 rounded font-mono text-2xs ${CELL_STYLE[v] ?? ""}`}>
                              {v || "·"}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-400">
            <Card title="Why a matrix and not a list">
              <p>A trip list tells you what stops. A matrix tells you everything that moves — which valves
                close, which pump is inhibited, which alarm is raised — so a reviewer can see the whole
                response to a single cause on one line.</p>
            </Card>
            <Card title="How it is checked">
              <p>The acceptance suite walks every row and requires each cause to have at least one effect.
                A cause with nothing against it is an interlock that exists on paper only, and it is
                reported as a punch item rather than quietly passing.</p>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
