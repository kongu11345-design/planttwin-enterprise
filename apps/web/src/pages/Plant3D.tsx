import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useAsync } from "../hooks/useAsync";
import { FALLBACK_PLANT, ZONE_CAMERA, ZONE_COLORS, equipToPlant, type PlantEquip } from "../plant/layout";
import { MATERIAL_LEGEND, materialFor } from "../plant/materials";
import { useApp } from "../store/AppContext";
import { PlantScene, type FocusSpec, type ViewPreset } from "../viewer3d/PlantScene";
import { Badge } from "../components/ui";

export default function Plant3D() {
  const { projectId } = useApp();
  const nav = useNavigate();
  const equip = useAsync(() => api.equipment(projectId!), [projectId], !!projectId);
  const tags = useAsync(() => api.tags(projectId!), [projectId], !!projectId);
  const [selected, setSelected] = useState<string | null>("PT-101");
  const [search, setSearch] = useState("");
  const [labels, setLabels] = useState(true);
  const [walk, setWalk] = useState(false);
  const [preset, setPreset] = useState<ViewPreset>("iso");
  const [presetTick, setPresetTick] = useState(0);
  const [zoneFilter, setZoneFilter] = useState<string>("");
  const [focus, setFocus] = useState<FocusSpec>({ pos: [18, 20, 30], target: [0, 2, 2], signal: 0 });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [signal, setSignal] = useState(0);

  const plant: PlantEquip[] = useMemo(() => {
    if (equip.data && equip.data.length) return equip.data.map(equipToPlant);
    return FALLBACK_PLANT;
  }, [equip.data]);

  const visible = useMemo(() => zoneFilter ? plant.filter((p) => p.zone === zoneFilter) : plant, [plant, zoneFilter]);
  const tagMap = useMemo(() => new Map((tags.data ?? []).map((t) => [t.tag, t])), [tags.data]);
  const selectedEq = plant.find((p) => p.tag === selected) ?? null;
  const selectedTag = selected ? tagMap.get(selected) : undefined;

  const zones = useMemo(() => [...new Set(plant.map((p) => p.zone))], [plant]);

  function selectTag(tag: string) {
    setSelected(tag);
    const e = plant.find((p) => p.tag === tag);
    if (e) {
      setFocus({ pos: [e.x + 7, Math.max(5, e.y + 6), e.z + 9], target: [e.x, e.y + 1.5, e.z], signal: signal + 1 });
      setSignal((s) => s + 1);
    }
  }

  function focusZone(zone: string) {
    setZoneFilter(zoneFilter === zone ? "" : zone);
    const cam = ZONE_CAMERA[zone];
    if (cam) {
      setFocus({ pos: cam.pos, target: cam.target, signal: signal + 1 });
      setSignal((s) => s + 1);
    }
  }

  useEffect(() => {
    if (search) {
      const found = plant.find((p) => p.tag.toUpperCase() === search.toUpperCase());
      if (found) selectTag(found.tag);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function screenshot() {
    const c = canvasRef.current;
    if (!c) return;
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = `planttwin_${selected ?? "plant"}.png`;
    a.click();
  }

  function reset() {
    setPreset("iso"); setPresetTick((t) => t + 1); setZoneFilter("");
    setSelected(null);
  }

  // minimap bounds
  const bounds = useMemo(() => {
    const xs = plant.map((p) => p.x), zs = plant.map((p) => p.z);
    return { minX: Math.min(...xs) - 6, maxX: Math.max(...xs) + 6, minZ: Math.min(...zs) - 6, maxZ: Math.max(...zs) + 6 };
  }, [plant]);
  const MM = 190;
  const mmScale = (v: number, min: number, max: number) => ((v - min) / (max - min)) * MM;

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800/80 bg-navy-900/50">
        <div className="text-sm font-semibold">3D Digital Twin — WTP-001</div>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-amber-300 border border-amber-500/40 rounded px-2 py-0.5">SIMULATION-LINKED VIEW</span>
          <span className="text-slate-500">{visible.length} objects</span>
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        {/* controls */}
        <div className="w-60 shrink-0 border-r border-slate-800/80 p-3 space-y-3 overflow-y-auto scroll-thin">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tag (PT-101)…"
            className="w-full bg-navy-800 border border-slate-700 rounded px-2 py-1.5 text-xs" />
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">View</div>
            <div className="grid grid-cols-2 gap-1">
              {(["iso", "top", "front", "side"] as ViewPreset[]).map((p) => (
                <button key={p} onClick={() => { setPreset(p); setPresetTick((t) => t + 1); }}
                  className={`text-xs py-1 rounded border ${preset === p ? "border-cyanx-500 text-cyanx-300 bg-cyanx-500/10" : "border-slate-700 text-slate-400"}`}>
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">Zones</div>
            <div className="space-y-1">
              {zones.map((z) => (
                <button key={z} onClick={() => focusZone(z)}
                  className={`w-full text-left text-[11px] px-2 py-1 rounded border ${zoneFilter === z ? "border-cyanx-500/60 bg-cyanx-500/10 text-cyanx-400" : "border-slate-700/60 text-slate-400 hover:text-slate-200"}`}>
                  <span className="inline-block w-1.5 h-1.5 rounded-full mr-1.5" style={{ background: ZONE_COLORS[z] }} />
                  {z.replace("Zone ", "Z")}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <button onClick={() => setLabels((v) => !v)} className="btn w-full text-xs">{labels ? "Hide" : "Show"} tag labels</button>
            <button onClick={() => setWalk((v) => !v)} className={`btn w-full text-xs ${walk ? "border-cyanx-500 text-cyanx-300" : ""}`}>
              {walk ? "Exit walkthrough" : "First-person walkthrough"}
            </button>
            <button onClick={screenshot} className="btn w-full text-xs">Capture screenshot</button>
            <button onClick={reset} className="btn w-full text-xs">Reset view</button>
          </div>
          <div className="pt-1 border-t border-slate-800">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1.5">Material replica legend</div>
            <div className="space-y-1">
              {MATERIAL_LEGEND.map((m) => (
                <div key={m.key} className="flex items-center gap-1.5 text-[10px] text-slate-400" title={m.note}>
                  <span className="w-2.5 h-2.5 rounded-sm border border-white/15 shrink-0"
                    style={{ background: m.color, boxShadow: m.liner ? `inset 0 0 0 1.5px ${m.liner}` : undefined }} />
                  <span className="truncate">{m.label}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="text-[10px] text-slate-500 leading-relaxed pt-1 border-t border-slate-800">
            Dimensions are assumed demonstration values. Models are original parametric assets, not manufacturer CAD.
            Each item renders in a visual replica of the material recorded in the equipment register.
          </div>
        </div>

        {/* scene */}
        <div className="flex-1 relative min-w-0">
          <PlantScene equipment={visible} selected={selected} onSelect={selectTag}
            showLabels={labels} focus={focus} viewPreset={preset} presetTick={presetTick}
            walk={walk} onReady={(c) => { canvasRef.current = c; }} />
          {/* minimap */}
          <div className="absolute bottom-3 left-3 panel p-2 bg-navy-950/90">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">Plant navigator</div>
            <svg width={MM} height={MM} className="rounded bg-navy-900">
              {plant.map((p) => {
                const x = mmScale(p.x, bounds.minX, bounds.maxX);
                const y = MM - mmScale(p.z, bounds.minZ, bounds.maxZ);
                return (
                  <circle key={p.tag} cx={x} cy={y} r={p.tag === selected ? 4 : 2.4}
                    fill={ZONE_COLORS[p.zone] ?? "#59A96A"} opacity={selected && p.tag !== selected ? 0.5 : 0.9}
                    style={{ cursor: "pointer" }} onClick={() => selectTag(p.tag)}>
                    <title>{p.tag}</title>
                  </circle>
                );
              })}
            </svg>
          </div>
          <div className="absolute top-3 right-3 text-[10px] text-slate-500 bg-navy-950/80 px-2 py-1 rounded">
            drag orbit · scroll zoom · click equipment
          </div>
        </div>

        {/* property panel */}
        <div className="w-72 shrink-0 border-l border-slate-800/80 p-3 overflow-y-auto scroll-thin space-y-3">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Equipment properties</div>
          {!selectedEq && <div className="text-xs text-slate-500">Select equipment in the 3D view or navigator.</div>}
          {selectedEq && (
            <>
              <div>
                <div className="text-lg font-bold font-mono text-cyanx-300">{selectedEq.tag}</div>
                <div className="text-sm text-slate-200">{selectedEq.name}</div>
                <div className="text-xs text-slate-500 mt-1">{selectedEq.zone}</div>
              </div>
              <div className="text-xs space-y-1.5">
                <Row k="Category" v={selectedEq.category.replaceAll("_", " ")} />
                <Row k="3D object" v={selectedEq.tag} />
                <Row k="Position" v={`${selectedEq.x}, ${selectedEq.y}, ${selectedEq.z} m`} />
                <Row k="Material" v={selectedEq.material || "not recorded"} />
                {selectedEq.product && <Row k="Product" v={selectedEq.product} />}
                {selectedEq.material && (
                  <div className="border border-slate-800 rounded px-2 py-1.5 mt-1">
                    <div className="text-[10px] text-slate-500">{materialFor(selectedEq.material).standard}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">{materialFor(selectedEq.material).note}</div>
                  </div>
                )}
                {selectedTag && <Row k="Register" v={selectedTag.category} />}
                {selectedTag && <Row k="Description" v={selectedTag.description} />}
                {selectedTag && <Row k="PLC I/O" v={selectedTag.plc_io_ref || "—"} />}
                {selectedTag && <Row k="Product" v={selectedTag.manufacturer_product_id || "not linked"} />}
              </div>
              <div className="flex items-center gap-2">
                {selectedTag?.verified ? <Badge tone="low">verified</Badge> : <Badge tone="medium">unverified</Badge>}
                {selectedTag && !selectedTag.equipment_id && <Badge tone="high">unmapped</Badge>}
              </div>
              <div className="grid gap-1.5">
                <button onClick={() => nav(`/pid?tag=${encodeURIComponent(selectedEq.tag)}`)} className="btn text-xs">
                  Open P&ID location →
                </button>
                <button onClick={() => nav(`/thread?tag=${encodeURIComponent(selectedEq.tag)}`)} className="btn text-xs">
                  Explore digital thread →
                </button>
                <Link to="/library" className="btn text-xs text-center">Manufacturer library</Link>
              </div>
              <div className="text-[10px] text-slate-500 border-t border-slate-800 pt-2">
                Model: original parametric asset. Dimensions assumed for demonstration.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between gap-2"><span className="text-slate-500">{k}</span><span className="text-slate-200 text-right">{v}</span></div>;
}
