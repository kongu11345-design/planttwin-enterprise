import { describe, expect, it } from "vitest";
import { FALLBACK_PLANT } from "./layout";
import { MATERIAL_LEGEND, MATERIAL_SPECS, materialFor } from "./materials";

describe("plant material replicas", () => {
  it("resolves every fallback equipment item to a named material spec", () => {
    for (const eq of FALLBACK_PLANT) {
      expect(eq.material, eq.tag).toBeTruthy();
      const spec = materialFor(eq.material);
      // The unknown-material sentinel is only acceptable for items the register
      // genuinely leaves blank (SCADA server / switch).
      if (spec.key === "—") {
        expect(["SCADA-001", "SW-001"], eq.tag).toContain(eq.tag);
      } else {
        expect(MATERIAL_SPECS[eq.material!], eq.tag).toBeDefined();
      }
    }
  });

  it("carries a distinct PBR descriptor for each register material", () => {
    const keys = MATERIAL_LEGEND.map((m) => m.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const m of MATERIAL_LEGEND) {
      expect(m.standard.length).toBeGreaterThan(0);
      expect(m.note.length).toBeGreaterThan(10);
      expect(m.metalness).toBeGreaterThanOrEqual(0);
      expect(m.metalness).toBeLessThanOrEqual(1);
      expect(m.roughness).toBeGreaterThan(0);
      expect(m.roughness).toBeLessThanOrEqual(1);
    }
    // Stainless is metallic; polymers and concrete are not.
    expect(materialFor("SS316").metalness).toBeGreaterThan(0.8);
    expect(materialFor("HDPE").metalness).toBeLessThan(0.1);
    expect(materialFor("Concrete, acid-resistant coating").metalness).toBeLessThan(0.1);
    // Lined / composite materials name their liner or second material.
    expect(materialFor("CS + epoxy liner").liner).toBeTruthy();
    expect(materialFor("SS316 tubes / CS shell").liner).toBeTruthy();
  });

  it("falls back safely for unknown or missing material", () => {
    expect(materialFor(undefined).key).toBe("—");
    expect(materialFor("Unobtainium").key).toBe("—");
    expect(materialFor("HDPE").color).toBe("#d6d3c6");
  });
});
