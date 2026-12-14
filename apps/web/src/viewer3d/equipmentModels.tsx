import { useMemo } from "react";
import type { ComponentType } from "react";
import * as THREE from "three";

export interface ModelProps {
  color?: string;
  active?: boolean;
}

const STEEL = "#8fa6b8";
const DARK = "#3b4a5a";
const PAINT = "#2f6f8f";
const ACCENT = "#22d3ee";

function activeMat(active?: boolean, base = STEEL) {
  return <meshStandardMaterial color={active ? ACCENT : base} metalness={0.55} roughness={0.4}
    emissive={active ? "#0891b2" : "#000000"} emissiveIntensity={active ? 0.6 : 0} />;
}

export function TankModel({ color = "#5b7c99", active }: ModelProps) {
  return (
    <group>
      {/* shell */}
      <mesh position={[0, 4, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[3, 3, 8, 32]} />
        {activeMat(active, color)}
      </mesh>
      {/* dome */}
      <mesh position={[0, 8, 0]}>
        <sphereGeometry args={[3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {activeMat(active, color)}
      </mesh>
      {/* bottom cone */}
      <mesh position={[0, 0.35, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[3, 0.7, 32]} />
        {activeMat(active, color)}
      </mesh>
      {/* legs */}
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
      {/* level gauge */}
      <mesh position={[-3.05, 4, 0]}>
        <boxGeometry args={[0.12, 6, 0.18]} />
        <meshStandardMaterial color="#1f2937" metalness={0.4} roughness={0.6} />
      </mesh>
      {/* nozzle */}
      <mesh position={[0, 6.2, 3]}>
        <cylinderGeometry args={[0.25, 0.25, 1.0, 12]} /><meshStandardMaterial color={STEEL} metalness={0.7} />
      </mesh>
    </group>
  );
}

export function FilterModel({ active }: ModelProps) {
  return (
    <group position={[0, 1.6, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[1.6, 1.6, 5, 28]} />
        {activeMat(active, "#4f7f9f")}
      </mesh>
      {/* domed ends */}
      <mesh position={[2.5, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <sphereGeometry args={[1.6, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {activeMat(active, "#4f7f9f")}
      </mesh>
      <mesh position={[-2.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <sphereGeometry args={[1.6, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {activeMat(active, "#4f7f9f")}
      </mesh>
      {/* saddles */}
      {[-1.4, 1.4].map((x) => (
        <mesh key={x} position={[x, -1.3, 0]}>
          <boxGeometry args={[0.5, 1.0, 2.2]} /><meshStandardMaterial color={DARK} metalness={0.5} />
        </mesh>
      ))}
      {/* nozzles */}
      <mesh position={[0, 1.7, 0]}><cylinderGeometry args={[0.22, 0.22, 0.8, 12]} /><meshStandardMaterial color={STEEL} /></mesh>
      <mesh position={[0, -1.7, 0]}><cylinderGeometry args={[0.18, 0.18, 0.7, 12]} /><meshStandardMaterial color={STEEL} /></mesh>
    </group>
  );
}

export function PumpModel({ active }: ModelProps) {
  return (
    <group>
      {/* base */}
      <mesh position={[0, 0.15, 0]} receiveShadow>
        <boxGeometry args={[2.6, 0.3, 1.3]} /><meshStandardMaterial color={DARK} metalness={0.4} roughness={0.6} />
      </mesh>
      {/* motor */}
      <mesh position={[-0.65, 0.75, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.5, 0.5, 1.5, 24]} />
        {activeMat(active, "#2f5f7f")}
      </mesh>
      {/* coupling guard */}
      <mesh position={[0.25, 0.68, 0]}><boxGeometry args={[0.5, 0.55, 0.6]} /><meshStandardMaterial color="#c9a227" metalness={0.3} /></mesh>
      {/* volute */}
      <mesh position={[0.85, 0.68, 0]} castShadow>
        <cylinderGeometry args={[0.62, 0.62, 0.6, 28]} />
        {activeMat(active, PAINT)}
      </mesh>
      {/* suction / discharge */}
      <mesh position={[0.85, 0.68, 0.75]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.22, 0.22, 0.9, 14]} /><meshStandardMaterial color={STEEL} metalness={0.7} /></mesh>
      <mesh position={[1.55, 0.95, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.2, 0.2, 0.8, 14]} /><meshStandardMaterial color={STEEL} metalness={0.7} /></mesh>
      {/* flanges */}
      <mesh position={[0.85, 0.68, 1.2]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.32, 0.32, 0.08, 16]} /><meshStandardMaterial color={STEEL} metalness={0.8} /></mesh>
    </group>
  );
}

export function ControlValveModel({ active }: ModelProps) {
  return (
    <group>
      {/* valve body */}
      <mesh position={[0, 0.5, 0]}><sphereGeometry args={[0.45, 20, 14]} />{activeMat(active, "#3f6f8f")}</mesh>
      <mesh position={[-0.6, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.18, 0.18, 0.8, 12]} /><meshStandardMaterial color={STEEL} metalness={0.7} /></mesh>
      <mesh position={[0.6, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.18, 0.18, 0.8, 12]} /><meshStandardMaterial color={STEEL} metalness={0.7} /></mesh>
      {/* bonnet + stem */}
      <mesh position={[0, 1.05, 0]}><cylinderGeometry args={[0.16, 0.2, 0.7, 12]} /><meshStandardMaterial color={DARK} /></mesh>
      <mesh position={[0, 1.55, 0]}><cylinderGeometry args={[0.04, 0.04, 0.5, 8]} /><meshStandardMaterial color={STEEL} metalness={0.8} /></mesh>
      {/* actuator */}
      <mesh position={[0, 2.0, 0]}><cylinderGeometry args={[0.55, 0.55, 0.35, 24]} />{activeMat(active, "#2563eb")}</mesh>
      <mesh position={[0.62, 1.85, 0]}><boxGeometry args={[0.28, 0.4, 0.24]} /><meshStandardMaterial color="#111827" /></mesh>
    </group>
  );
}

export function ValveModel({ active }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 0.45, 0]}><sphereGeometry args={[0.35, 16, 12]} />{activeMat(active, "#3f6f8f")}</mesh>
      <mesh position={[-0.45, 0.45, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.15, 0.15, 0.6, 10]} /><meshStandardMaterial color={STEEL} /></mesh>
      <mesh position={[0.45, 0.45, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.15, 0.15, 0.6, 10]} /><meshStandardMaterial color={STEEL} /></mesh>
      <mesh position={[0, 0.9, 0]}><cylinderGeometry args={[0.04, 0.04, 0.5, 8]} /><meshStandardMaterial color={STEEL} metalness={0.8} /></mesh>
      <mesh position={[0, 1.18, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.24, 0.04, 8, 20]} /><meshStandardMaterial color="#c9a227" metalness={0.6} /></mesh>
    </group>
  );
}

export function TransmitterModel({ active }: ModelProps) {
  return (
    <group>
      {/* stand */}
      <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.06, 0.06, 1.0, 8]} /><meshStandardMaterial color={DARK} /></mesh>
      {/* housing */}
      <mesh position={[0, 1.15, 0]}><cylinderGeometry args={[0.3, 0.3, 0.42, 18]} />{activeMat(active, "#5c6f82")}</mesh>
      {/* display */}
      <mesh position={[0, 1.15, 0.31]}><boxGeometry args={[0.32, 0.2, 0.03]} /><meshStandardMaterial color="#0f172a" emissive="#22d3ee" emissiveIntensity={0.4} /></mesh>
      {/* process connection */}
      <mesh position={[0, 0.82, 0]}><cylinderGeometry args={[0.08, 0.08, 0.25, 10]} /><meshStandardMaterial color={STEEL} metalness={0.8} /></mesh>
      <mesh position={[0, 0.68, 0]}><cylinderGeometry args={[0.16, 0.16, 0.06, 12]} /><meshStandardMaterial color={STEEL} /></mesh>
    </group>
  );
}

export function GaugeModel({ active }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 0.4, 0]}><cylinderGeometry args={[0.05, 0.05, 0.8, 8]} /><meshStandardMaterial color={DARK} /></mesh>
      <mesh position={[0, 0.9, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.26, 0.26, 0.1, 20]} />{activeMat(active, "#e2e8f0")}</mesh>
      <mesh position={[0, 0.9, 0.06]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.22, 0.22, 0.02, 20]} /><meshStandardMaterial color="#f8fafc" /></mesh>
      <mesh position={[0, 0.9, 0.08]}><boxGeometry args={[0.02, 0.16, 0.01]} /><meshStandardMaterial color="#dc2626" /></mesh>
    </group>
  );
}

export function FlowmeterModel({ active }: ModelProps) {
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 0.9, 0]}><cylinderGeometry args={[0.28, 0.28, 1.8, 20]} />{activeMat(active, "#4f7f9f")}</mesh>
      {[-0.9, 0.9].map((x) => (
        <mesh key={x} position={[x, 0.9, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.34, 0.34, 0.1, 20]} /><meshStandardMaterial color={STEEL} metalness={0.8} /></mesh>
      ))}
      <mesh position={[0, 1.35, 0]}><boxGeometry args={[0.4, 0.32, 0.3]} /><meshStandardMaterial color="#1f2937" /></mesh>
      <mesh position={[0, 1.35, 0.16]}><boxGeometry args={[0.26, 0.16, 0.02]} /><meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={0.5} /></mesh>
    </group>
  );
}

export function StrainerModel({ active }: ModelProps) {
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 0.9, 0]}><cylinderGeometry args={[0.32, 0.32, 1.2, 18]} />{activeMat(active, "#4f7f9f")}</mesh>
      <mesh position={[0, 1.5, 0]}><cylinderGeometry args={[0.3, 0.3, 0.5, 18]} /><meshStandardMaterial color={STEEL} metalness={0.7} /></mesh>
      <mesh position={[0, 1.78, 0]}><cylinderGeometry args={[0.22, 0.22, 0.1, 16]} /><meshStandardMaterial color={DARK} /></mesh>
    </group>
  );
}

export function CabinetModel({ active, color = "#334155" }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 1.1, 0]} castShadow><boxGeometry args={[1.6, 2.2, 0.7]} />{activeMat(active, color)}</mesh>
      <mesh position={[0, 1.1, 0.36]}><boxGeometry args={[1.5, 2.0, 0.02]} /><meshStandardMaterial color="#1e293b" /></mesh>
      <mesh position={[0, 1.7, 0.38]}><boxGeometry args={[0.5, 0.3, 0.02]} /><meshStandardMaterial color="#0f172a" emissive="#22d3ee" emissiveIntensity={0.25} /></mesh>
      <mesh position={[0.55, 1.1, 0.39]}><boxGeometry args={[0.05, 0.2, 0.03]} /><meshStandardMaterial color="#94a3b8" metalness={0.8} /></mesh>
      {[0.4, 0.7, 1.0].map((y) => (
        <mesh key={y} position={[0, y, 0.38]}><boxGeometry args={[1.3, 0.02, 0.01]} /><meshStandardMaterial color="#475569" /></mesh>
      ))}
    </group>
  );
}

export function HmiModel({ active }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 0.9, 0]}><boxGeometry args={[0.1, 1.8, 0.1]} /><meshStandardMaterial color={DARK} /></mesh>
      <mesh position={[0, 1.6, 0]}><boxGeometry args={[1.2, 0.85, 0.08]} />{activeMat(active, "#0f172a")}</mesh>
      <mesh position={[0, 1.6, 0.05]}><boxGeometry args={[1.1, 0.75, 0.01]} /><meshStandardMaterial color="#0b3b4a" emissive="#22d3ee" emissiveIntensity={0.35} /></mesh>
    </group>
  );
}

export function WorkstationModel({ active }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 0.75, 0]}><boxGeometry args={[1.8, 0.08, 0.9]} />{activeMat(active, "#475569")}</mesh>
      {[-0.75, 0.75].map((x) => <mesh key={x} position={[x, 0.37, 0]}><boxGeometry args={[0.08, 0.75, 0.7]} /><meshStandardMaterial color={DARK} /></mesh>)}
      <mesh position={[0, 1.35, -0.25]}><boxGeometry args={[1.1, 0.65, 0.05]} /><meshStandardMaterial color="#0f172a" emissive="#0891b2" emissiveIntensity={0.3} /></mesh>
    </group>
  );
}

export function SwitchModel({ active }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 1.4, 0]}><boxGeometry args={[1.2, 0.25, 0.5]} />{activeMat(active, "#1e293b")}</mesh>
      {Array.from({ length: 8 }).map((_, i) => (
        <mesh key={i} position={[-0.5 + i * 0.14, 1.4, 0.26]}><boxGeometry args={[0.08, 0.08, 0.04]} /><meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={0.4} /></mesh>
      ))}
      <mesh position={[0, 0.7, 0]}><boxGeometry args={[0.1, 1.4, 0.1]} /><meshStandardMaterial color={DARK} /></mesh>
    </group>
  );
}

export function JunctionModel({ active }: ModelProps) {
  return (
    <group>
      <mesh position={[0, 1.2, 0]}><boxGeometry args={[0.7, 0.9, 0.35]} />{activeMat(active, "#64748b")}</mesh>
      <mesh position={[0, 0.6, 0]}><boxGeometry args={[0.08, 0.6, 0.08]} /><meshStandardMaterial color={DARK} /></mesh>
    </group>
  );
}

export function Pipe({ from, to, radius = 0.12, color = "#94a3b8" }: {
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
      <meshStandardMaterial color={color} metalness={0.75} roughness={0.35} />
    </mesh>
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
  cabinet: CabinetModel,
  hmi: HmiModel,
  workstation: WorkstationModel,
  switch: SwitchModel,
  junction: JunctionModel,
};
