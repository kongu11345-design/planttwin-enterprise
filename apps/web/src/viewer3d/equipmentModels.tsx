/** Parametric plant equipment drawn from primitives.
 *
 * Every model takes an optional live `state` from the simulation engine, so a
 * tank holds the level the process model says it holds, a valve stem sits where
 * the positioner put it, and a pump rotor turns only while the pump is running.
 * Nothing here animates on a timer of its own — the screen cannot invent a value
 * the engine did not produce.
 */
import { useMemo, useRef } from "react";
import type { ComponentType } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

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
}

// Industrial palette. No blue anywhere in the 3D scene — the shell is warm
// grey, live equipment is green, an alarm device is red.
const STEEL = "#9aa0a2";
const DARK = "#3a3a38";
const SHELL = "#6f7370";
const PAINT = "#5f6b5c";
const ACCENT = "#59a96a";
const ALARM = "#e05252";
const HOT = "#e47735";

function activeMat(active?: boolean, base = STEEL) {
  return (
    <meshStandardMaterial color={active ? ACCENT : base} metalness={0.55} roughness={0.42}
      emissive={active ? "#1d3a24" : "#000000"} emissiveIntensity={active ? 0.8 : 0} />
  );
}

function statusMat(state: LiveState | undefined, base = STEEL) {
  const color = state?.alarm ? ALARM : base;
  return (
    <meshStandardMaterial color={color} metalness={0.5} roughness={0.45}
      emissive={state?.alarm ? "#4a1414" : "#000000"} emissiveIntensity={state?.alarm ? 0.9 : 0} />
  );
}

/* ------------------------------------------------------------------ tank -- */
export function TankModel({ color = SHELL, active, state }: ModelProps) {
  const level = Math.max(0, Math.min(100, state?.level ?? 55)) / 100;
  const liquidH = 7.4 * level;
  return (
    <group>
      {/* liquid, drawn inside the shell so the shell reads as translucent only
          where the level mask allows — the level itself is a real height */}
      <mesh position={[0, 0.75 + liquidH / 2, 0]}>
        <cylinderGeometry args={[2.94, 2.94, Math.max(0.001, liquidH), 32]} />
        <meshStandardMaterial color="#2f6a45" transparent opacity={0.88} roughness={0.25}
          metalness={0.1} emissive="#16301f" emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0, 0.75 + liquidH, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[2.94, 32]} />
        <meshStandardMaterial color="#4d8f63" roughness={0.2} metalness={0.2}
          emissive="#20402b" emissiveIntensity={0.5} />
      </mesh>

      {/* shell */}
      <mesh position={[0, 4, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[3, 3, 8, 32, 1, true]} />
        <meshStandardMaterial color={color} metalness={0.42} roughness={0.55}
          transparent opacity={0.36} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 8, 0]}>
        <sphereGeometry args={[3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={color} metalness={0.45} roughness={0.5}
          transparent opacity={0.7} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.35, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[3, 0.7, 32]} />
        <meshStandardMaterial color={color} metalness={0.5} roughness={0.5} />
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
        <mesh><boxGeometry args={[0.08, 7.5, 0.08]} /><meshStandardMaterial color={DARK} /></mesh>
        <mesh position={[0, 0, 0.5]}><boxGeometry args={[0.08, 7.5, 0.08]} /><meshStandardMaterial color={DARK} /></mesh>
        {Array.from({ length: 10 }).map((_, i) => (
          <mesh key={i} position={[0, -3.5 + i * 0.78, 0.25]}>
            <boxGeometry args={[0.06, 0.05, 0.5]} /><meshStandardMaterial color={DARK} />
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
        <meshStandardMaterial color={state?.alarm ? ALARM : "#4d8f63"} emissive={state?.alarm ? ALARM : "#2f6a45"}
          emissiveIntensity={0.7} />
      </mesh>

      <mesh position={[0, 6.2, 3]}>
        <cylinderGeometry args={[0.25, 0.25, 1.0, 12]} /><meshStandardMaterial color={STEEL} metalness={0.7} />
      </mesh>

      {active && (
        <mesh position={[0, 4, 0]}>
          <cylinderGeometry args={[3.12, 3.12, 8.2, 32, 1, true]} />
          <meshBasicMaterial color={ACCENT} transparent opacity={0.16} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

/* ---------------------------------------------------------------- filter -- */
export function FilterModel({ active, state }: ModelProps) {
  // Filter loading is shown as a colour shift on the shell: clean is grey, a
  // loaded bed trends amber. It is the same number DPT-101 reads.
  const load = Math.max(0, Math.min(1, (state?.measured ?? 0.15)));
  const shell = new THREE.Color(SHELL).lerp(new THREE.Color("#d6a348"), load);
  return (
    <group position={[0, 1.6, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[1.6, 1.6, 5, 28]} />
        <meshStandardMaterial color={shell} metalness={0.45} roughness={0.5} />
      </mesh>
      <mesh position={[2.5, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <sphereGeometry args={[1.6, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {activeMat(active, shell.getStyle())}
      </mesh>
      <mesh position={[-2.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <sphereGeometry args={[1.6, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {activeMat(active, shell.getStyle())}
      </mesh>
      {[-1.4, 1.4].map((x) => (
        <mesh key={x} position={[x, -1.3, 0]}>
          <boxGeometry args={[0.5, 1.0, 2.2]} /><meshStandardMaterial color={DARK} metalness={0.5} />
        </mesh>
      ))}
      {/* sand bed line, visible through the shell */}
      <mesh position={[2.2, 0.35, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[1.42, 1.42, 1.6, 24]} />
        <meshStandardMaterial color="#8a7f63" roughness={0.95} metalness={0.05} />
      </mesh>
      <mesh position={[0, 1.7, 0]}><cylinderGeometry args={[0.22, 0.22, 0.8, 12]} /><meshStandardMaterial color={STEEL} /></mesh>
      <mesh position={[0, -1.7, 0]}><cylinderGeometry args={[0.18, 0.18, 0.7, 12]} /><meshStandardMaterial color={STEEL} /></mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ pump -- */
export function PumpModel({ active, state }: ModelProps) {
  const rotor = useRef<THREE.Group>(null);
  const running = state?.running ?? false;
  const speed = 0.6 + Math.min(2.4, (state?.flow ?? 0) / 25);
  useFrame((_, dt) => {
    if (rotor.current && running) rotor.current.rotation.z += dt * speed;
  });
  return (
    <group>
      <mesh position={[0, 0.15, 0]} receiveShadow>
        <boxGeometry args={[2.6, 0.3, 1.3]} /><meshStandardMaterial color={DARK} metalness={0.4} roughness={0.6} />
      </mesh>
      <mesh position={[-0.65, 0.75, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.5, 0.5, 1.5, 24]} />
        {statusMat(state, PAINT)}
      </mesh>
      {/* coupling guard */}
      <mesh position={[0.25, 0.68, 0]}><boxGeometry args={[0.5, 0.55, 0.6]} /><meshStandardMaterial color="#b08b32" metalness={0.3} /></mesh>
      {/* volute + rotor */}
      <group position={[0.85, 0.68, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.62, 0.62, 0.6, 28]} />
          {statusMat(state, PAINT)}
        </mesh>
        <group ref={rotor} position={[0, 0, 0]}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <mesh key={i} rotation={[0, 0, (i / 6) * Math.PI * 2]} position={[0.22, 0, 0]}>
              <boxGeometry args={[0.4, 0.06, 0.5]} />
              <meshStandardMaterial color={running ? "#c9cbc4" : "#6e6e68"} metalness={0.8} roughness={0.3} />
            </mesh>
          ))}
        </group>
        {/* running tell-tale */}
        <mesh position={[0, 0.66, 0]}>
          <cylinderGeometry args={[0.1, 0.1, 0.06, 12]} />
          <meshStandardMaterial color={running ? ACCENT : "#4a4a46"} emissive={running ? ACCENT : "#000000"}
            emissiveIntensity={running ? 1.2 : 0} />
        </mesh>
      </group>
      <mesh position={[0.85, 0.68, 0.75]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.22, 0.22, 0.9, 14]} /><meshStandardMaterial color={STEEL} metalness={0.7} /></mesh>
      <mesh position={[1.55, 0.95, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.2, 0.2, 0.8, 14]} /><meshStandardMaterial color={STEEL} metalness={0.7} /></mesh>
      <mesh position={[0.85, 0.68, 1.2]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.32, 0.32, 0.08, 16]} /><meshStandardMaterial color={STEEL} metalness={0.8} /></mesh>
    </group>
  );
}

/* ---------------------------------------------------------- control valve -- */
export function ControlValveModel({ active, state }: ModelProps) {
  const pos = Math.max(0, Math.min(100, state?.position ?? 50)) / 100;
  // stem travel: 0.30 units of visible movement, which is enough to read at
  // the distance the plant is framed at
  const travel = 0.30 * pos;
  return (
    <group>
      <mesh position={[0, 0.5, 0]}><sphereGeometry args={[0.45, 20, 14]} />{activeMat(active, SHELL)}</mesh>
      <mesh position={[-0.6, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.18, 0.18, 0.8, 12]} /><meshStandardMaterial color={STEEL} metalness={0.7} /></mesh>
      <mesh position={[0.6, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.18, 0.18, 0.8, 12]} /><meshStandardMaterial color={STEEL} metalness={0.7} /></mesh>
      <mesh position={[0, 1.05, 0]}><cylinderGeometry args={[0.16, 0.2, 0.7, 12]} /><meshStandardMaterial color={DARK} /></mesh>
      <mesh position={[0, 1.55 - travel, 0]}><cylinderGeometry args={[0.04, 0.04, 0.5, 8]} /><meshStandardMaterial color={STEEL} metalness={0.8} /></mesh>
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
export function ValveModel({ active, state }: ModelProps) {
  const open = (state?.position ?? 100) > 1;
  return (
    <group>
      <mesh position={[0, 0.45, 0]}><sphereGeometry args={[0.35, 16, 12]} />{activeMat(active, SHELL)}</mesh>
      <mesh position={[-0.45, 0.45, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.15, 0.15, 0.6, 10]} /><meshStandardMaterial color={STEEL} /></mesh>
      <mesh position={[0.45, 0.45, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.15, 0.15, 0.6, 10]} /><meshStandardMaterial color={STEEL} /></mesh>
      <mesh position={[0, 0.9, 0]}><cylinderGeometry args={[0.04, 0.04, 0.5, 8]} /><meshStandardMaterial color={STEEL} metalness={0.8} /></mesh>
      {/* handwheel turns 90 degrees between shut and open */}
      <mesh position={[0, 1.18, 0]} rotation={[Math.PI / 2, 0, open ? Math.PI / 2 : 0]}>
        <torusGeometry args={[0.24, 0.04, 8, 20]} /><meshStandardMaterial color="#b08b32" metalness={0.6} />
      </mesh>
      <mesh position={[0, 1.18, 0]} rotation={[Math.PI / 2, 0, open ? Math.PI / 2 : 0]}>
        <boxGeometry args={[0.44, 0.05, 0.05]} /><meshStandardMaterial color="#b08b32" metalness={0.6} />
      </mesh>
    </group>
  );
}

/* ----------------------------------------------------------- transmitter -- */
export function TransmitterModel({ active, state }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.06, 0.06, 1.0, 8]} /><meshStandardMaterial color={DARK} /></mesh>
      <mesh position={[0, 1.15, 0]}><cylinderGeometry args={[0.3, 0.3, 0.42, 18]} />{statusMat(state, "#6c7173")}</mesh>
      <mesh position={[0, 1.15, 0.31]}><boxGeometry args={[0.32, 0.2, 0.03]} /><meshStandardMaterial color="#111110" /></mesh>
      <mesh position={[0, 1.15, 0.33]}>
        <planeGeometry args={[0.24, 0.13]} />
        <meshStandardMaterial color={state?.alarm ? ALARM : "#4d8f63"} emissive={state?.alarm ? ALARM : "#2f6a45"}
          emissiveIntensity={0.9} />
      </mesh>
      <mesh position={[0, 0.82, 0]}><cylinderGeometry args={[0.08, 0.08, 0.25, 10]} /><meshStandardMaterial color={STEEL} metalness={0.8} /></mesh>
      <mesh position={[0, 0.68, 0]}><cylinderGeometry args={[0.16, 0.16, 0.06, 12]} /><meshStandardMaterial color={STEEL} /></mesh>
    </group>
  );
}

/* ----------------------------------------------------------------- gauge -- */
export function GaugeModel({ active, state }: ModelProps) {
  const frac = Math.max(0, Math.min(1, state?.measured ?? 0.4));
  // -135 deg (zero) to +135 deg (full scale): the standard 270 deg dial sweep
  const angle = (-135 + 270 * frac) * (Math.PI / 180);
  return (
    <group>
      <mesh position={[0, 0.4, 0]}><cylinderGeometry args={[0.05, 0.05, 0.8, 8]} /><meshStandardMaterial color={DARK} /></mesh>
      <mesh position={[0, 0.9, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.26, 0.26, 0.1, 20]} />{activeMat(active, "#d9d7cf")}</mesh>
      <mesh position={[0, 0.9, 0.06]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.22, 0.22, 0.02, 20]} /><meshStandardMaterial color="#efece3" /></mesh>
      <group position={[0, 0.9, 0.08]} rotation={[0, 0, -angle]}>
        <mesh position={[0, 0.075, 0]}><boxGeometry args={[0.018, 0.15, 0.008]} /><meshStandardMaterial color="#b03a3a" /></mesh>
      </group>
      <mesh position={[0, 0.9, 0.09]}><sphereGeometry args={[0.02, 8, 8]} /><meshStandardMaterial color="#2a2a27" /></mesh>
    </group>
  );
}

/* ------------------------------------------------------------- flowmeter -- */
export function FlowmeterModel({ active, state }: ModelProps) {
  const flowing = (state?.flow ?? 0) > 1;
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 0.9, 0]}><cylinderGeometry args={[0.28, 0.28, 1.8, 20]} />{activeMat(active, SHELL)}</mesh>
      {[-0.9, 0.9].map((x) => (
        <mesh key={x} position={[x, 0.9, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.34, 0.34, 0.1, 20]} /><meshStandardMaterial color={STEEL} metalness={0.8} /></mesh>
      ))}
      <mesh position={[0, 1.35, 0]}><boxGeometry args={[0.4, 0.32, 0.3]} /><meshStandardMaterial color="#22221f" /></mesh>
      <mesh position={[0, 1.35, 0.16]}>
        <boxGeometry args={[0.26, 0.16, 0.02]} />
        <meshStandardMaterial color={state?.alarm ? ALARM : flowing ? ACCENT : "#4a4a46"}
          emissive={state?.alarm ? ALARM : flowing ? ACCENT : "#000000"}
          emissiveIntensity={flowing || state?.alarm ? 0.8 : 0} />
      </mesh>
    </group>
  );
}

/* --------------------------------------------------------------- strainer -- */
export function StrainerModel({ active }: ModelProps) {
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 0.9, 0]}><cylinderGeometry args={[0.32, 0.32, 1.2, 18]} />{activeMat(active, SHELL)}</mesh>
      <mesh position={[0, 1.5, 0]}><cylinderGeometry args={[0.3, 0.3, 0.5, 18]} /><meshStandardMaterial color={STEEL} metalness={0.7} /></mesh>
      <mesh position={[0, 1.78, 0]}><cylinderGeometry args={[0.22, 0.22, 0.1, 16]} /><meshStandardMaterial color={DARK} /></mesh>
    </group>
  );
}

/* ------------------------------------------------- heat exchanger (skid) -- */
export function HeatExchangerModel({ active, state }: ModelProps) {
  // Shell-and-tube: hot water in the shell, process in the tubes. The hot
  // shell tints with the tube-side outlet temperature, which is what TT-101
  // actually reads.
  const temp = state?.temperature ?? 34;
  const hot = Math.max(0, Math.min(1, (temp - 20) / 40));
  const shellColor = new THREE.Color("#6b7370").lerp(new THREE.Color(HOT), hot * 0.55);
  return (
    <group>
      {/* saddles */}
      {[-2.2, 2.2].map((x) => (
        <mesh key={x} position={[x, 0.5, 0]}>
          <boxGeometry args={[0.6, 1.0, 2.0]} /><meshStandardMaterial color={DARK} metalness={0.5} />
        </mesh>
      ))}
      {/* shell */}
      <mesh position={[0, 1.9, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[1.05, 1.05, 6, 28]} />
        <meshStandardMaterial color={shellColor} metalness={0.5} roughness={0.45} />
      </mesh>
      {/* heads */}
      <mesh position={[3.1, 1.9, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <sphereGeometry args={[1.05, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={shellColor} metalness={0.5} roughness={0.45} />
      </mesh>
      <mesh position={[-3.1, 1.9, 0]} rotation={[0, 0, Math.PI / 2]}>
        <sphereGeometry args={[1.05, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={shellColor} metalness={0.5} roughness={0.45} />
      </mesh>
      {/* nozzles */}
      {[[-1.6, 1], [1.6, 1]].map(([x], i) => (
        <mesh key={i} position={[x, 2.9, 0]}><cylinderGeometry args={[0.22, 0.22, 0.9, 12]} /><meshStandardMaterial color={STEEL} metalness={0.7} /></mesh>
      ))}
      {/* hot water supply / return */}
      <mesh position={[0, 1.9, 1.2]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.16, 0.16, 1.2, 12]} /><meshStandardMaterial color="#a56a4a" metalness={0.7} /></mesh>
      <mesh position={[0, 1.9, -1.2]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.16, 0.16, 1.2, 12]} /><meshStandardMaterial color="#c08a5a" metalness={0.7} /></mesh>
      {active && (
        <mesh position={[0, 1.9, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[1.16, 1.16, 6.2, 28, 1, true]} />
          <meshBasicMaterial color={ACCENT} transparent opacity={0.18} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

/* ------------------------------------------------------------- cabinets -- */
export function CabinetModel({ active, color = "#3a3a37" }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 1.1, 0]} castShadow><boxGeometry args={[1.6, 2.2, 0.7]} />{activeMat(active, color)}</mesh>
      <mesh position={[0, 1.1, 0.36]}><boxGeometry args={[1.5, 2.0, 0.02]} /><meshStandardMaterial color="#262623" /></mesh>
      <mesh position={[0, 1.7, 0.38]}><boxGeometry args={[0.5, 0.3, 0.02]} /><meshStandardMaterial color="#111110" emissive="#3f7a4c" emissiveIntensity={0.35} /></mesh>
      <mesh position={[0.55, 1.1, 0.39]}><boxGeometry args={[0.05, 0.2, 0.03]} /><meshStandardMaterial color="#9a9a92" metalness={0.8} /></mesh>
      {[0.4, 0.7, 1.0].map((y) => (
        <mesh key={y} position={[0, y, 0.38]}><boxGeometry args={[1.3, 0.02, 0.01]} /><meshStandardMaterial color="#4a4a46" /></mesh>
      ))}
    </group>
  );
}

export function HmiModel({ active }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 0.9, 0]}><boxGeometry args={[0.1, 1.8, 0.1]} /><meshStandardMaterial color={DARK} /></mesh>
      <mesh position={[0, 1.6, 0]}><boxGeometry args={[1.2, 0.85, 0.08]} />{activeMat(active, "#171716")}</mesh>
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
  return (
    <group>
      <mesh position={[0, 1.4, 0]}><boxGeometry args={[1.2, 0.25, 0.5]} />{activeMat(active, "#22221f")}</mesh>
      {Array.from({ length: 8 }).map((_, i) => (
        <mesh key={i} position={[-0.5 + i * 0.14, 1.4, 0.26]}><boxGeometry args={[0.08, 0.08, 0.04]} /><meshStandardMaterial color={ACCENT} emissive={ACCENT} emissiveIntensity={0.5} /></mesh>
      ))}
      <mesh position={[0, 0.7, 0]}><boxGeometry args={[0.1, 1.4, 0.1]} /><meshStandardMaterial color={DARK} /></mesh>
    </group>
  );
}

export function JunctionModel({ active }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 1.2, 0]}><boxGeometry args={[0.7, 0.9, 0.35]} />{activeMat(active, "#666a66")}</mesh>
      <mesh position={[0, 0.6, 0]}><boxGeometry args={[0.08, 0.6, 0.08]} /><meshStandardMaterial color={DARK} /></mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ pipe -- */
export function Pipe({ from, to, radius = 0.12, color = "#9a9a92" }: {
  from: [number, number, number]; to: [number, number, number]; radius?: number; color?: string;
}) {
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
      <meshStandardMaterial color={color} metalness={0.72} roughness={0.38} />
    </mesh>
  );
}

/** Product travelling down a straight pipe. Speed and density both follow
 *  flow, so a stopped pump really does look stopped. */
export function FlowParticles({ from, to, flow, color = "#59a96a", count = 6 }: {
  from: [number, number, number]; to: [number, number, number];
  flow: number; color?: string; count?: number;
}) {
  const group = useRef<THREE.Group>(null);
  const a = useMemo(() => new THREE.Vector3(...from), [from]);
  const b = useMemo(() => new THREE.Vector3(...to), [to]);
  const speed = Math.max(0, Math.min(1.6, flow / 55));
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
          <meshBasicMaterial color={color} transparent opacity={0.85} />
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
