import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls, PointerLockControls } from "@react-three/drei";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { PlantEquip } from "../plant/layout";
import { ZONE_COLORS, ZONE_SHORT } from "../plant/layout";
import { materialFor } from "../plant/materials";
import { FlowParticles, MODEL_BY_CATEGORY, Pipe, sceneAccent, type LiveState, type ModelProps } from "./equipmentModels";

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

// ---------------------------------------------------------------------------
// label sprites
//
// drei's <Html> mounts a nested ReactDOM root per label and unmounts it
// synchronously inside the parent commit; React 19 rejects that and the host
// node tree throws "removeChild ... not a child of this node" when the scene
// unmounts. Labels here are canvas-textured sprites rendered by the same R3F
// root as the scene: no nested roots, one draw call each, nothing to unmount.
// ---------------------------------------------------------------------------

const LABEL_FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const NO_RAYCAST = () => null;

interface LabelSpec {
  color: string;
  border: string;
  background: string;
  fontWeight?: number;
  letterSpacing?: number;
}

function makeLabelTexture(text: string, spec: LabelSpec): { tex: THREE.CanvasTexture; aspect: number } {
  const fontSize = 56;
  const padX = Math.round(fontSize * 0.55);
  const padY = Math.round(fontSize * 0.28);
  const weight = spec.fontWeight ?? 500;
  const spacing = spec.letterSpacing ?? 0;
  const font = `${weight} ${fontSize}px ${LABEL_FONT}`;

  const scratch = document.createElement("canvas").getContext("2d");
  const chars = [...text];
  let textW = 0;
  if (scratch) {
    scratch.font = font;
    for (const ch of chars) textW += scratch.measureText(ch).width + spacing;
  }
  textW = Math.max(1, textW - spacing);
  const w = Math.ceil(textW + padX * 2);
  const h = Math.ceil(fontSize * 1.22 + padY * 2);

  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.beginPath();
    ctx.roundRect(2, 2, w - 4, h - 4, Math.min(14, h * 0.24));
    ctx.fillStyle = spec.background;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = spec.border;
    ctx.stroke();

    ctx.font = font;
    ctx.textBaseline = "middle";
    ctx.fillStyle = spec.color;
    let x = padX;
    for (const ch of chars) {
      ctx.fillText(ch, x, h / 2 + 2);
      x += ctx.measureText(ch).width + spacing;
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  return { tex, aspect: w / h };
}

function LabelSprite({ text, position, height, opacity = 1, ...spec }: LabelSpec & {
  text: string; position: [number, number, number]; height: number; opacity?: number;
}) {
  const { color, border, background, fontWeight, letterSpacing } = spec;
  const { tex, aspect } = useMemo(
    () => makeLabelTexture(text, { color, border, background, fontWeight, letterSpacing }),
    [text, color, border, background, fontWeight, letterSpacing],
  );
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <sprite position={position} scale={[height * aspect, height, 1]} renderOrder={20} raycast={NO_RAYCAST}>
      <spriteMaterial map={tex} transparent depthTest={false} depthWrite={false}
        opacity={opacity} toneMapped={false} />
    </sprite>
  );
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
        <LabelSprite text="click to capture mouse · WASD move · Q/E up/down · Esc release"
          position={[0, 3, 8]} height={0.62}
          color="#c8c8c0" border="#3a3a38" background="#141414" fontWeight={500} />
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
      <LabelSprite text={`${ZONE_SHORT[zone] ?? zone}`.toUpperCase()}
        position={[cx, 0.35, maxZ + 0.6]} height={0.62} opacity={dim ? 0.4 : 0.95}
        color={color} border={`${color}88`} background="rgba(10,10,10,0.82)" fontWeight={600} letterSpacing={7} />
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
  const accent = sceneAccent();
  const props: ModelProps = {
    active: selected || hovered, state,
    material: eq.material, tag: eq.tag, product: eq.product ?? null,
  };
  return (
    <group position={[eq.x, eq.y, eq.z]}
      onClick={(e) => { e.stopPropagation(); onSelect(eq.tag); }}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); document.body.style.cursor = "pointer"; }}
      onPointerOut={() => { setHovered(false); document.body.style.cursor = "auto"; }}>
      <Comp {...props} />
      {selected && (
        <group>
          <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.0, 2.4, 40]} />
            <meshBasicMaterial color={accent} transparent opacity={0.8} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.55, 2.62, 40]} />
            <meshBasicMaterial color={accent} transparent opacity={0.35} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}
      {(showLabels || selected || hovered) && (
        <LabelSprite text={eq.tag} position={[0, 3.4, 0]} height={0.55} opacity={dim ? 0.55 : 1}
          color={state?.alarm ? "#f0a0a0" : selected ? "#f2f2ee" : dim ? "#6e6e68" : "#d3d5ce"}
          border={state?.alarm ? "#e05252" : selected ? accent : "#3f4442"}
          background="rgba(10,11,11,0.9)" fontWeight={500} />
      )}
    </group>
  );
}

/** Procedural concrete slab texture: deterministic value noise, no external
 *  asset. Used as both colour map and roughness map so the yard floor has
 *  poured-slab variation and slab joints instead of a flat black plane. */
function useYardTexture() {
  return useMemo(() => {
    const size = 512;
    const c = document.createElement("canvas");
    c.width = size; c.height = size;
    const ctx = c.getContext("2d");
    if (ctx) {
      const img = ctx.createImageData(size, size);
      let seed = 0x9e3779b1;
      const rnd = () => {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        return ((seed >>> 0) % 1000) / 1000;
      };
      // coarse blobs on a 32 px lattice, bilinear-ish by sampling a jittered grid
      const grid = 32;
      const lattice = new Float32Array((grid + 1) * (grid + 1));
      for (let i = 0; i < lattice.length; i++) lattice[i] = rnd();
      const at = (gx: number, gy: number) => lattice[(gy % (grid + 1)) * (grid + 1) + (gx % (grid + 1))];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * grid, fy = (y / size) * grid;
          const x0 = Math.floor(fx), y0 = Math.floor(fy);
          const tx = fx - x0, ty = fy - y0;
          const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
          const n00 = at(x0, y0), n10 = at(x0 + 1, y0), n01 = at(x0, y0 + 1), n11 = at(x0 + 1, y0 + 1);
          const v = (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
          const fine = (rnd() - 0.5) * 0.12;
          let l = 0.115 + v * 0.075 + fine;
          // expansion joints every 128 px (4 joints per tile)
          const jx = x % 128, jy = y % 128;
          if (jx < 2 || jy < 2) l *= 0.55;
          const p = Math.max(0, Math.min(255, Math.round(l * 255)));
          const i = (y * size + x) * 4;
          img.data[i] = p; img.data[i + 1] = p; img.data[i + 2] = Math.round(p * 0.98); img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 5);
    tex.anisotropy = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);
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
  const yard = useYardTexture();
  const pipeSpec = materialFor("SS316");
  return (
    <>
      <color attach="background" args={["#0b0d0e"]} />
      <fog attach="fog" args={["#0b0d0e", 62, 140]} />

      {/* Image-based lighting built in-scene from lightformers — no external HDR
          download, so the plant still renders offline. The cool key panel,
          warm sodium fill and dim bounce give brushed stainless its streak. */}
      <Environment resolution={256} frames={1}>
        <color attach="background" args={["#101214"]} />
        <Lightformer intensity={2.2} position={[0, 14, -10]} scale={[18, 8, 1]} color="#e6edf5" />
        <Lightformer intensity={1.4} position={[14, 8, 10]} scale={[8, 8, 1]} color="#ffd7a8" />
        <Lightformer intensity={0.7} position={[-14, 6, 8]} scale={[8, 8, 1]} color="#9fb8d8" />
        <Lightformer intensity={0.5} position={[0, -6, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[20, 20, 1]} color="#181a18" />
      </Environment>

      <hemisphereLight args={["#c4ccbe", "#0c0c0b", 0.42]} />
      <ambientLight intensity={0.22} />
      {/* key sun with soft shadow; fill and rim are lower and warmer/cooler so
          forms read without flat lighting */}
      <directionalLight position={[26, 36, 22]} intensity={1.5} color="#fff4e2" castShadow
        shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}
        shadow-camera-left={-42} shadow-camera-right={42} shadow-camera-top={42} shadow-camera-bottom={-42}
        shadow-camera-near={1} shadow-camera-far={120} />
      <directionalLight position={[-22, 18, -18]} intensity={0.55} color="#c9b48c" />
      <directionalLight position={[6, 12, -34]} intensity={0.35} color="#9db8e0" />
      {!walk && <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2.02} minDistance={6} maxDistance={100} />}
      <WalkControls enabled={walk} />
      <CameraRig target={activeTarget} signal={activeSignal} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[130, 130]} />
        <meshStandardMaterial map={yard} roughnessMap={yard} roughness={0.94} metalness={0.04} color="#8e908a" />
      </mesh>
      <gridHelper args={[130, 65, "#2a2c29", "#1c1e1c"]} position={[0, 0.012, 0]} />
      <ContactShadows position={[0, 0.02, 0]} opacity={0.5} scale={110} blur={1.8} far={14}
        resolution={512} frames={1} color="#000000" />

      {zones.map((z) => <ZonePad key={z} zone={z} equipment={equipment} dim={!!zoneFilter && zoneFilter !== z} />)}

      {routes.map((r, i) => (
        <Pipe key={i} from={r.from} to={r.to} radius={0.1} material="SS316" color={pipeSpec.color} />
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
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      onCreated={handleCreated} dpr={[1, 1.75]}>
      <SceneContents equipment={equipment} selected={selected} onSelect={onSelect}
        showLabels={showLabels} target={{ pos: focus.pos, target: focus.target }}
        signal={focus.signal} walk={walk} presetTick={presetTick} preset={viewPreset}
        live={live} zoneFilter={zoneFilter} />
    </Canvas>
  );
}
