import { describe, expect, it } from "vitest";
import { FALLBACK_PLANT, ZONES, ZONE_CAMERA, ZONE_COLORS } from "./layout";

describe("plant layout", () => {
  it("defines the seven A–G facility zones, all of which carry tagged equipment", () => {
    // v3 added the temperature skid as Zone 04 and moved storage, control room
    // and civil infrastructure to 05–07. Every zone now has at least one record.
    expect(ZONES.length).toBe(7);
    expect(Object.keys(ZONE_COLORS).length).toBe(7);
    expect(Object.keys(ZONE_CAMERA).length).toBe(7);
    for (const z of ZONES) {
      expect(ZONE_COLORS[z]).toBeTruthy();
      expect(ZONE_CAMERA[z]).toBeTruthy();
    }
  });

  it("keeps the temperature skid together in one zone", () => {
    const skid = FALLBACK_PLANT.filter((p) => p.zone === "Zone 04 Temperature Skid").map((p) => p.tag);
    for (const t of ["HX-101", "TCV-101", "TT-101", "TI-101", "TIC-101"]) {
      expect(skid).toContain(t);
    }
  });

  it("has unique tags", () => {
    const tags = FALLBACK_PLANT.map((p) => p.tag);
    expect(new Set(tags).size).toBe(tags.length);
  });

  it("includes the hero instruments", () => {
    const tags = FALLBACK_PLANT.map((p) => p.tag);
    for (const t of ["PT-101", "FT-101", "FCV-101", "DPT-101", "TK-102", "PLC-001", "HX-101"]) {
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
