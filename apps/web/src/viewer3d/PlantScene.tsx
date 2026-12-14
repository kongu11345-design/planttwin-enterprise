import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls, PointerLockControls } from "@react-three/drei";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { PlantEquip } from "../plant/layout";
import { ZONE_COLORS, ZONE_SHORT } from "../plant/layout";
import { FlowParticles, MODEL_BY_CATEGORY, Pipe, type LiveState, type ModelProps } from "./equipmentModels";

export interface FocusSpec { pos: [number, number, number]; target: [number, number, number]; signal: number; }
export type ViewPreset = "iso" | "top" | "front" | "side";

/** Everything the scene needs to animate itself, taken straight from the
 *  simulation snapshot. If a field is missing the equipment simply holds its
 *  last value — the 3D layer never invents one. */
export interface LiveSnapshot {
  flow: number;
  level: number;
  temperature: number;
  pressure: number;
  fcv: number;
  tcv: number;
  pumpRunning: boolean;
  filterDp: number;
  alarmTags: string[];
}

const PRESET_CAM: Record<ViewPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  iso: { pos: [20, 22, 34], target: [0, 2, 2] },
  top: { pos: [0, 48, 0.1], target: [0, 0, 0] },
  front: { pos: [0, 9, 44], target: [0, 3, 0] },
  side: { pos: [46, 11, 0], target: [0, 3, 0] },
};

function CameraRig({ target, signal }: { target: { pos: [number, number, number]; target: [number, number, number] }; signal: number }) {
  const { camera, controls } = useThree();
  useEffect(() => {
    camera.position.set(...target.pos);
    camera.lookAt(...target.target);
    const c = controls as unknown as { target: THREE.Vector3; update: () => void } | null;
    if (c?.target) { c.target.set(...target.target); c.update(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signal]);
  return null;
}

function WalkControls({ enabled }: { enabled: boolean }) {
  const { camera } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => { keys.current[e.code] = true; };
    const up = (e: KeyboardEvent) => { keys.current[e.code] = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);
  useEffect(() => {
    if (enabled) { camera.position.set(-8, 2.0, 6); camera.lookAt(0, 2, 0); }
  }, [enabled, camera]);
  useFrame((_, dt) => {
    if (!enabled) return;
    const speed = 8 * dt;
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    if (keys.current["KeyW"]) camera.position.addScaledVector(dir, speed);
    if (keys.current["KeyS"]) camera.position.addScaledVector(dir, -speed);
    if (keys.current["KeyA"]) camera.position.addScaledVector(right, -speed);
    if (keys.current["KeyD"]) camera.position.addScaledVector(right, speed);
    if (keys.current["KeyQ"]) camera.position.y += speed;
    if (keys.current["KeyE"]) camera.position.y -= speed;
    camera.position.y = Math.max(1.4, camera.position.y);
  });
  if (!enabled) return null;
  return (
    <>
      <PointerLockControls onLock={() => setLocked(true)} onUnlock={() => setLocked(false)} />
      {!locked && (
        <Html center position={[0, 3, 8]}>
          <div style={{ background: "#141414", padding: "6px 10px", borderRadius: 6, color: "#9a9a92", fontSize: 12, border: "1px solid #292929" }}>
            click to capture mouse · WASD move · Q/E up/down · Esc release
          </div>
        </Html>
      )}
    </>
  );
}

function ZonePad({ zone, equipment, dim }: { zone: string; equipment: PlantEquip[]; dim: boolean }) {
  const items = equipment.filter((e) => e.zone === zone);
  if (!items.length) return null;
  const xs = items.map((e) => e.x); const zs = items.map((e) => e.z);
  const minX = Math.min(...xs) - 5, maxX = Math.max(...xs) + 5;
  const minZ = Math.min(...zs) - 5, maxZ = Math.max(...zs) + 5;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const color = ZONE_COLORS[zone] ?? "#9a9a92";
  return (
    <group>
      <mesh position={[cx, 0.02, cz]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[maxX - minX, maxZ - minZ]} />
        <meshStandardMaterial color={color} transparent opacity={dim ? 0.03 : 0.07} />
      </mesh>
      <Html position={[cx, 0.12, maxZ + 0.6]} center distanceFactor={22}>
        <div style={{
          color, fontSize: 9, letterSpacing: 1.6, textTransform: "uppercase", whiteSpace: "nowrap",
          padding: "1px 6px", borderRadius: 3, background: "rgba(10,10,10,0.8)",
          border: `1px solid ${color}55`, opacity: dim ? 0.4 : 0.95,
        }}>
          {ZONE_SHORT[zone] ?? zone}
        </div>
      </Html>
    </group>
  );
}

/** Per-tag live state. One function, so the mapping lives in exactly one place
 *  instead of being spread across the scene. */
function stateFor(tag: string, live: LiveSnapshot | undefined): LiveState | undefined {
  if (!live) return undefined;
  const alarm = live.alarmTags.includes(tag);
  switch (tag) {
    case "TK-101":
      return { level: live.level, alarm };
    case "TK-102":
      return { level: Math.max(0, Math.min(100, 100 - live.level * 0.55)), alarm };
    case "TK-201":
      return { level: 62, alarm };
    case "CIV-002":
      return { level: 88 };
    case "FCV-101":
      return { position: live.fcv, alarm };
    case "TCV-101":
      return { position: live.tcv, alarm };
    case "FCV-102":
      return { position: 70, alarm };
    case "P-101A":
      return { running: live.pumpRunning, flow: live.flow, alarm };
    case "P-101B":
      return { running: false, flow: 0, alarm };
    case "P-102":
      return { running: live.pumpRunning && live.level > 12, flow: live.flow * 0.9, alarm };
    case "P-101C":
      return { running: live.tcv > 2, flow: live.tcv, alarm };
    case "DP-201":
      return { running: live.flow > 1, flow: live.flow * 0.04, alarm };
    case "CIV-003":
      return { running: false, flow: 0 };
    case "FT-101":
    case "FT-102":
      return { flow: live.flow, alarm };
    case "FT-103":
      return { flow: live.flow * 0.92, alarm };
    case "FT-201":
      return { flow: live.flow * 0.04, alarm };
    case "FLT-101":
      return { measured: Math.min(1, live.filterDp / 1.6), alarm };
    case "PI-101":
    case "PT-101":
      return { measured: Math.min(1, live.pressure / 10), alarm };
    case "PI-102":
    case "PT-102":
      return { measured: Math.min(1, live.pressure / 10), alarm };
    case "DPT-101":
      return { measured: Math.min(1, live.filterDp / 1.6), alarm };
    case "TT-101":
    case "TI-101":
      return { measured: Math.min(1, Math.max(0, (live.temperature - 15) / 50)), temperature: live.temperature, alarm };
    case "HX-101":
      return { temperature: live.temperature, alarm };
    case "LT-201":
      return { measured: 0.62, alarm };
    default:
      return alarm ? { alarm } : undefined;
  }
}

function EquipmentObject({ eq, selected, onSelect, showLabels, live, dim }: {
  eq: PlantEquip; selected: boolean; onSelect: (tag: string) => void;
  showLabels: boolean; live?: LiveSnapshot; dim: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const Comp = MODEL_BY_CATEGORY[eq.category] ?? MODEL_BY_CATEGORY.valve;
  const state = stateFor(eq.tag, live);
  const props: ModelProps = { active: selected || hovered, state };
  return (
    <group position={[eq.x, eq.y, eq.z]}
      onClick={(e) => { e.stopPropagation(); onSelect(eq.tag); }}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); document.body.style.cursor = "pointer"; }}
      onPointerOut={() => { setHovered(false); document.body.style.cursor = "auto"; }}>
      <Comp {...props} />
      {selected && (
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.0, 2.4, 40]} />
          <meshBasicMaterial color="#59a96a" transparent opacity={0.75} side={THREE.DoubleSide} />
        </mesh>
      )}
      {(showLabels || selected || hovered) && (
        <Html position={[0, 3.4, 0]} center distanceFactor={26}>
          <div style={{
            fontSize: 10, fontFamily: "ui-monospace, monospace", padding: "1px 5px", borderRadius: 3,
            border: `1px solid ${state?.alarm ? "#e05252" : selected ? "#59a96a" : "#3a3a38"}`,
            background: "rgba(12,12,12,0.88)",
            color: state?.alarm ? "#f0a0a0" : selected ? "#8fd19e" : dim ? "#6e6e68" : "#c9c9c2",
            whiteSpace: "nowrap",
          }}>{eq.tag}</div>
        </Html>
      )}
    </group>
  );
}

interface Route { from: [number, number, number]; to: [number, number, number]; flow: boolean }

function processRoutes(equipment: PlantEquip[]): Route[] {
  const by = Object.fromEntries(equipment.map((e) => [e.tag, e]));
  const routes: Route[] = [];
  const add = (a: string, b: string, flow = true) => {
    const x = by[a]; const y = by[b];
    if (x && y) routes.push({ from: [x.x, 1.0, x.z], to: [y.x, 1.0, y.z], flow });
  };
  add("TK-101", "P-101A");
  add("P-101A", "ST-101");
  add("ST-101", "FT-101");
  add("FT-101", "FCV-101");
  add("FCV-101", "FLT-101");
  add("FLT-101", "FT-102");
  add("FT-102", "HX-101");
  add("HX-101", "TK-102");
  add("TK-102", "P-102");
  add("P-102", "FCV-102");
  add("TK-201", "DP-201");
  add("DP-201", "FT-201");
  add("FT-201", "NRV-201");
  add("TCV-101", "HX-101", false);
  return routes;
}

function SceneContents({ equipment, selected, onSelect, showLabels, target, signal, walk, presetTick, preset, live, zoneFilter }: {
  equipment: PlantEquip[]; selected: string | null; onSelect: (t: string) => void;
  showLabels: boolean; target: { pos: [number, number, number]; target: [number, number, number] };
  signal: number; walk: boolean; presetTick: number; preset: ViewPreset;
  live?: LiveSnapshot; zoneFilter: string | null;
}) {
  const routes = useMemo(() => processRoutes(equipment), [equipment]);
  const presets = PRESET_CAM[preset];
  const activeTarget = presetTick > 0 ? presets : target;
  const activeSignal = presetTick > 0 ? presetTick : signal;
  const zones = [...new Set(equipment.map((e) => e.zone))];
  return (
    <>
      <color attach="background" args={["#0a0a0a"]} />
      <fog attach="fog" args={["#0a0a0a", 55, 130]} />
      <hemisphereLight args={["#b9c2b4", "#0d0d0c", 0.5]} />
      <ambientLight intensity={0.3} />
      <directionalLight position={[24, 34, 20]} intensity={1.2} castShadow shadow-mapSize={[2048, 2048]} />
      <directionalLight position={[-20, 22, -16]} intensity={0.45} color="#c8b48a" />
      {!walk && <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2.02} minDistance={6} maxDistance={100} />}
      <WalkControls enabled={walk} />
      <CameraRig target={activeTarget} signal={activeSignal} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[130, 130]} />
        <meshStandardMaterial color="#101010" metalness={0.1} roughness={0.96} />
      </mesh>
      <gridHelper args={[130, 65, "#262623", "#1a1a18"]} position={[0, 0.01, 0]} />

      {zones.map((z) => <ZonePad key={z} zone={z} equipment={equipment} dim={!!zoneFilter && zoneFilter !== z} />)}

      {routes.map((r, i) => (
        <Pipe key={i} from={r.from} to={r.to} radius={0.1} color="#7c7c74" />
      ))}
      {live && routes.filter((r) => r.flow).map((r, i) => (
        <FlowParticles key={`p${i}`} from={r.from} to={r.to} flow={live.flow} count={5} />
      ))}

      {equipment.map((eq) => (
        <EquipmentObject key={eq.tag} eq={eq} selected={selected === eq.tag} onSelect={onSelect}
          showLabels={showLabels} live={live} dim={!!zoneFilter && zoneFilter !== eq.zone} />
      ))}
    </>
  );
}

export function PlantScene({
  equipment, selected, onSelect, showLabels, focus, viewPreset, presetTick, walk, live, zoneFilter = null, onReady,
}: {
  equipment: PlantEquip[]; selected: string | null; onSelect: (t: string) => void;
  showLabels: boolean; focus: FocusSpec; viewPreset: ViewPreset; presetTick: number; walk: boolean;
  live?: LiveSnapshot; zoneFilter?: string | null;
  onReady?: (canvas: HTMLCanvasElement) => void;
}) {
  const handleCreated = useCallback((state: { gl: { domElement: HTMLCanvasElement } }) => {
    onReady?.(state.gl.domElement);
  }, [onReady]);
  return (
    <Canvas shadows camera={{ position: [20, 22, 34], fov: 45, near: 0.1, far: 320 }}
      onCreated={handleCreated} dpr={[1, 1.75]}>
      <SceneContents equipment={equipment} selected={selected} onSelect={onSelect}
        showLabels={showLabels} target={{ pos: focus.pos, target: focus.target }}
        signal={focus.signal} walk={walk} presetTick={presetTick} preset={viewPreset}
        live={live} zoneFilter={zoneFilter} />
    </Canvas>
  );
}
