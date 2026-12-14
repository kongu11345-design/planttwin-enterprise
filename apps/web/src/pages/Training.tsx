/** Operator training academy: seven levels from plant familiarisation to tuning.
 *
 * Completing a level records progress for the current operator. Nothing here
 * certifies competence — it tracks which exercises the operator has worked
 * through in this twin.
 */
import { useEffect, useState } from "react";
import { twin as twinApi, type TTrainingLevel } from "../api/client";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle } from "../components/ui";
import { Bar } from "../components/charts";

export default function Training() {
  const { projectId, operator } = useApp();
  const [levels, setLevels] = useState<TTrainingLevel[]>([]);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<number | null>(1);

  async function load() {
    if (!projectId) return;
    try { setLevels(await twinApi.training(projectId)); }
    catch (e) { setError(String(e)); }
  }
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [projectId]);

  async function complete(level: number) {
    if (!projectId) return;
    try { await twinApi.completeTraining(projectId, level, 100); await load(); }
    catch (e) { setError(String(e)); }
  }

  const done = levels.filter((l) => l.status === "complete").length;
  const pct = levels.length ? (done / levels.length) * 100 : 0;

  return (
    <div className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionTitle title="Operator training academy"
          subtitle="Seven levels, each with one task the operator performs in the simulator rather than answers on a quiz." />
        <div className="text-2xs text-slate-400 text-right">
          <div>operator <span className="text-slate-100">{operator}</span></div>
          <div>{done} of {levels.length} complete</div>
        </div>
      </div>
      {error && <ErrorBox message={error} />}

      <div className="panel px-4 py-3">
        <div className="flex items-center gap-3">
          <Bar pct={pct} />
          <span className="font-mono text-xs text-slate-300 w-12 text-right">{pct.toFixed(0)} %</span>
        </div>
        <div className="mt-1.5 text-2xs text-slate-500">
          Progress is stored per operator name. It records that the exercise was worked through, not that
          the operator is competent — that is a site assessment, not a web page.
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {levels.map((l) => (
          <Card key={l.level}
            title={`Level ${l.level} — ${l.name}`}
            right={<Badge tone={l.status === "complete" ? "low" : "medium"}>{l.status}</Badge>}>
            <div className="text-xs text-slate-400">{l.focus}</div>
            <div className="mt-2 panel-flat px-2.5 py-2">
              <div className="label mb-1">Task</div>
              <div className="text-xs text-slate-200">{l.task}</div>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <button className="btn text-xs" onClick={() => setOpen(open === l.level ? null : l.level)}>
                {open === l.level ? "hide recipe" : "how to do it in this twin"}
              </button>
              {l.status !== "complete" && (
                <button className="btn-ghost text-2xs ml-auto" onClick={() => complete(l.level)}>
                  mark worked through
                </button>
              )}
              {l.status === "complete" && <span className="ml-auto text-2xs text-signal-ok">score {l.score}</span>}
            </div>
            {open === l.level && <Recipe level={l.level} />}
          </Card>
        ))}
      </div>
    </div>
  );
}

function Recipe({ level }: { level: number }) {
  const steps: Record<number, string[]> = {
    1: [
      "Open 3D Process Simulator and press Start on the normal scenario.",
      "Switch View → Zone view and walk A · Intake through E · Storage.",
      "Name the four process variables and the zone each is controlled in.",
    ],
    2: [
      "Open the P&ID Viewer and pick drawing P&ID-WTP-001 Rev B.",
      "Hover a tag bubble; the extraction panel shows page and bounding box.",
      "Open Registers and find the same tag with its equipment mapping.",
    ],
    3: [
      "In the simulator, put FIC-101 in MAN and set the output to 45 %.",
      "Watch flow settle to a new value; note PV≠SP.",
      "Switch back to AUTO — the output is bumpless, so the valve should not step.",
    ],
    4: [
      "Select the high-level scenario and let it run to the first alarm.",
      "Acknowledge the first out, then read the investigation panel.",
      "Return the level to setpoint with the LIC setpoint and confirm the alarm clears with hysteresis.",
    ],
    5: [
      "Run the PT drift scenario and compare PT-101 with PI-101 (local gauge).",
      "If the process is steady and the transmitter disagrees with the gauge, the transmitter is the fault.",
      "Check DPT-101 and the flow to confirm the process itself has not moved.",
    ],
    6: [
      "Open Commissioning Studio → stroke, and run it on FCV-101.",
      "Explain any deviation above 2 % — deadband, hysteresis or gain error.",
      "Record a calibration certificate in the Calibration lab for the same loop.",
    ],
    7: [
      "Open Control Loops, select FIC-101, and run a step to 62 m³/h.",
      "Read rise time, overshoot and settling; then run A/B and compare.",
      "Save the tuning that meets overshoot < 10 % and settling under 120 s.",
    ],
  };
  return (
    <ol className="mt-2 space-y-1 text-2xs text-slate-300 list-decimal list-inside border-t border-slate-700/60 pt-2">
      {(steps[level] ?? []).map((s) => <li key={s}>{s}</li>)}
    </ol>
  );
}
