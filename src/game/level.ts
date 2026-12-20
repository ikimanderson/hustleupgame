import {
  CHECKPOINT_EVERY,
  DOORS_FROM,
  FLIGHT_X0,
  FLIGHT_X1,
  FLOOR_H,
  HALF_H,
  LAND_W,
  Mode,
  SEED,
  WALL_L,
  WALL_R,
  ZONES,
  goalFloor,
  zoneOf,
} from "./config";
import { makeRng } from "./rng";

// World space: x right, y down. Floor 1's landing surface is y = 0 and every
// floor above sits FLOOR_H higher (more negative y).

export type SurfKind = "lobby" | "landing" | "mid" | "flightA" | "flightB";
export type Surface = {
  id: number;
  kind: SurfKind;
  floor: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

export type Walker = { id: number; s: number; speed: number; look: number; fire: boolean };
export type Sitter = { id: number; surf: number; x: number; look: number };
export type Puddle = { id: number; surf: number; x0: number; x1: number };
export type Door = { id: number; floor: number; period: number; phase: number };
export type PickupKind = "token" | "water" | "boost" | "life";
export type Pickup = { id: number; kind: PickupKind; x: number; y: number; floor: number };
export type PropKind = "checkpoint" | "station";
export type Prop = { kind: PropKind; floor: number; x: number; y: number };

export type Level = {
  mode: Mode;
  goal: number;
  surfaces: Surface[];
  byFloor: Surface[][]; // surfaces indexed by floor for quick lookup
  walkers: Walker[];
  sitters: Sitter[];
  puddles: Puddle[];
  doors: Door[];
  pickups: Pickup[];
  props: Prop[];
  checkpoints: number[];
};

export const landingY = (n: number) => -(n - 1) * FLOOR_H;
export const midY = (n: number) => landingY(n) - HALF_H;

export function surfaceY(s: Surface, x: number) {
  if (s.y0 === s.y1) return s.y0;
  const t = (x - s.x0) / (s.x1 - s.x0);
  return s.y0 + (s.y1 - s.y0) * t;
}

// Floor number for a feet position (1-based). A feet y on a landing gives that floor.
export function floorAtY(y: number, goal: number) {
  const f = 1 + Math.floor((-y + 4) / FLOOR_H);
  return Math.max(1, Math.min(goal, f));
}

export function isCheckpoint(n: number, goal: number) {
  return n % CHECKPOINT_EVERY === 0 && n < goal;
}

// ---- Path used by walkers and bottles: the zigzag route, one floor at a time
// A flight (right, up), mid-landing out and back, B flight (left, up),
// next landing out and back.
const SEGS = [
  { len: 80, x0: FLIGHT_X0, x1: FLIGHT_X1, dy0: 0, dy1: -HALF_H, dir: 1 },
  { len: 16, x0: FLIGHT_X1, x1: FLIGHT_X1 + 16, dy0: -HALF_H, dy1: -HALF_H, dir: 1 },
  { len: 16, x0: FLIGHT_X1 + 16, x1: FLIGHT_X1, dy0: -HALF_H, dy1: -HALF_H, dir: -1 },
  { len: 80, x0: FLIGHT_X1, x1: FLIGHT_X0, dy0: -HALF_H, dy1: -FLOOR_H, dir: -1 },
  { len: 16, x0: FLIGHT_X0, x1: FLIGHT_X0 - 16, dy0: -FLOOR_H, dy1: -FLOOR_H, dir: -1 },
  { len: 16, x0: FLIGHT_X0 - 16, x1: FLIGHT_X0, dy0: -FLOOR_H, dy1: -FLOOR_H, dir: 1 },
];
export const PATH_PER_FLOOR = SEGS.reduce((a, s) => a + s.len, 0); // 224
export const pathLength = (goal: number) => (goal - 1) * PATH_PER_FLOOR;

export function pathPoint(s: number, goal: number) {
  const total = pathLength(goal);
  const c = Math.max(0, Math.min(total - 0.001, s));
  const fi = Math.floor(c / PATH_PER_FLOOR);
  let r = c - fi * PATH_PER_FLOOR;
  const base = landingY(fi + 1);
  for (const seg of SEGS) {
    if (r <= seg.len) {
      const t = r / seg.len;
      return {
        x: seg.x0 + (seg.x1 - seg.x0) * t,
        y: base + seg.dy0 + (seg.dy1 - seg.dy0) * t,
        dir: seg.dir as 1 | -1,
        floor: fi + 1,
      };
    }
    r -= seg.len;
  }
  return { x: FLIGHT_X0, y: base - FLOOR_H, dir: 1 as const, floor: fi + 2 };
}

// ---- Generation
export function buildSurfaces(goal: number) {
  const surfaces: Surface[] = [];
  const add = (kind: SurfKind, floor: number, x0: number, y0: number, x1: number, y1: number) => {
    surfaces.push({ id: surfaces.length, kind, floor, x0, y0, x1, y1 });
  };
  // Lobby floor under the first flight so nothing can fall out of the world
  add("lobby", 1, FLIGHT_X0, 0, WALL_R, 0);
  for (let n = 1; n < goal; n++) {
    const y = landingY(n);
    add("landing", n, WALL_L, y, WALL_L + LAND_W, y);
    add("flightA", n, FLIGHT_X0, y, FLIGHT_X1, y - HALF_H);
    add("mid", n, FLIGHT_X1, y - HALF_H, WALL_R, y - HALF_H);
    add("flightB", n, FLIGHT_X0, y - FLOOR_H, FLIGHT_X1, y - HALF_H);
  }
  add("landing", goal, WALL_L, landingY(goal), WALL_L + LAND_W, landingY(goal));
  const byFloor: Surface[][] = Array.from({ length: goal + 2 }, () => []);
  for (const s of surfaces) byFloor[s.floor].push(s);
  return { surfaces, byFloor };
}

export function generateLevel(mode: Mode, seed = SEED): Level {
  const goal = goalFloor(mode);
  const rng = makeRng(seed + (mode === "quick" ? 7 : 0));
  const { surfaces, byFloor } = buildSurfaces(goal);
  const walkers: Walker[] = [];
  const sitters: Sitter[] = [];
  const puddles: Puddle[] = [];
  const doors: Door[] = [];
  const pickups: Pickup[] = [];
  const props: Prop[] = [];
  const checkpoints: number[] = [];
  let id = 0;

  const flight = (n: number, k: "flightA" | "flightB") => byFloor[n].find((s) => s.kind === k)!;
  const lifeFloors = mode === "full" ? [25, 50, 75] : [15];

  for (let n = 1; n < goal; n++) {
    const z = ZONES[zoneOf(n, goal)];
    const cp = isCheckpoint(n, goal);
    if (cp) {
      checkpoints.push(n);
      props.push({ kind: "checkpoint", floor: n, x: WALL_L + 4, y: landingY(n) });
    }

    // Pledge tokens: one or two groups per floor
    const groups = n === 1 ? 1 : rng.int(1, 2);
    const used = new Set<string>();
    for (let g = 0; g < groups; g++) {
      const k = rng.chance(0.5) ? "flightA" : "flightB";
      if (used.has(k)) continue;
      used.add(k);
      const f = flight(n, k);
      const arc = rng.chance(0.4);
      const heights = arc ? [12, 24, 30, 24, 12] : [10, 10, 10];
      const start = arc ? 60 : rng.range(58, 84);
      heights.forEach((h, i) => {
        const x = start + i * (arc ? 12 : 14);
        pickups.push({ id: id++, kind: "token", x, y: surfaceY(f, x) - h, floor: n });
      });
    }

    // Water station every 5 floors (not on checkpoint floors, which have their own table)
    if (n % 5 === 0 && !cp) {
      props.push({ kind: "station", floor: n, x: WALL_R - 22, y: midY(n) });
      pickups.push({ id: id++, kind: "water", x: WALL_R - 14, y: midY(n) - 14, floor: n });
    }
    // Volunteer high-five on floors ending in 7
    if (n % 10 === 7) {
      pickups.push({ id: id++, kind: "boost", x: WALL_R - 12, y: midY(n) - 12, floor: n });
    }
    if (lifeFloors.includes(n)) {
      const f = flight(n, "flightA");
      pickups.push({ id: id++, kind: "life", x: 104, y: surfaceY(f, 104) - 44, floor: n });
    }

    if (n === 1) continue; // give the start some room

    if (rng.chance(z.walker)) {
      const fire = rng.chance(0.3);
      walkers.push({
        id: id++,
        s: (n - 1) * PATH_PER_FLOOR + rng.range(8, PATH_PER_FLOOR - 24),
        speed: fire ? rng.range(13, 18) : rng.range(18, 30),
        look: rng.int(0, 99),
        fire,
      });
    }
    let sitterOn: string | null = null;
    if (rng.chance(z.sitter)) {
      const k = rng.chance(0.5) ? "flightA" : "flightB";
      sitterOn = k;
      sitters.push({ id: id++, surf: flight(n, k).id, x: Math.round(rng.range(66, 108)), look: rng.int(0, 99) });
    }
    if (rng.chance(z.puddle)) {
      const k = sitterOn === "flightA" ? "flightB" : sitterOn === "flightB" ? "flightA" : rng.chance(0.5) ? "flightA" : "flightB";
      const x0 = Math.round(rng.range(60, 100));
      puddles.push({ id: id++, surf: flight(n, k).id, x0, x1: x0 + 14 });
    }
    if (!cp && z.door > 0 && rng.chance(z.door)) {
      const period = rng.range(3.2, 4.6);
      const phase = rng.range(0, period);
      // below DOORS_FROM the dice are still rolled, so everything else on the course stays put
      if (n >= DOORS_FROM[mode]) doors.push({ id: id++, floor: n, period, phase });
    }
  }

  return { mode, goal, surfaces, byFloor, walkers, sitters, puddles, doors, pickups, props, checkpoints };
}
