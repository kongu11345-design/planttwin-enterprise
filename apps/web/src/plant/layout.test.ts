import { describe, expect, it } from "vitest";
import { FALLBACK_PLANT, ZONES, ZONE_CAMERA, ZONE_COLORS } from "./layout";

describe("plant layout", () => {
  it("defines all six facility zones, five of which carry tagged equipment", () => {
    // Zone 06 Infrastructure is civil scope (plot plan, cable routes) and
    // therefore has no tagged equipment records — five equipment zones.
    expect(ZONES.length).toBe(5);
    expect(Object.keys(ZONE_COLORS).length).toBe(6);
    expect(Object.keys(ZONE_CAMERA).length).toBe(6);
  });

  it("has unique tags", () => {
    const tags = FALLBACK_PLANT.map((p) => p.tag);
    expect(new Set(tags).size).toBe(tags.length);
  });

  it("includes the hero instruments", () => {
    const tags = FALLBACK_PLANT.map((p) => p.tag);
    for (const t of ["PT-101", "FT-101", "FCV-101", "DPT-101", "TK-102", "PLC-001"]) {
      expect(tags).toContain(t);
    }
  });

  it("positions every object inside the plot bounds", () => {
    for (const p of FALLBACK_PLANT) {
      expect(Math.abs(p.x)).toBeLessThan(60);
      expect(Math.abs(p.z)).toBeLessThan(60);
      expect(p.y).toBeGreaterThanOrEqual(0);
    }
  });
});
