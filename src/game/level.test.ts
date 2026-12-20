import { describe, expect, it } from "vitest";
import { DOORS_FROM, JUMP_V, GRAVITY, QUICK_FLOOR, TOP_FLOOR } from "./config";
import { PATH_PER_FLOOR, generateLevel, landingY, pathLength, pathPoint, surfaceY } from "./level";
import { SITTER_BOX } from "./world";

describe("level generator", () => {
  it("is deterministic for a seed", () => {
    expect(JSON.stringify(generateLevel("full", 42))).toBe(JSON.stringify(generateLevel("full", 42)));
    expect(JSON.stringify(generateLevel("full", 42))).not.toBe(JSON.stringify(generateLevel("full", 43)));
  });

  it("builds the full and quick climbs to the right floor", () => {
    const full = generateLevel("full");
    const quick = generateLevel("quick");
    expect(full.goal).toBe(TOP_FLOOR);
    expect(quick.goal).toBe(QUICK_FLOOR);
    const top = full.surfaces.filter((s) => s.kind === "landing").at(-1)!;
    expect(top.floor).toBe(94);
    expect(top.y0).toBe(landingY(94));
  });

  it("puts checkpoints every 10 floors below the goal, with no door hazard there", () => {
    const lvl = generateLevel("full");
    expect(lvl.checkpoints).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90]);
    const doorFloors = new Set(lvl.doors.map((d) => d.floor));
    for (const c of lvl.checkpoints) expect(doorFloors.has(c)).toBe(false);
    expect(generateLevel("quick").checkpoints).toEqual([10]);
  });

  it("keeps the swinging doors to floor 62 and up on the full climb, 16 and up on the quick one", () => {
    expect(DOORS_FROM).toEqual({ full: 62, quick: 16 });
    for (const mode of ["full", "quick"] as const) {
      const lvl = generateLevel(mode);
      expect(lvl.doors.length).toBeGreaterThan(0);
      for (const d of lvl.doors) expect(d.floor).toBeGreaterThanOrEqual(DOORS_FROM[mode]);
    }
  });

  it("connects every flight end to end so the route is continuous", () => {
    const lvl = generateLevel("full");
    for (let n = 1; n < lvl.goal; n++) {
      const byKind = (k: string, f = n) => lvl.byFloor[f].find((s) => s.kind === k)!;
      const land = byKind("landing");
      const a = byKind("flightA");
      const mid = byKind("mid");
      const b = byKind("flightB");
      const next = byKind("landing", n + 1);
      expect(surfaceY(a, a.x0)).toBe(land.y0);
      expect(surfaceY(a, a.x1)).toBe(mid.y0);
      expect(surfaceY(b, b.x1)).toBe(mid.y0);
      expect(surfaceY(b, b.x0)).toBe(next.y0);
    }
  });

  it("never blocks a flight with something you cannot jump", () => {
    const apex = (JUMP_V * JUMP_V) / (2 * GRAVITY);
    expect(SITTER_BOX.h).toBeLessThan(apex * 0.6);
    const lvl = generateLevel("full");
    const sitterSurf = new Set(lvl.sitters.map((s) => s.surf));
    for (const p of lvl.puddles) expect(sitterSurf.has(p.surf)).toBe(false);
  });

  it("keeps the start floor clear", () => {
    const lvl = generateLevel("full");
    const firstFloor = (s: number) => s < PATH_PER_FLOOR;
    expect(lvl.walkers.some((w) => firstFloor(w.s))).toBe(false);
    expect(lvl.sitters.some((s) => lvl.surfaces[s.surf].floor === 1)).toBe(false);
    expect(lvl.puddles.some((p) => lvl.surfaces[p.surf].floor === 1)).toBe(false);
  });

  it("walks the path from the first landing to the goal", () => {
    const start = pathPoint(0, 94);
    const end = pathPoint(pathLength(94), 94);
    expect(start.y).toBe(0);
    expect(Math.round(end.y)).toBe(landingY(94));
  });
});
