/** Equipment library: 22 device types, each identified directly beneath its
 *  picture, with a full "understand the instrument" panel on selection.
 *
 * The picture is an illustration drawn for this project. The identification is
 * underneath it because a photograph without a name, a tag convention and a
 * function is decoration, not engineering.
 */
import { useEffect, useMemo, useState } from "react";
import { twin as twinApi, type TLibraryType } from "../api/client";
import { useApp } from "../store/AppContext";
import { Badge, Card, ErrorBox, SectionTitle } from "../components/ui";
import { InstrumentArt } from "../components/instrumentArt";

const CATEGORY_ORDER = [
  "Local indication", "Sensor", "Transmitter", "Switch", "Final element",
  "Actuator", "Accessory", "Rotating equipment", "Control system",
];

const DISTINCTIONS = [
  { kind: "Gauge", rule: "Displays a value. No output, no channel, cannot feed a controller.", test: "Is there a wire leaving it? If not, it is a gauge." },
  { kind: "Sensor", rule: "The passive element that responds to the process.", test: "An RTD is a sensor; a transmitter is what makes its signal usable." },
  { kind: "Transmitter", rule: "Converts the sensor into a standard signal — usually 4–20 mA.", test: "Look for a range and a loop current on the datasheet." },
  { kind: "Switch", rule: "Two states only, at a fixed point. Not a measurement.", test: "A level switch trips; a level transmitter reads." },
  { kind: "Controller", rule: "Decides. Compares PV with SP and computes a CO.", test: "It has a setpoint you can change; a transmitter does not." },
  { kind: "Final element / valve", rule: "Acts. Converts the CO into flow or pressure.", test: "It moves when the controller output moves — it measures nothing." },
];

export default function EquipmentLibrary() {
  const { projectId } = useApp();
  const [types, setTypes] = useState<TLibraryType[]>([]);
  const [rule, setRule] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [category, setCategory] = useState<string>("all");
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!projectId) return;
    twinApi.library(projectId)
      .then((r) => { setTypes(r.types); setRule(r.rule); setSelected(r.types[0]?.id ?? null); })
      .catch((e) => setError(String(e)));
  }, [projectId]);

  const filtered = useMemo(() => types.filter((t) =>
    (category === "all" || t.category === category) &&
    (q === "" || `${t.name} ${t.short} ${t.tag_prefix} ${t.maker} ${t.category}`.toLowerCase().includes(q.toLowerCase()))
  ), [types, category, q]);

  const active = types.find((t) => t.id === selected) ?? null;
  const categories = CATEGORY_ORDER.filter((c) => types.some((t) => t.category === c));

  return (
    <div className="p-5 space-y-4">
      <SectionTitle title="Equipment library"
        subtitle="22 device types used on this plant. Every picture carries its identification beneath it, and every unverified model is labelled illustrative." />
      {error && <ErrorBox message={error} />}

      <div className="panel px-4 py-2.5 flex flex-wrap items-center gap-2">
        <input className="input text-xs w-64" placeholder="search name, tag, maker…"
          value={q} onChange={(e) => setQ(e.target.value)} />
        <button className={`btn-ghost text-2xs ${category === "all" ? "text-accent-400 border-accent-500/40" : ""}`}
          onClick={() => setCategory("all")}>all {types.length}</button>
        {categories.map((c) => (
          <button key={c} className={`btn-ghost text-2xs ${category === c ? "text-accent-400 border-accent-500/40" : ""}`}
            onClick={() => setCategory(c)}>{c} {types.filter((t) => t.category === c).length}</button>
        ))}
        <span className="ml-auto text-2xs text-slate-500">
          {filtered.length} shown · {types.filter((t) => t.model_verified).length} verified model
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_420px] gap-4">
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 content-start">
          {filtered.map((t) => (
            <button key={t.id} onClick={() => setSelected(t.id)}
              className={`text-left panel p-2 transition-colors ${selected === t.id
                ? "border-accent-500/60 bg-accent-500/5" : "hover:border-slate-600"}`}>
              <div className="aspect-[4/3]">
                <InstrumentArt id={t.illustration} className="w-full h-full" />
              </div>
              {/* identification, directly beneath the picture */}
              <div className="mt-2">
                <div className="text-xs font-semibold text-slate-100 leading-tight">{t.name}</div>
                <div className="text-2xs text-slate-400 mt-0.5">
                  <span className="font-mono">{t.tag_prefix}</span> · {t.maker}
                </div>
                <div className="text-2xs text-slate-500">{t.model}</div>
                <div className="mt-1 flex items-center gap-1 flex-wrap">
                  <span className="chip">{t.category}</span>
                  {t.model_verified
                    ? <Badge tone="low">verified</Badge>
                    : <span className="text-2xs text-slate-600">illustrative</span>}
                </div>
              </div>
            </button>
          ))}
          {filtered.length === 0 && <div className="text-xs text-slate-500 col-span-3">No type matches this filter.</div>}
        </div>

        <div className="space-y-3">
          {active && <UnderstandPanel t={active} />}
          <Card title="Gauge · transmitter · switch · controller · valve">
            <div className="space-y-2">
              {DISTINCTIONS.map((d) => (
                <div key={d.kind} className="border-b border-slate-800/70 pb-1.5 last:border-0">
                  <div className="text-xs font-semibold text-slate-100">{d.kind}</div>
                  <div className="text-2xs text-slate-300">{d.rule}</div>
                  <div className="text-2xs text-slate-500 italic">{d.test}</div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <div className="panel-flat px-4 py-2.5 text-2xs text-slate-500">{rule}</div>
    </div>
  );
}

/** The 18-field identification panel. Eighteen because the questions an
 *  engineer asks about a device on a drawing are about eighteen: what is it,
 *  who makes it, what does it do, how does it signal, where does it sit, and
 *  how do I tell it apart from the thing next to it. */
function UnderstandPanel({ t }: { t: TLibraryType }) {
  const fields: Array<[string, string]> = [
    ["1 · Device name", t.name],
    ["2 · Short name", t.short],
    ["3 · Tag convention", t.tag_prefix],
    ["4 · Category", t.category],
    ["5 · Manufacturer", t.maker],
    ["6 · Model reference", t.model],
    ["7 · Model status", t.model_verified ? "verified — the reference matches a real product family" : "illustrative — a representative product family, not a datasheet match"],
    ["8 · Function", t.function],
    ["9 · Purpose in this plant", t.purpose],
    ["10 · Measured variable", t.measures],
    ["11 · Signal / interface", t.signal],
    ["12 · Typical location", t.location],
    ["13 · 3D model", t.model_3d],
    ["14 · How to tell it apart", t.distinction],
    ["15 · Installed tags here", t.tags.length ? t.tags.join(", ") : "none on this project"],
    ["16 · Library id", t.id],
    ["17 · Manufacturer links", t.links.map((l) => l.label).join(", ") || "none"],
    ["18 · Image provenance", t.image_note],
  ];
  return (
    <Card title="Understand the instrument"
      right={<Badge tone={t.model_verified ? "low" : "medium"}>{t.model_verified ? "verified" : "illustrative"}</Badge>}>
      <div className="mb-2 aspect-[16/9]">
        <InstrumentArt id={t.illustration} className="w-full h-full" />
      </div>
      <div className="text-xs font-semibold text-slate-100">{t.name}</div>
      <div className="text-2xs text-slate-500 mb-2">{t.tag_prefix} · {t.maker}</div>
      <div className="space-y-1 max-h-[520px] overflow-auto scroll-thin pr-1">
        {fields.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[128px_minmax(0,1fr)] gap-2 border-b border-slate-800/60 py-1 last:border-0">
            <span className="text-2xs text-slate-500">{label}</span>
            <span className="text-2xs text-slate-200">{value}</span>
          </div>
        ))}
      </div>
      {t.links.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {t.links.map((l) => (
            <a key={l.url} href={l.url} target="_blank" rel="noreferrer noopener"
              className="btn-ghost text-2xs">{l.label} ↗</a>
          ))}
        </div>
      )}
    </Card>
  );
}
