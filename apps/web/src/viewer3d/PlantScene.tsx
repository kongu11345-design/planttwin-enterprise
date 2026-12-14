import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls, PointerLockControls } from "@react-three/drei";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { PlantEquip } from "../plant/layout";
import { ZONE_COLORS } from "../plant/layout";
import { MODEL_BY_CATEGORY, Pipe, type ModelProps } from "./equipmentModels";

export interface FocusSpec { pos: [number, number, number]; target: [number, number, number]; signal: number; }
export type ViewPreset = "iso" | "top" | "front" | "side";

const PRESET_CAM: Record<ViewPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  iso: { pos: [18, 20, 30], target: [0, 2, 2] },
  top: { pos: [0, 45, 0.1], target: [0, 0, 0] },
  front: { pos: [0, 8, 42], target: [0, 3, 0] },
  side: { pos: [42, 10, 0], target: [0, 3, 0] },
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
          <div style={{ background: "#0b1626", padding: "6px 10px", borderRadius: 6, color: "#67e8f9", fontSize: 12 }}>
            click to capture mouse · WASD move · Q/E up/down · Esc release
          </div>
        </Html>
      )}
    </>
  );
}

function ZonePad({ zone, equipment }: { zone: string; equipment: PlantEquip[] }) {
  const items = equipment.filter((e) => e.zone === zone);
  if (!items.length) return null;
  const xs = items.map((e) => e.x); const zs = items.map((e) => e.z);
  const minX = Math.min(...xs) - 5, maxX = Math.max(...xs) + 5;
  const minZ = Math.min(...zs) - 5, maxZ = Math.max(...zs) + 5;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const color = ZONE_COLORS[zone] ?? "#22d3ee";
  return (
    <group>
      <mesh position={[cx, 0.02, cz]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[maxX - minX, maxZ - minZ]} />
        <meshStandardMaterial color={color} transparent opacity={0.06} />
      </mesh>
      {/* zone name sits on the front edge of the pad, below the equipment */}
      <Html position={[cx, 0.12, maxZ + 0.6]} center distanceFactor={22}>
        <div style={{
          color, fontSize: 9, letterSpacing: 1.6, textTransform: "uppercase", whiteSpace: "nowrap",
          padding: "1px 6px", borderRadius: 3, background: "rgba(6,13,23,0.72)",
          border: `1px solid ${color}44`, opacity: 0.95,
        }}>
          {zone.replace(/^Zone \d+ /, "")}
        </div>
      </Html>
    </group>
  );
}

function EquipmentObject({ eq, selected, onSelect, showLabels }: {
  eq: PlantEquip; selected: boolean; onSelect: (tag: string) => void; showLabels: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const Comp = MODEL_BY_CATEGORY[eq.category] ?? MODEL_BY_CATEGORY.valve;
  const props: ModelProps = { active: selected || hovered };
  return (
    <group position={[eq.x, eq.y, eq.z]}
      onClick={(e) => { e.stopPropagation(); onSelect(eq.tag); }}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); document.body.style.cursor = "pointer"; }}
      onPointerOut={() => { setHovered(false); document.body.style.cursor = "auto"; }}>
      <Comp {...props} />
      {selected && (
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.0, 2.4, 40]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.7} side={THREE.DoubleSide} />
        </mesh>
      )}
      {(showLabels || selected || hovered) && (
        <Html position={[0, 3.4, 0]} center distanceFactor={26}>
          <div style={{
            fontSize: 10, fontFamily: "ui-monospace, monospace", padding: "1px 5px", borderRadius: 3,
            border: `1px solid ${selected ? "#22d3ee" : "#334155"}`,
            background: "rgba(6,13,23,0.85)", color: selected ? "#67e8f9" : "#cbd5e1", whiteSpace: "nowrap",
          }}>{eq.tag}</div>
        </Html>
      )}
    </group>
  );
}

function processRoutes(equipment: PlantEquip[]): Array<{ from: [number, number, number]; to: [number, number, number] }> {
  const by = Object.fromEntries(equipment.map((e) => [e.tag, e]));
  const order = ["TK-101", "P-101A", "ST-101", "FT-101", "FLT-101", "FCV-101", "FT-102", "TK-102", "P-102", "FT-103", "FCV-102"];
  const routes: Array<{ from: [number, number, number]; to: [number, number, number] }> = [];
  for (let i = 0; i < order.length - 1; i++) {
    const a = by[order[i]]; const b = by[order[i + 1]];
    if (a && b) routes.push({ from: [a.x, 1.0, a.z], to: [a.x, 1.0, b.z] });
  }
  const chem = ["TK-201", "DP-201", "FT-201", "NRV-201"];
  for (let i = 0; i < chem.length - 1; i++) {
    const a = by[chem[i]]; const b = by[chem[i + 1]];
    if (a && b) routes.push({ from: [a.x, 1.0, a.z], to: [b.x, 1.0, b.z] });
  }
  return routes;
}

function SceneContents({ equipment, selected, onSelect, showLabels, target, signal, walk, presetTick, preset }: {
  equipment: PlantEquip[]; selected: string | null; onSelect: (t: string) => void;
  showLabels: boolean; target: { pos: [number, number, number]; target: [number, number, number] };
  signal: number; walk: boolean; presetTick: number; preset: ViewPreset;
}) {
  const routes = useMemo(() => processRoutes(equipment), [equipment]);
  const presets = PRESET_CAM[preset];
  const activeTarget = presetTick > 0 ? presets : target;
  const activeSignal = presetTick > 0 ? presetTick : signal;
  return (
    <>
      <color attach="background" args={["#060d17"]} />
      <fog attach="fog" args={["#060d17", 45, 110]} />
      <hemisphereLight args={["#bfe6ff", "#0b1220", 0.55]} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[22, 32, 18]} intensity={1.25} castShadow shadow-mapSize={[2048, 2048]} />
      <directionalLight position={[-18, 20, -14]} intensity={0.5} color="#67e8f9" />
      {!walk && <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2.02} minDistance={6} maxDistance={90} />}
      <WalkControls enabled={walk} />
      <CameraRig target={activeTarget} signal={activeSignal} />
      {/* ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial color="#0a1420" metalness={0.1} roughness={0.95} />
      </mesh>
      <gridHelper args={[120, 60, "#13315c", "#0d1f33"]} position={[0, 0.01, 0]} />
      {[...new Set(equipment.map((e) => e.zone))].map((z) => <ZonePad key={z} zone={z} equipment={equipment} />)}
      {routes.map((r, i) => <Pipe key={i} from={r.from} to={r.to} radius={0.1} color="#7c93a8" />)}
      {equipment.map((eq) => (
        <EquipmentObject key={eq.tag} eq={eq} selected={selected === eq.tag} onSelect={onSelect} showLabels={showLabels} />
      ))}
    </>
  );
}

export function PlantScene({
  equipment, selected, onSelect, showLabels, focus, viewPreset, presetTick, walk, onReady,
}: {
  equipment: PlantEquip[]; selected: string | null; onSelect: (t: string) => void;
  showLabels: boolean; focus: FocusSpec; viewPreset: ViewPreset; presetTick: number; walk: boolean;
  onReady?: (canvas: HTMLCanvasElement) => void;
}) {
  const handleCreated = useCallback((state: { gl: { domElement: HTMLCanvasElement } }) => {
    onReady?.(state.gl.domElement);
  }, [onReady]);
  return (
    <Canvas shadows camera={{ position: [18, 20, 30], fov: 45, near: 0.1, far: 300 }}
      onCreated={handleCreated} dpr={[1, 1.75]}>
      <SceneContents equipment={equipment} selected={selected} onSelect={onSelect}
        showLabels={showLabels} target={{ pos: focus.pos, target: focus.target }}
        signal={focus.signal} walk={walk} presetTick={presetTick} preset={viewPreset} />
    </Canvas>
  );
}
