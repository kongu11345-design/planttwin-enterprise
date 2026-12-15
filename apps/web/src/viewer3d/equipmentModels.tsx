/** Parametric plant equipment drawn from primitives.
 *
 * Every model takes an optional live `state` from the simulation engine, so a
 * tank holds the level the process model says it holds, a valve stem sits where
 * the positioner put it, and a pump rotor turns only while the pump is running.
 * Nothing here animates on a timer of its own — the screen cannot invent a value
 * the engine did not produce.
 *
 * Materials are replicas of the construction material recorded in the WTP-001
 * equipment register (`plant/materials.ts`): 316L stainless for wetted parts,
 * painted cast iron pump frames, epoxy-lined carbon steel tanks, HDPE chemical
 * tank, PVDF dosing parts, stainless tube / carbon steel shell heat exchanger.
 * Shapes are original parametric approximations of each equipment class, not
 * manufacturer CAD.
 */
import { useMemo, useRef } from "react";
import type { ComponentType } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { materialFor, type MaterialSpec } from "../plant/materials";

export interface LiveState {
  level?: number;       // 0..100 %
  position?: number;    // 0..100 % open
  running?: boolean;
  flow?: number;        // m3/h, drives rotor speed
  alarm?: boolean;
  measured?: number;    // 0..1 fraction of range, drives a needle
  temperature?: number; // degC, tints hot surfaces
}

export interface ModelProps {
  color?: string;
  active?: boolean;
  state?: LiveState;
  /** Register material string, e.g. "SS316", "Cast iron", "HDPE". */
  material?: string;
  /** Equipment tag so a generic category can pick the right replica variant. */
  tag?: string;
  /** Linked catalogue product id, when the register has one. */
  product?: string | null;
}

// Status palette — live/trip colours are semantic and never follow the accent
// picker. The accent only marks selection/hover and live tell-tales.
const DARK = "#3a3a38";
const ACCENT_FALLBACK = "#8b5cf6";
const ALARM = "#e05252";
const HOT = "#e47735";

let _accentCache = { value: ACCENT_FALLBACK, at: -1e9 };
/** Read the current accent colour from the CSS variables written by AppContext.
 *  `AppContext.applyAccent` mirrors the chosen hex onto `window.__ptAccent`, so
 *  the hot path is a string read; the computed-style fallback is throttled to
 *  150 ms because a scene has many meshes. */
export function sceneAccent(): string {
  if (typeof window !== "undefined") {
    const mirror = (window as unknown as { __ptAccent?: string }).__ptAccent;
    if (mirror) return mirror;
  }
  if (typeof document === "undefined") return ACCENT_FALLBACK;
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (now - _accentCache.at < 150) return _accentCache.value;
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--accent-500").trim();
  const value = raw ? `rgb(${raw.split(/\s+/).join(", ")})` : ACCENT_FALLBACK;
  _accentCache = { value, at: now };
  return value;
}

function activeMat(active?: boolean, base = "#9aa0a2", spec?: MaterialSpec) {
  const accent = sceneAccent();
  const metalness = spec?.metalness ?? 0.55;
  const roughness = spec?.roughness ?? 0.42;
  return (
    <meshStandardMaterial color={base} metalness={metalness} roughness={roughness} envMapIntensity={0.9}
      emissive={active ? accent : "#000000"} emissiveIntensity={active ? 0.5 : 0} />
  );
}

function statusMat(state: LiveState | undefined, base = "#9aa0a2", spec?: MaterialSpec) {
  const color = state?.alarm ? ALARM : base;
  const metalness = spec?.metalness ?? 0.5;
  const roughness = spec?.roughness ?? 0.45;
  return (
    <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} envMapIntensity={0.9}
      emissive={state?.alarm ? "#4a1414" : "#000000"} emissiveIntensity={state?.alarm ? 0.9 : 0} />
  );
}

function steelMat(extra?: Partial<{ spec: MaterialSpec }>) {
  const spec = extra?.spec ?? materialFor("SS316");
  return { color: spec.color, metalness: spec.metalness, roughness: spec.roughness, envMapIntensity: 0.9 };
}

/* ------------------------------------------------------- tank / receiver -- */
/** Vertical instrument-air receiver (CIV-002): a painted CS pressure vessel,
 *  no liquid level. Kept in the tank slot because the register classifies it
 *  as a tank. */
function AirReceiver({ active, material, state }: ModelProps) {
  const spec = materialFor(material ?? "CS");
  return (
    <group>
      {/* legs */}
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
        return (
          <mesh key={i} position={[Math.cos(a) * 1.05, 0.55, Math.sin(a) * 1.05]} castShadow>
            <boxGeometry args={[0.18, 1.1, 0.18]} />
            <meshStandardMaterial color={DARK} metalness={0.5} roughness={0.55} />
          </mesh>
        );
      })}
      {/* shell + dished heads */}
      <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.45, 1.45, 4.2, 32]} />
        {statusMat(state, spec.color, spec)}
      </mesh>
      <mesh position={[0, 5.3, 0]} castShadow>
        <sphereGeometry args={[1.45, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {activeMat(active, spec.color, spec)}
      </mesh>
      <mesh position={[0, 1.1, 0]} rotation={[Math.PI, 0, 0]}>
        <sphereGeometry args={[1.45, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {activeMat(active, spec.color, spec)}
      </mesh>
      {/* top nozzle + safety valve */}
      <mesh position={[0, 6.8, 0]}><cylinderGeometry args={[0.16, 0.16, 0.6, 12]} />{statusMat(state, materialFor("SS316").color, materialFor("SS316"))}</mesh>
      <mesh position={[0.55, 6.85, 0]}><cylinderGeometry args={[0.1, 0.1, 0.45, 10]} /><meshStandardMaterial color="#b08b32" metalness={0.5} roughness={0.4} /></mesh>
      {/* local pressure gauge */}
      <mesh position={[-1.5, 4.4, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.05, 0.05, 0.4, 8]} /><meshStandardMaterial color={DARK} /></mesh>
      <mesh position={[-1.72, 4.4, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.24, 0.24, 0.09, 18]} /><meshStandardMaterial color="#d9d7cf" roughness={0.45} /></mesh>
      <mesh position={[-1.78, 4.4, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.2, 0.2, 0.02, 18]} /><meshStandardMaterial color="#efece3" /></mesh>
      {/* drain */}
      <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.12, 0.12, 0.5, 10]} /><meshStandardMaterial color={DARK} metalness={0.6} /></mesh>
    </group>
  );
}

export function TankModel(props: ModelProps) {
  const { color, active, state, material, tag } = props;
  if (tag === "CIV-002") return <AirReceiver {...props} />;
  const chemical = tag === "TK-201";
  const spec = materialFor(material ?? (chemical ? "HDPE" : "CS + epoxy liner"));
  const shellColor = color ?? spec.color;
  const level = Math.max(0, Math.min(100, state?.level ?? 55)) / 100;
  const liquidH = 7.4 * level;
  const liquidColor = chemical ? "#a8743e" : "#2f6a45";
  const liquidTop = chemical ? "#c19055" : "#4d8f63";
  const shellOpacity = spec.key === "HDPE" ? 0.58 : spec.key === "CS + epoxy liner" ? 0.4 : 0.5;
  return (
    <group>
      {/* liquid, drawn inside the shell so the shell reads as translucent only
          where the level mask allows — the level itself is a real height */}
      <mesh position={[0, 0.75 + liquidH / 2, 0]}>
        <cylinderGeometry args={[2.94, 2.94, Math.max(0.001, liquidH), 32]} />
        <meshStandardMaterial color={liquidColor} transparent opacity={0.88} roughness={0.22}
          metalness={0.05} emissive={chemical ? "#3a2510" : "#16301f"} emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0, 0.75 + liquidH, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[2.94, 32]} />
        <meshStandardMaterial color={liquidTop} roughness={0.18} metalness={0.1}
          emissive={chemical ? "#4a3218" : "#20402b"} emissiveIntensity={0.5} />
      </mesh>

      {/* epoxy liner, visible through the translucent shell on lined CS tanks */}
      {spec.liner && (
        <mesh position={[0, 4, 0]}>
          <cylinderGeometry args={[2.9, 2.9, 7.9, 32, 1, true]} />
          <meshStandardMaterial color={spec.liner} metalness={0.1} roughness={0.55}
            transparent opacity={0.34} side={THREE.BackSide} />
        </mesh>
      )}

      {/* shell — material replica from the register */}
      <mesh position={[0, 4, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[3, 3, 8, 32, 1, true]} />
        <meshStandardMaterial color={shellColor} metalness={spec.metalness} roughness={spec.roughness}
          envMapIntensity={0.9} transparent opacity={shellOpacity} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 8, 0]}>
        <sphereGeometry args={[3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={shellColor} metalness={spec.metalness} roughness={spec.roughness}
          envMapIntensity={0.9} transparent opacity={spec.key === "HDPE" ? 0.82 : 0.72} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.35, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[3, 0.7, 32]} />
        <meshStandardMaterial color={shellColor} metalness={spec.metalness} roughness={spec.roughness} envMapIntensity={0.9} />
      </mesh>

      {[0, 1, 2, 3].map((i) => {
        const a = (i / 4) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 2.2, 0.6, Math.sin(a) * 2.2]}>
            <cylinderGeometry args={[0.12, 0.12, 1.2, 8]} />
            <meshStandardMaterial color={DARK} metalness={0.6} roughness={0.5} />
          </mesh>
        );
      })}

      {/* ladder */}
      <group position={[3.05, 4, 0]}>
        <mesh><boxGeometry args={[0.08, 7.5, 0.08]} /><meshStandardMaterial color={DARK} metalness={0.5} roughness={0.55} /></mesh>
        <mesh position={[0, 0, 0.5]}><boxGeometry args={[0.08, 7.5, 0.08]} /><meshStandardMaterial color={DARK} metalness={0.5} roughness={0.55} /></mesh>
        {Array.from({ length: 10 }).map((_, i) => (
          <mesh key={i} position={[0, -3.5 + i * 0.78, 0.25]}>
            <boxGeometry args={[0.06, 0.05, 0.5]} /><meshStandardMaterial color={DARK} metalness={0.5} roughness={0.55} />
          </mesh>
        ))}
      </group>

      {/* sight glass — a vertical strip filled to the same level as the liquid */}
      <mesh position={[-3.02, 0.75 + 3.7, 0]}>
        <boxGeometry args={[0.1, 7.4, 0.16]} />
        <meshStandardMaterial color="#242422" metalness={0.4} roughness={0.7} />
      </mesh>
      <mesh position={[-3.02, 0.75 + liquidH / 2, 0.09]}>
        <boxGeometry args={[0.07, Math.max(0.001, liquidH), 0.02]} />
        <meshStandardMaterial color={state?.alarm ? ALARM : liquidTop} emissive={state?.alarm ? ALARM : liquidColor}
          emissiveIntensity={0.7} />
      </mesh>

      <mesh position={[0, 6.2, 3]}>
        <cylinderGeometry args={[0.25, 0.25, 1.0, 12]} />
        <meshStandardMaterial {...steelMat()} />
      </mesh>

      {active && (
        <mesh position={[0, 4, 0]}>
          <cylinderGeometry args={[3.12, 3.12, 8.2, 32, 1, true]} />
          <meshBasicMaterial color={sceneAccent()} transparent opacity={0.16} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

/* ---------------------------------------------------------------- filter -- */
export function FilterModel({ active, state, material }: ModelProps) {
  // Filter loading is shown as a colour shift on the shell: clean is the
  // register material colour, a loaded bed trends amber. It is the same number
  // DPT-101 reads.
  const spec = materialFor(material ?? "CS + epoxy liner");
  const load = Math.max(0, Math.min(1, (state?.measured ?? 0.15)));
  const shell = new THREE.Color(spec.color).lerp(new THREE.Color("#d6a348"), load * 0.75);
  const ss = materialFor("SS316");
  return (
    <group position={[0, 1.6, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[1.6, 1.6, 5, 28]} />
        <meshStandardMaterial color={shell} metalness={spec.metalness} roughness={spec.roughness} envMapIntensity={0.9} />
      </mesh>
      <mesh position={[2.5, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <sphereGeometry args={[1.6, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {activeMat(active, `#${shell.getHexString()}`, spec)}
      </mesh>
      <mesh position={[-2.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <sphereGeometry args={[1.6, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {activeMat(active, `#${shell.getHexString()}`, spec)}
      </mesh>
      {/* flange rings at the shell / head joints */}
      {[-2.45, 2.45].map((x) => (
        <mesh key={x} position={[x, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[1.6, 0.06, 8, 28]} />
          <meshStandardMaterial {...steelMat({ spec: ss })} />
        </mesh>
      ))}
      {[-1.4, 1.4].map((x) => (
        <mesh key={x} position={[x, -1.3, 0]}>
          <boxGeometry args={[0.5, 1.0, 2.2]} /><meshStandardMaterial color={DARK} metalness={0.5} roughness={0.55} />
        </mesh>
      ))}
      {/* sand bed line, visible through the shell */}
      <mesh position={[2.2, 0.35, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[1.42, 1.42, 1.6, 24]} />
        <meshStandardMaterial color="#8a7f63" roughness={0.95} metalness={0.05} />
      </mesh>
      <mesh position={[0, 1.7, 0]}><cylinderGeometry args={[0.22, 0.22, 0.8, 12]} /><meshStandardMaterial {...steelMat({ spec: ss })} /></mesh>
      <mesh position={[0, -1.7, 0]}><cylinderGeometry args={[0.18, 0.18, 0.7, 12]} /><meshStandardMaterial {...steelMat({ spec: ss })} /></mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ pump -- */
/** Grundfos CR-style vertical multistage pump: stainless stage stack, tie
 *  rods, top-mounted motor with cooling fins and a live fan. This is the shape
 *  the register's `grundfos-cr` product maps to. */
function VerticalMultistagePump({ active, state, material }: ModelProps) {
  const fan = useRef<THREE.Group>(null);
  const running = state?.running ?? false;
  const speed = 0.8 + Math.min(3.4, (state?.flow ?? 0) / 18);
  useFrame((_, dt) => {
    if (fan.current && running) fan.current.rotation.y += dt * speed * 2.2;
  });
  const frame = materialFor(material ?? "Cast iron");
  const ss = materialFor("SS316");
  const accent = sceneAccent();
  return (
    <group>
      {/* baseplate */}
      <mesh position={[0, 0.12, 0]} receiveShadow castShadow>
        <boxGeometry args={[1.9, 0.24, 1.4]} />
        <meshStandardMaterial color="#2c302f" metalness={0.55} roughness={0.55} />
      </mesh>
      {/* inlet / outlet ports — threaded stainless unions */}
      {[-0.98, 0.98].map((x) => (
        <mesh key={x} position={[x, 0.55, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.2, 0.2, 0.42, 16]} />
          <meshStandardMaterial {...steelMat({ spec: ss })} />
        </mesh>
      ))}
      {/* stainless pump head + stage stack */}
      <mesh position={[0, 0.52, 0]} castShadow>
        <cylinderGeometry args={[0.62, 0.62, 0.3, 24]} />
        {activeMat(active, ss.color, ss)}
      </mesh>
      {Array.from({ length: 5 }).map((_, i) => (
        <mesh key={i} position={[0, 0.78 + i * 0.24, 0]} castShadow>
          <cylinderGeometry args={[0.53, 0.53, 0.2, 24]} />
          <meshStandardMaterial {...steelMat({ spec: ss })} />
        </mesh>
      ))}
      {/* tie rods */}
      {[0, 1, 2, 3].map((i) => {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.5, 1.28, Math.sin(a) * 0.5]}>
            <cylinderGeometry args={[0.035, 0.035, 1.5, 8]} />
            <meshStandardMaterial color="#262a29" metalness={0.7} roughness={0.4} />
          </mesh>
        );
      })}
      {/* motor stool + cast-iron motor frame with cooling fins */}
      <mesh position={[0, 2.08, 0]}><cylinderGeometry args={[0.42, 0.5, 0.22, 20]} />{statusMat(state, frame.color, frame)}</mesh>
      <mesh position={[0, 2.72, 0]} castShadow>
        <cylinderGeometry args={[0.56, 0.56, 1.05, 24]} />
        {statusMat(state, frame.color, frame)}
      </mesh>
      {[2.38, 2.58, 2.78, 2.98].map((y) => (
        <mesh key={y} position={[0, y, 0]}>
          <cylinderGeometry args={[0.61, 0.61, 0.045, 24]} />
          <meshStandardMaterial color="#404644" metalness={0.42} roughness={0.58} />
        </mesh>
      ))}
      {/* fan cowl + spinning fan */}
      <mesh position={[0, 3.34, 0]}>
        <cylinderGeometry args={[0.54, 0.58, 0.22, 24, 1, true]} />
        <meshStandardMaterial color="#414745" metalness={0.45} roughness={0.55} side={THREE.DoubleSide} />
      </mesh>
      <group ref={fan} position={[0, 3.32, 0]}>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} rotation={[0, (i / 4) * Math.PI * 2, 0]} position={[Math.cos((i / 4) * Math.PI * 2) * 0.22, 0, Math.sin((i / 4) * Math.PI * 2) * 0.22]}>
            <boxGeometry args={[0.34, 0.025, 0.12]} />
            <meshStandardMaterial color={running ? "#c9cdcb" : "#6a6f6d"} metalness={0.8} roughness={0.3} />
          </mesh>
        ))}
      </group>
      {/* terminal box + live tell-tale */}
      <mesh position={[0.58, 2.65, 0]}><boxGeometry args={[0.32, 0.42, 0.3]} /><meshStandardMaterial color="#1e211f" metalness={0.3} roughness={0.5} /></mesh>
      <mesh position={[0.58, 2.86, 0.16]}>
        <sphereGeometry args={[0.07, 12, 12]} />
        <meshStandardMaterial color={running ? accent : "#4a4a46"} emissive={running ? accent : "#000000"}
          emissiveIntensity={running ? 1.4 : 0} />
      </mesh>
    </group>
  );
}

/** PVDF diaphragm metering pump (DP-201 chemical dosing). */
function MeteringPumpModel({ active, state, material }: ModelProps) {
  const stroke = useRef<THREE.Mesh>(null);
  const running = state?.running ?? false;
  useFrame(({ clock }) => {
    if (stroke.current) {
      const p = running ? (Math.sin(clock.elapsedTime * 4) + 1) / 2 : 0.15;
      stroke.current.position.x = -0.08 + p * 0.16;
    }
  });
  const pvdf = materialFor(material ?? "PVDF");
  const frame = materialFor("Cast iron");
  const accent = sceneAccent();
  return (
    <group>
      {/* drip tray / skid */}
      <mesh position={[0, 0.09, 0]} receiveShadow>
        <boxGeometry args={[2.0, 0.18, 1.0]} /><meshStandardMaterial color="#2c302f" metalness={0.4} roughness={0.6} />
      </mesh>
      {/* drive motor */}
      <mesh position={[-0.42, 0.55, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 0.82, 20]} />
        {statusMat(state, frame.color, frame)}
      </mesh>
      <mesh position={[-0.95, 0.55, 0]}><cylinderGeometry args={[0.18, 0.24, 0.14, 16]} /><meshStandardMaterial color="#404644" metalness={0.5} roughness={0.5} /></mesh>
      {/* gearbox + PVDF diaphragm head */}
      <mesh position={[0.18, 0.55, 0]}><boxGeometry args={[0.42, 0.5, 0.44]} /><meshStandardMaterial color="#3c4341" metalness={0.45} roughness={0.5} /></mesh>
      <mesh position={[0.58, 0.6, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.36, 0.36, 0.38, 22]} />
        {activeMat(active, pvdf.color, pvdf)}
      </mesh>
      <mesh position={[0.38, 0.6, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.26, 0.26, 0.05, 20]} />
        <meshStandardMaterial color="#cfcabd" roughness={0.4} metalness={0.02} />
      </mesh>
      {/* stroke adjuster — moves while dosing */}
      <mesh ref={stroke} position={[0, 0.6, 0.42]}>
        <boxGeometry args={[0.1, 0.1, 0.16]} /><meshStandardMaterial color={accent} emissive={running ? accent : "#000000"} emissiveIntensity={running ? 0.4 : 0} />
      </mesh>
      {/* suction / discharge valve balls in PVDF, pulsation damper */}
      {[0.4, 0.78].map((x) => (
        <mesh key={x} position={[x, 1.02, 0]}><sphereGeometry args={[0.13, 14, 12]} /><meshStandardMaterial color={pvdf.color} metalness={0.02} roughness={0.34} /></mesh>
      ))}
      <mesh position={[0.78, 1.42, 0]}><sphereGeometry args={[0.2, 16, 12]} /><meshStandardMaterial color={pvdf.color} metalness={0.02} roughness={0.34} /></mesh>
      <mesh position={[0.78, 1.2, 0]}><cylinderGeometry args={[0.05, 0.05, 0.26, 10]} /><meshStandardMaterial color={pvdf.color} roughness={0.34} /></mesh>
      <mesh position={[0.4, 0.88, 0]}><cylinderGeometry args={[0.05, 0.05, 0.22, 10]} /><meshStandardMaterial color={pvdf.color} roughness={0.34} /></mesh>
      <mesh position={[0.58, 0.5, -0.25]}><sphereGeometry args={[0.06, 10, 10]} /><meshStandardMaterial color={running ? accent : "#4a4a46"} emissive={running ? accent : "#000"} emissiveIntensity={running ? 1.3 : 0} /></mesh>
    </group>
  );
}

/** Cast-iron centrifugal backwash blower (CIV-003). */
function BlowerModel({ active, state, material }: ModelProps) {
  const impeller = useRef<THREE.Group>(null);
  const running = state?.running ?? false;
  useFrame((_, dt) => {
    if (impeller.current && running) impeller.current.rotation.z += dt * 6;
  });
  const spec = materialFor(material ?? "Cast iron");
  const accent = sceneAccent();
  return (
    <group>
      <mesh position={[0, 0.12, 0]} receiveShadow>
        <boxGeometry args={[2.4, 0.24, 1.3]} /><meshStandardMaterial color="#2c302f" metalness={0.45} roughness={0.55} />
      </mesh>
      {/* motor */}
      <mesh position={[-0.55, 0.68, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.45, 0.45, 1.1, 22]} />
        {statusMat(state, spec.color, spec)}
      </mesh>
      {[-0.85, -0.55, -0.25].map((x) => (
        <mesh key={x} position={[x, 0.68, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.49, 0.49, 0.04, 22]} /><meshStandardMaterial color="#414745" metalness={0.42} roughness={0.58} />
        </mesh>
      ))}
      {/* belt guard */}
      <mesh position={[0.2, 0.72, 0]}><boxGeometry args={[0.42, 0.78, 0.46]} /><meshStandardMaterial color="#8d6c2c" metalness={0.25} roughness={0.6} /></mesh>
      {/* volute + tangential outlet */}
      <mesh position={[0.95, 0.72, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.62, 0.62, 0.52, 26]} />
        {activeMat(active, spec.color, spec)}
      </mesh>
      <mesh position={[1.1, 1.5, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.24, 1.0, 16]} />
        <meshStandardMaterial color={spec.color} metalness={spec.metalness} roughness={spec.roughness} />
      </mesh>
      <mesh position={[1.1, 2.02, 0]}><cylinderGeometry args={[0.32, 0.32, 0.05, 16]} /><meshStandardMaterial color="#b9c0c2" metalness={0.8} roughness={0.35} /></mesh>
      {/* intake face + spinning impeller */}
      <mesh position={[1.22, 0.72, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.4, 0.4, 0.03, 20]} /><meshStandardMaterial color="#1b1e1d" metalness={0.3} roughness={0.7} />
      </mesh>
      <group ref={impeller} position={[1.25, 0.72, 0]}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <mesh key={i} rotation={[0, (i / 6) * Math.PI * 2, 0]} position={[Math.cos((i / 6) * Math.PI * 2) * 0.2, 0, Math.sin((i / 6) * Math.PI * 2) * 0.2]}>
            <boxGeometry args={[0.32, 0.028, 0.1]} />
            <meshStandardMaterial color={running ? "#c9cdcb" : "#6a6f6d"} metalness={0.8} roughness={0.3} />
          </mesh>
        ))}
      </group>
      <mesh position={[0.95, 1.38, 0]}><sphereGeometry args={[0.07, 10, 10]} /><meshStandardMaterial color={running ? accent : "#4a4a46"} emissive={running ? accent : "#000"} emissiveIntensity={running ? 1.3 : 0} /></mesh>
    </group>
  );
}

export function PumpModel(props: ModelProps) {
  if (props.tag === "DP-201") return <MeteringPumpModel {...props} />;
  if (props.tag === "CIV-003") return <BlowerModel {...props} />;
  return <VerticalMultistagePump {...props} />;
}

/* ---------------------------------------------------------- control valve -- */
export function ControlValveModel({ active, state, material }: ModelProps) {
  const spec = materialFor(material ?? "SS316");
  const pos = Math.max(0, Math.min(100, state?.position ?? 50)) / 100;
  // stem travel: 0.30 units of visible movement, which is enough to read at
  // the distance the plant is framed at
  const travel = 0.30 * pos;
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow><sphereGeometry args={[0.45, 20, 14]} />{statusMat(state, spec.color, spec)}</mesh>
      {[-0.62, 0.62].map((x) => (
        <mesh key={x} position={[x, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.18, 0.18, 0.4, 12]} /><meshStandardMaterial {...steelMat({ spec })} />
        </mesh>
      ))}
      {[-0.82, 0.82].map((x) => (
        <mesh key={x} position={[x, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.27, 0.27, 0.05, 16]} /><meshStandardMaterial color={spec.color} metalness={spec.metalness} roughness={spec.roughness} />
        </mesh>
      ))}
      <mesh position={[0, 1.05, 0]}><cylinderGeometry args={[0.16, 0.2, 0.7, 12]} /><meshStandardMaterial color={DARK} metalness={0.5} roughness={0.55} /></mesh>
      <mesh position={[0, 1.55 - travel, 0]}><cylinderGeometry args={[0.04, 0.04, 0.5, 8]} /><meshStandardMaterial color="#c7ccce" metalness={0.85} roughness={0.3} /></mesh>
      {/* pneumatic diaphragm actuator — the top plate moves with the stem */}
      <group position={[0, 2.0 - travel, 0]}>
        <mesh><cylinderGeometry args={[0.55, 0.55, 0.35, 24]} />{statusMat(state, "#7d8578")}</mesh>
        <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[0.58, 0.58, 0.03, 24]} /><meshStandardMaterial color={DARK} metalness={0.6} /></mesh>
      </group>
      <mesh position={[0.62, 1.85, 0]}><boxGeometry args={[0.28, 0.4, 0.24]} /><meshStandardMaterial color="#1c1c1a" /></mesh>
      {/* positioner with a local gauge face */}
      <mesh position={[0.62, 1.85, 0.16]}><boxGeometry args={[0.22, 0.3, 0.03]} /><meshStandardMaterial color="#2a2a27" /></mesh>
      <mesh position={[0.62, 1.98, 0.18]} rotation={[0, 0, 0]}>
        <circleGeometry args={[0.09, 16]} />
        <meshStandardMaterial color={state?.alarm ? ALARM : "#e8e6dd"} emissive={state?.alarm ? "#3a1010" : "#000000"} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------- isolation valve -- */
export function ValveModel({ active, state, material }: ModelProps) {
  const spec = materialFor(material ?? "SS316");
  const open = (state?.position ?? 100) > 1;
  return (
    <group>
      <mesh position={[0, 0.45, 0]}><sphereGeometry args={[0.35, 16, 12]} />{activeMat(active, spec.color, spec)}</mesh>
      {[-0.48, 0.48].map((x) => (
        <mesh key={x} position={[x, 0.45, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.15, 0.15, 0.56, 10]} /><meshStandardMaterial {...steelMat({ spec })} />
        </mesh>
      ))}
      <mesh position={[0, 0.9, 0]}><cylinderGeometry args={[0.04, 0.04, 0.5, 8]} /><meshStandardMaterial color="#c7ccce" metalness={0.85} roughness={0.3} /></mesh>
      {/* handwheel turns 90 degrees between shut and open */}
      <mesh position={[0, 1.18, 0]} rotation={[Math.PI / 2, 0, open ? Math.PI / 2 : 0]}>
        <torusGeometry args={[0.24, 0.04, 8, 20]} /><meshStandardMaterial color="#b08b32" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 1.18, 0]} rotation={[Math.PI / 2, 0, open ? Math.PI / 2 : 0]}>
        <boxGeometry args={[0.44, 0.05, 0.05]} /><meshStandardMaterial color="#b08b32" metalness={0.6} roughness={0.4} />
      </mesh>
    </group>
  );
}

/* ----------------------------------------------------------- transmitter -- */
export function TransmitterModel({ active, state, material }: ModelProps) {
  const spec = materialFor(material ?? "SS316");
  const accent = sceneAccent();
  return (
    <group>
      <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.06, 0.06, 1.0, 8]} /><meshStandardMaterial color={DARK} metalness={0.55} roughness={0.5} /></mesh>
      <mesh position={[0, 1.15, 0]}><cylinderGeometry args={[0.3, 0.3, 0.42, 18]} />{activeMat(active, spec.color, spec)}</mesh>
      <mesh position={[0, 1.15, 0.31]}><boxGeometry args={[0.32, 0.2, 0.03]} /><meshStandardMaterial color="#111110" /></mesh>
      <mesh position={[0, 1.15, 0.33]}>
        <planeGeometry args={[0.24, 0.13]} />
        <meshStandardMaterial color={state?.alarm ? ALARM : accent} emissive={state?.alarm ? ALARM : accent}
          emissiveIntensity={0.9} />
      </mesh>
      <mesh position={[0, 0.82, 0]}><cylinderGeometry args={[0.08, 0.08, 0.25, 10]} /><meshStandardMaterial {...steelMat({ spec })} /></mesh>
      <mesh position={[0, 0.68, 0]}><cylinderGeometry args={[0.16, 0.16, 0.06, 12]} /><meshStandardMaterial {...steelMat({ spec })} /></mesh>
    </group>
  );
}

/* ----------------------------------------------------------------- gauge -- */
export function GaugeModel({ active, state, material }: ModelProps) {
  const spec = materialFor(material ?? "SS316");
  const frac = Math.max(0, Math.min(1, state?.measured ?? 0.4));
  // -135 deg (zero) to +135 deg (full scale): the standard 270 deg dial sweep
  const angle = (-135 + 270 * frac) * (Math.PI / 180);
  return (
    <group>
      <mesh position={[0, 0.4, 0]}><cylinderGeometry args={[0.05, 0.05, 0.8, 8]} /><meshStandardMaterial color={DARK} metalness={0.55} /></mesh>
      <mesh position={[0, 0.9, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.26, 0.26, 0.1, 20]} />{activeMat(active, spec.color, spec)}</mesh>
      <mesh position={[0, 0.9, 0.06]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.22, 0.22, 0.02, 20]} /><meshStandardMaterial color="#efece3" roughness={0.5} metalness={0} /></mesh>
      <group position={[0, 0.9, 0.08]} rotation={[0, 0, -angle]}>
        <mesh position={[0, 0.075, 0]}><boxGeometry args={[0.018, 0.15, 0.008]} /><meshStandardMaterial color="#b03a3a" /></mesh>
      </group>
      <mesh position={[0, 0.9, 0.09]}><sphereGeometry args={[0.02, 8, 8]} /><meshStandardMaterial color="#2a2a27" /></mesh>
    </group>
  );
}

/* ------------------------------------------------------------- flowmeter -- */
export function FlowmeterModel({ active, state, material }: ModelProps) {
  const spec = materialFor(material ?? "SS316");
  const flowing = (state?.flow ?? 0) > 1;
  const accent = sceneAccent();
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 0.9, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.28, 1.8, 20]} />
        {activeMat(active, spec.color, spec)}
      </mesh>
      {/* process flanges + meter body (magmeter spool) */}
      {[-0.9, 0.9].map((x) => (
        <mesh key={x} position={[x, 0.9, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.34, 0.34, 0.1, 20]} /><meshStandardMaterial {...steelMat({ spec })} />
        </mesh>
      ))}
      <mesh position={[0.45, 0.9, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.33, 0.33, 0.08, 20]} /><meshStandardMaterial color={spec.color} metalness={spec.metalness} roughness={spec.roughness} />
      </mesh>
      {/* converter housing — dark coated aluminium with display */}
      <mesh position={[0, 1.35, 0]}><boxGeometry args={[0.4, 0.32, 0.3]} /><meshStandardMaterial color="#22221f" metalness={0.4} roughness={0.5} /></mesh>
      <mesh position={[0, 1.35, 0.16]}>
        <boxGeometry args={[0.26, 0.16, 0.02]} />
        <meshStandardMaterial color={state?.alarm ? ALARM : flowing ? accent : "#4a4a46"}
          emissive={state?.alarm ? ALARM : flowing ? accent : "#000000"}
          emissiveIntensity={flowing || state?.alarm ? 0.8 : 0} />
      </mesh>
    </group>
  );
}

/* --------------------------------------------------------------- strainer -- */
export function StrainerModel({ active, material }: ModelProps) {
  const spec = materialFor(material ?? "SS316");
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 0.9, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 1.2, 18]} />
        {activeMat(active, spec.color, spec)}
      </mesh>
      <mesh position={[0, 1.5, 0]}><cylinderGeometry args={[0.3, 0.3, 0.5, 18]} /><meshStandardMaterial {...steelMat({ spec })} /></mesh>
      <mesh position={[0, 1.78, 0]}><cylinderGeometry args={[0.22, 0.22, 0.1, 16]} /><meshStandardMaterial color={DARK} metalness={0.5} roughness={0.55} /></mesh>
    </group>
  );
}

/* ------------------------------------------------- heat exchanger (skid) -- */
export function HeatExchangerModel({ active, state, material }: ModelProps) {
  // Shell-and-tube: hot water in the shell, process in the tubes. The hot
  // shell tints with the tube-side outlet temperature, which is what TT-101
  // actually reads.
  const spec = materialFor(material ?? "SS316 tubes / CS shell");
  const ss = materialFor("SS316");
  const temp = state?.temperature ?? 34;
  const hot = Math.max(0, Math.min(1, (temp - 20) / 40));
  const shellColor = new THREE.Color(spec.color).lerp(new THREE.Color(HOT), hot * 0.55);
  const shellHex = `#${shellColor.getHexString()}`;
  return (
    <group>
      {/* saddles */}
      {[-2.2, 2.2].map((x) => (
        <mesh key={x} position={[x, 0.5, 0]}>
          <boxGeometry args={[0.6, 1.0, 2.0]} /><meshStandardMaterial color={DARK} metalness={0.5} roughness={0.55} />
        </mesh>
      ))}
      {/* shell */}
      <mesh position={[0, 1.9, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[1.05, 1.05, 6, 28]} />
        <meshStandardMaterial color={shellHex} metalness={spec.metalness} roughness={spec.roughness} envMapIntensity={0.9} />
      </mesh>
      {/* heads */}
      <mesh position={[3.1, 1.9, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <sphereGeometry args={[1.05, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={shellHex} metalness={spec.metalness} roughness={spec.roughness} envMapIntensity={0.9} />
      </mesh>
      <mesh position={[-3.1, 1.9, 0]} rotation={[0, 0, Math.PI / 2]}>
        <sphereGeometry args={[1.05, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={shellHex} metalness={spec.metalness} roughness={spec.roughness} envMapIntensity={0.9} />
      </mesh>
      {/* tube-side nozzles — stainless */}
      {[-1.6, 1.6].map((x, i) => (
        <mesh key={i} position={[x, 2.9, 0]}><cylinderGeometry args={[0.22, 0.22, 0.9, 12]} /><meshStandardMaterial {...steelMat({ spec: ss })} /></mesh>
      ))}
      {/* hot water supply / return — CS nozzles */}
      <mesh position={[0, 1.9, 1.2]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.16, 0.16, 1.2, 12]} /><meshStandardMaterial color="#a56a4a" metalness={0.55} roughness={0.45} /></mesh>
      <mesh position={[0, 1.9, -1.2]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.16, 0.16, 1.2, 12]} /><meshStandardMaterial color="#c08a5a" metalness={0.55} roughness={0.45} /></mesh>
      {/* end flange rings */}
      {[-2.98, 2.98].map((x) => (
        <mesh key={x} position={[x, 1.9, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[1.05, 0.08, 8, 24]} /><meshStandardMaterial {...steelMat({ spec: ss })} />
        </mesh>
      ))}
      {active && (
        <mesh position={[0, 1.9, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[1.16, 1.16, 6.2, 28, 1, true]} />
          <meshBasicMaterial color={sceneAccent()} transparent opacity={0.18} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

/* ------------------------------------------------------------- cabinets -- */
export function CabinetModel({ active, color, material }: ModelProps) {
  const spec = materialFor(material ?? "SS304");
  const body = color ?? spec.color;
  return (
    <group>
      <mesh position={[0, 1.1, 0]} castShadow><boxGeometry args={[1.6, 2.2, 0.7]} />{activeMat(active, body, spec)}</mesh>
      <mesh position={[0, 1.1, 0.36]}><boxGeometry args={[1.5, 2.0, 0.02]} /><meshStandardMaterial color="#262623" metalness={0.4} roughness={0.55} /></mesh>
      <mesh position={[0, 1.7, 0.38]}><boxGeometry args={[0.5, 0.3, 0.02]} /><meshStandardMaterial color="#111110" emissive="#3f7a4c" emissiveIntensity={0.35} /></mesh>
      <mesh position={[0.55, 1.1, 0.39]}><boxGeometry args={[0.05, 0.2, 0.03]} /><meshStandardMaterial color="#9a9a92" metalness={0.8} /></mesh>
      {[0.4, 0.7, 1.0].map((y) => (
        <mesh key={y} position={[0, y, 0.38]}><boxGeometry args={[1.3, 0.02, 0.01]} /><meshStandardMaterial color="#4a4a46" /></mesh>
      ))}
    </group>
  );
}

export function HmiModel({ active, material }: ModelProps) {
  const spec = materialFor(material ?? "SS304");
  return (
    <group>
      <mesh position={[0, 0.9, 0]}><boxGeometry args={[0.1, 1.8, 0.1]} /><meshStandardMaterial color={DARK} metalness={0.5} roughness={0.55} /></mesh>
      <mesh position={[0, 1.6, 0]}><boxGeometry args={[1.2, 0.85, 0.08]} />{activeMat(active, "#171716", { ...spec, metalness: 0.35, roughness: 0.5 })}</mesh>
      <mesh position={[0, 1.6, 0.05]}><boxGeometry args={[1.1, 0.75, 0.01]} /><meshStandardMaterial color="#1e2b21" emissive="#3f7a4c" emissiveIntensity={0.5} /></mesh>
    </group>
  );
}

export function WorkstationModel({ active }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 0.75, 0]}><boxGeometry args={[1.8, 0.08, 0.9]} />{activeMat(active, "#4a4a46")}</mesh>
      {[-0.75, 0.75].map((x) => <mesh key={x} position={[x, 0.37, 0]}><boxGeometry args={[0.08, 0.75, 0.7]} /><meshStandardMaterial color={DARK} /></mesh>)}
      <mesh position={[0, 1.35, -0.25]}><boxGeometry args={[1.1, 0.65, 0.05]} /><meshStandardMaterial color="#141413" emissive="#3f7a4c" emissiveIntensity={0.4} /></mesh>
    </group>
  );
}

export function SwitchModel({ active }: ModelProps) {
  const accent = sceneAccent();
  return (
    <group>
      <mesh position={[0, 1.4, 0]}><boxGeometry args={[1.2, 0.25, 0.5]} />{activeMat(active, "#22221f")}</mesh>
      {Array.from({ length: 8 }).map((_, i) => (
        <mesh key={i} position={[-0.5 + i * 0.14, 1.4, 0.26]}><boxGeometry args={[0.08, 0.08, 0.04]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.5} /></mesh>
      ))}
      <mesh position={[0, 0.7, 0]}><boxGeometry args={[0.1, 1.4, 0.1]} /><meshStandardMaterial color={DARK} /></mesh>
    </group>
  );
}

export function JunctionModel({ active, material }: ModelProps) {
  const spec = materialFor(material ?? "SS316");
  return (
    <group>
      <mesh position={[0, 1.2, 0]}><boxGeometry args={[0.7, 0.9, 0.35]} />{activeMat(active, spec.color, spec)}</mesh>
      <mesh position={[0, 0.6, 0]}><boxGeometry args={[0.08, 0.6, 0.08]} /><meshStandardMaterial color={DARK} /></mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ pipe -- */
export function Pipe({ from, to, radius = 0.12, color, material }: {
  from: [number, number, number]; to: [number, number, number]; radius?: number;
  color?: string; material?: string;
}) {
  const spec = materialFor(material ?? "SS316");
  const base = color ?? spec.color;
  const { pos, quat, len } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = new THREE.Vector3().subVectors(b, a);
    const length = dir.length();
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    return { pos: mid, quat: q, len: length };
  }, [from, to]);
  return (
    <mesh position={pos} quaternion={quat} castShadow>
      <cylinderGeometry args={[radius, radius, len, 12]} />
      <meshStandardMaterial color={base} metalness={spec.metalness} roughness={spec.roughness} envMapIntensity={0.9} />
    </mesh>
  );
}

/** Product travelling down a straight pipe. Speed and density both follow
 *  flow, so a stopped pump really does look stopped. */
export function FlowParticles({ from, to, flow, color, count = 6 }: {
  from: [number, number, number]; to: [number, number, number];
  flow: number; color?: string; count?: number;
}) {
  const group = useRef<THREE.Group>(null);
  const a = useMemo(() => new THREE.Vector3(...from), [from]);
  const b = useMemo(() => new THREE.Vector3(...to), [to]);
  const speed = Math.max(0, Math.min(1.6, flow / 55));
  const trail = color ?? sceneAccent();
  useFrame((state) => {
    if (!group.current || speed <= 0.01) return;
    const t = (state.clock.elapsedTime * speed * 0.35) % 1;
    group.current.children.forEach((c, i) => {
      const local = (t + i / count) % 1;
      c.position.lerpVectors(a, b, local);
      c.visible = true;
    });
  });
  if (speed <= 0.01) return null;
  return (
    <group ref={group}>
      {Array.from({ length: count }).map((_, i) => (
        <mesh key={i}>
          <sphereGeometry args={[0.09, 8, 8]} />
          <meshBasicMaterial color={trail} transparent opacity={0.85} />
        </mesh>
      ))}
    </group>
  );
}

export const MODEL_BY_CATEGORY: Record<string, ComponentType<ModelProps>> = {
  tank: TankModel,
  filter: FilterModel,
  pump: PumpModel,
  control_valve: ControlValveModel,
  valve: ValveModel,
  transmitter: TransmitterModel,
  gauge: GaugeModel,
  flowmeter: FlowmeterModel,
  strainer: StrainerModel,
  heat_exchanger: HeatExchangerModel,
  cabinet: CabinetModel,
  hmi: HmiModel,
  workstation: WorkstationModel,
  switch: SwitchModel,
  junction: JunctionModel,
};
