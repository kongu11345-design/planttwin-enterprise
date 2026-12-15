/** Material replicas for the WTP-001 3D plant.
 *
 *  Each row mirrors a material recorded in the equipment register (the
 *  `equipment.material` column seeded for WTP-001) and gives it a physically
 *  plausible Three.js PBR descriptor — the same construction material the
 *  real plant item would use, not a generic grey block:
 *
 *    SS316              wetted pipework, valve bodies, instrument housings
 *    SS304              cabinets, HMI enclosures, control-room hardware
 *    Cast iron          pump casings and motor frames (painted)
 *    CS + epoxy liner   raw / treated water tanks and the sand filter shell
 *    HDPE               moulded chemical storage tank
 *    PVDF               chemical dosing pump, flowmeter and NRV wetted parts
 *    SS316 tubes / CS shell  shell-and-tube heat exchanger (HX-101)
 *    Concrete, acid-resistant coating  civil bund / drainage (CIV-001)
 *
 *  These are visual replicas of the recorded material — not vendor CAD and
 *  not a metallurgical specification. The `standard` field names the common
 *  designation for the material class; no certificate is implied.
 */

export interface MaterialSpec {
  key: string;
  label: string;
  standard: string;
  color: string;
  metalness: number;
  roughness: number;
  opacity?: number;
  liner?: string;
  note: string;
}

export const MATERIAL_SPECS: Record<string, MaterialSpec> = {
  SS316: {
    key: "SS316",
    label: "SS316",
    standard: "AISI 316L / EN 1.4404",
    color: "#b9c0c2",
    metalness: 0.92,
    roughness: 0.28,
    note: "Pickled / brushed stainless steel for wetted process pipework, valve bodies and instrument housings.",
  },
  SS304: {
    key: "SS304",
    label: "SS304",
    standard: "AISI 304 / EN 1.4301",
    color: "#adb5b7",
    metalness: 0.86,
    roughness: 0.36,
    note: "Brushed stainless steel enclosure for the PLC / HMI cabinets and junction boxes.",
  },
  "Cast iron": {
    key: "Cast iron",
    label: "Cast iron",
    standard: "EN-GJL-250, painted",
    color: "#59615f",
    metalness: 0.38,
    roughness: 0.62,
    note: "Grey-painted cast iron pump casing and motor frame; stainless shaft and wear rings.",
  },
  "CS + epoxy liner": {
    key: "CS + epoxy liner",
    label: "CS + epoxy liner",
    standard: "Carbon steel + solvent-free epoxy lining",
    color: "#7d8a83",
    metalness: 0.34,
    roughness: 0.5,
    liner: "#4f8062",
    note: "Painted carbon-steel shell with an internal epoxy lining for potable / process water contact.",
  },
  CS: {
    key: "CS",
    label: "CS",
    standard: "Carbon steel, painted",
    color: "#6e7472",
    metalness: 0.5,
    roughness: 0.56,
    note: "Painted carbon steel pressure vessel / shell.",
  },
  HDPE: {
    key: "HDPE",
    label: "HDPE",
    standard: "PE 100, UV stabilised",
    color: "#d6d3c6",
    metalness: 0.02,
    roughness: 0.58,
    opacity: 0.94,
    note: "Natural-colour moulded HDPE chemical storage tank (translucent wall, no metallic sheen).",
  },
  PVDF: {
    key: "PVDF",
    label: "PVDF",
    standard: "PVDF (Kynar-type fluoropolymer)",
    color: "#e4e0d5",
    metalness: 0.02,
    roughness: 0.36,
    note: "Off-white PVDF wetted parts for chemical dosing — no metal contact with the reagent.",
  },
  "SS316 tubes / CS shell": {
    key: "SS316 tubes / CS shell",
    label: "SS316 tubes / CS shell",
    standard: "CS shell + AISI 316L tube bundle",
    color: "#6b7370",
    metalness: 0.42,
    roughness: 0.5,
    liner: "#c3c9cb",
    note: "Painted carbon-steel shell over a 316L stainless tube bundle (HX-101).",
  },
  "Concrete, acid-resistant coating": {
    key: "Concrete, acid-resistant coating",
    label: "Concrete, acid-resistant coating",
    standard: "RC slab + acid-resistant epoxy coating",
    color: "#8b867c",
    metalness: 0.02,
    roughness: 0.92,
    note: "Reinforced concrete bund with an acid-resistant coating.",
  },
  "—": {
    key: "—",
    label: "Not recorded",
    standard: "—",
    color: "#4a4f52",
    metalness: 0.3,
    roughness: 0.7,
    note: "No material is recorded in the equipment register for this item.",
  },
};

const FALLBACK = MATERIAL_SPECS["—"];

export function materialFor(material?: string | null): MaterialSpec {
  if (!material) return FALLBACK;
  return MATERIAL_SPECS[material] ?? FALLBACK;
}

/** Distinct materials for the 3D legend, in register order. */
export const MATERIAL_LEGEND: MaterialSpec[] = [
  MATERIAL_SPECS.SS316,
  MATERIAL_SPECS.SS304,
  MATERIAL_SPECS["Cast iron"],
  MATERIAL_SPECS["CS + epoxy liner"],
  MATERIAL_SPECS.HDPE,
  MATERIAL_SPECS.PVDF,
  MATERIAL_SPECS["SS316 tubes / CS shell"],
  MATERIAL_SPECS["Concrete, acid-resistant coating"],
];
