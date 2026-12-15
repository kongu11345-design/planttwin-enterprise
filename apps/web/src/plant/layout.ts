/** Fallback plant layout so the 3D twin always renders even if the API is down.
 *  Mirrors the seeded WTP-001 equipment registry (same tags and positions).
 *
 *  Zones A–G: intake, filtration, dosing, temperature skid, treated storage,
 *  control room and infrastructure. The temperature skid is new in 3.0 — the
 *  four-variable model has a hot-water supply, so the plant needs somewhere for
 *  HX-101, TCV-101 and their instruments to physically live.
 */
import type { Equipment } from "../types";

export interface PlantEquip {
  tag: string;
  name: string;
  category: string;
  zone: string;
  x: number; y: number; z: number;
  /** Construction material from the equipment register (drives the 3D replica). */
  material?: string;
  /** Linked catalogue product id, when the register has one. */
  product?: string | null;
}

const raw: Array<[string, string, string, string, number, number, number]> = [
  ["TK-101", "Raw Water Storage Tank", "tank", "Zone 01 Raw Water Intake", -14, 0, -6],
  ["P-101A", "Raw Water Pump A", "pump", "Zone 01 Raw Water Intake", -8, 0, -2],
  ["P-101B", "Raw Water Pump B", "pump", "Zone 01 Raw Water Intake", -6, 0, -2],
  ["ST-101", "Pipeline Strainer", "strainer", "Zone 01 Raw Water Intake", -10, 1.2, 0],
  ["PT-101", "Raw Water Discharge Pressure", "transmitter", "Zone 01 Raw Water Intake", -8, 2.0, 1],
  ["PI-101", "Pump Discharge Pressure Gauge", "gauge", "Zone 01 Raw Water Intake", -7, 2.0, 1],
  ["FT-101", "Raw Water Flow", "flowmeter", "Zone 01 Raw Water Intake", -2, 1.5, 1],
  ["NRV-101", "Pump Non-Return Valve", "valve", "Zone 01 Raw Water Intake", -4, 1.0, 1],
  ["FV-101", "Pump Discharge Isolation Valve", "valve", "Zone 01 Raw Water Intake", -5, 1.0, 1],
  ["FLT-101", "Sand Filtration Vessel", "filter", "Zone 02 Filtration", 2, 0, -4],
  ["FCV-101", "Filter Inlet Flow Control Valve", "control_valve", "Zone 02 Filtration", 0, 1.5, -1],
  ["FV-102", "Filter Bypass Isolation Valve", "valve", "Zone 02 Filtration", 4, 1.5, -1],
  ["FT-102", "Filter Outlet Flow", "flowmeter", "Zone 02 Filtration", 4, 1.5, 2],
  ["DPT-101", "Filter Differential Pressure", "transmitter", "Zone 02 Filtration", 2, 3.0, -1],
  ["PI-102", "Filter Outlet Pressure Gauge", "gauge", "Zone 02 Filtration", 5, 2.0, 2],
  ["TK-201", "Chemical Storage Tank", "tank", "Zone 03 Chemical Dosing", 10, 0, -6],
  ["LT-201", "Chemical Tank Level", "transmitter", "Zone 03 Chemical Dosing", 10, 4.0, -6],
  ["DP-201", "Chemical Metering Pump", "pump", "Zone 03 Chemical Dosing", 8, 0.5, -2],
  ["FT-201", "Chemical Dosing Flow", "flowmeter", "Zone 03 Chemical Dosing", 8, 1.5, 0],
  ["NRV-201", "Chemical Injection NRV", "valve", "Zone 03 Chemical Dosing", 7, 1.0, 1],
  // Zone D — temperature control skid
  ["HX-101", "Temperature Control Heat Exchanger", "heat_exchanger", "Zone 04 Temperature Skid", 16, 0, -2],
  ["TCV-101", "Hot Water Temperature Control Valve", "control_valve", "Zone 04 Temperature Skid", 13, 1.5, -2],
  ["TT-101", "Process Outlet Temperature", "transmitter", "Zone 04 Temperature Skid", 19, 1.5, -2],
  ["TI-101", "Process Outlet Temperature Gauge", "gauge", "Zone 04 Temperature Skid", 19, 2.0, -4],
  ["TIC-101", "Temperature Controller Faceplate", "hmi", "Zone 04 Temperature Skid", 17.5, 0, 1],
  ["P-101C", "Hot Water Circulation Pump", "pump", "Zone 04 Temperature Skid", 13, 0, 1.5],
  // Zone E — treated water storage
  ["TK-102", "Treated Water Storage Tank", "tank", "Zone 05 Treated Water Storage", 10, 0, 8],
  ["LT-102", "Treated Water Tank Level", "transmitter", "Zone 05 Treated Water Storage", 10, 4.0, 8],
  ["P-102", "Treated Water Distribution Pump", "pump", "Zone 05 Treated Water Storage", 6, 0, 8],
  ["PT-102", "Distribution Header Pressure", "transmitter", "Zone 05 Treated Water Storage", 6, 2.0, 10],
  ["FT-103", "Treated Water Outlet Flow", "flowmeter", "Zone 05 Treated Water Storage", 8, 1.5, 11],
  ["FCV-102", "Distribution Pressure Control Valve", "control_valve", "Zone 05 Treated Water Storage", 12, 1.5, 11],
  // Zone F — control room
  ["PLC-001", "Main Control Cabinet", "cabinet", "Zone 06 Control Room", -12, 0, 10],
  ["RIO-001", "Remote I/O Cabinet", "cabinet", "Zone 06 Control Room", -8, 0, 10],
  ["HMI-001", "Operator Panel", "hmi", "Zone 06 Control Room", -4, 0, 10],
  ["SCADA-001", "Engineering Workstation", "workstation", "Zone 06 Control Room", 0, 0, 10],
  ["SW-001", "Industrial Ethernet Switch", "switch", "Zone 06 Control Room", -2, 0, 12],
  ["JB-101", "Instrument Junction Box", "junction", "Zone 06 Control Room", -6, 1.0, 8],
  // Zone G — infrastructure (civil, no process connection)
  ["CIV-001", "Chemical Bund and Drainage", "junction", "Zone 07 Infrastructure", 14, 0, 4],
  ["CIV-002", "Instrument Air Receiver", "tank", "Zone 07 Infrastructure", -18, 0, 4],
  ["CIV-003", "Backwash Blower", "pump", "Zone 07 Infrastructure", -2, 0, -8],
];

/** Material recorded in the seeded equipment register, mirrored here so the
 *  offline fallback still renders the same replica materials as the API data. */
const MATERIAL_BY_TAG: Record<string, string> = {
  "TK-101": "CS + epoxy liner",
  "P-101A": "Cast iron", "P-101B": "Cast iron", "P-101C": "Cast iron",
  "P-102": "Cast iron",
  "ST-101": "SS316",
  "PT-101": "SS316", "PI-101": "SS316", "FT-101": "SS316", "NRV-101": "SS316",
  "FV-101": "SS316", "FLT-101": "CS + epoxy liner", "FCV-101": "SS316",
  "FV-102": "SS316", "FT-102": "SS316", "DPT-101": "SS316", "PI-102": "SS316",
  "TK-201": "HDPE", "LT-201": "SS316", "DP-201": "PVDF", "FT-201": "PVDF",
  "NRV-201": "PVDF", "HX-101": "SS316 tubes / CS shell", "TCV-101": "SS316",
  "TT-101": "SS316", "TI-101": "SS316", "TIC-101": "SS304",
  "TK-102": "CS + epoxy liner", "LT-102": "SS316", "PT-102": "SS316",
  "FT-103": "SS316", "FCV-102": "SS316",
  "PLC-001": "SS304", "RIO-001": "SS304", "HMI-001": "SS304",
  "SCADA-001": "—", "SW-001": "—", "JB-101": "SS316",
  "CIV-001": "Concrete, acid-resistant coating", "CIV-002": "CS", "CIV-003": "Cast iron",
};

export const FALLBACK_PLANT: PlantEquip[] = raw.map(([tag, name, category, zone, x, y, z]) => ({
  tag, name, category, zone, x, y, z, material: MATERIAL_BY_TAG[tag],
}));

export function equipToPlant(e: Equipment): PlantEquip {
  const p = e.position ?? { x: 0, y: 0, z: 0 };
  return {
    tag: e.tag, name: e.name, category: e.category, zone: e.zone,
    x: p.x, y: p.y, z: p.z,
    material: e.material, product: e.manufacturer_product_id,
  };
}

export const ZONES = [...new Set(FALLBACK_PLANT.map((p) => p.zone))];

export const ZONE_CAMERA: Record<string, { pos: [number, number, number]; target: [number, number, number] }> = {
  "Zone 01 Raw Water Intake": { pos: [-8, 12, 10], target: [-9, 2, -2] },
  "Zone 02 Filtration": { pos: [2, 12, 9], target: [2, 2, -1] },
  "Zone 03 Chemical Dosing": { pos: [9, 10, 6], target: [9, 2, -3] },
  "Zone 04 Temperature Skid": { pos: [16, 9, 8], target: [16, 2, -1] },
  "Zone 05 Treated Water Storage": { pos: [8, 13, 18], target: [9, 2, 8] },
  "Zone 06 Control Room": { pos: [-5, 10, 20], target: [-5, 2, 10] },
  "Zone 07 Infrastructure": { pos: [0, 26, 30], target: [0, 0, 0] },
};

/** Industrial zone tints: warm greys plus one accent per zone. No blue — the
 *  pads are a wayfinding aid, not a colour wheel. */
export const ZONE_COLORS: Record<string, string> = {
  "Zone 01 Raw Water Intake": "#8aa38f",
  "Zone 02 Filtration": "#a39a7d",
  "Zone 03 Chemical Dosing": "#b08b5a",
  "Zone 04 Temperature Skid": "#c07a4a",
  "Zone 05 Treated Water Storage": "#7fa07a",
  "Zone 06 Control Room": "#9a9a90",
  "Zone 07 Infrastructure": "#75736c",
};

export const ZONE_SHORT: Record<string, string> = {
  "Zone 01 Raw Water Intake": "A · Intake",
  "Zone 02 Filtration": "B · Filtration",
  "Zone 03 Chemical Dosing": "C · Dosing",
  "Zone 04 Temperature Skid": "D · Temperature",
  "Zone 05 Treated Water Storage": "E · Storage",
  "Zone 06 Control Room": "F · Control",
  "Zone 07 Infrastructure": "G · Infrastructure",
};
