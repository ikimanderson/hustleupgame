import { SNAP_TOL, WALL_L, WALL_R } from "./config";
import { Level, Surface, floorAtY, surfaceY } from "./level";

// Every walkable surface is a one-way platform: solid from above, open from below.
export type Body = {
  x: number; // left
  y: number; // top
  w: number;
  h: number;
  vx: number;
  vy: number;
  grounded: boolean;
  surf: Surface | null;
  /** Id of the last surface stood on. Surface ids run in route order. */
  route: number;
};

export const feetX = (b: Body) => b.x + b.w / 2;
export const bottom = (b: Body) => b.y + b.h;

export const overlap = (
  ax: number, ay: number, aw: number, ah: number,
  bx: number, by: number, bw: number, bh: number,
) => ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;

const inRange = (s: Surface, x: number) => x >= s.x0 - 0.001 && x <= s.x1 + 0.001;

function nearby(level: Level, floors: number[]) {
  const out: Surface[] = [];
  const seen = new Set<number>();
  for (const f of floors) {
    for (let k = f - 1; k <= f + 1; k++) {
      if (k < 1 || k >= level.byFloor.length || seen.has(k)) continue;
      seen.add(k);
      out.push(...level.byFloor[k]);
    }
  }
  return out;
}

function clampWalls(b: Body) {
  const lo = WALL_L;
  const hi = WALL_R - b.w;
  if (b.x < lo) {
    b.x = lo;
    if (b.vx < 0) b.vx = 0;
  } else if (b.x > hi) {
    b.x = hi;
    if (b.vx > 0) b.vx = 0;
  }
}

/**
 * Move a grounded body along its surface. When it runs off the end of the
 * surface it steps onto a connected one, preferring the one that climbs.
 * Returns false if there is nothing to step onto (the body starts falling).
 */
export function moveGrounded(b: Body, dx: number, level: Level): boolean {
  const s = b.surf;
  if (!s) return false;
  b.route = s.id;
  b.x += dx;
  clampWalls(b);
  const fx = feetX(b);
  if (inRange(s, fx)) {
    b.y = surfaceY(s, fx) - b.h;
    return true;
  }
  const exitX = fx > s.x1 ? s.x1 : s.x0;
  const exitY = surfaceY(s, exitX);
  let best: Surface | null = null;
  let bestY = Infinity;
  for (const c of nearby(level, [s.floor])) {
    if (c === s || !inRange(c, fx)) continue;
    if (!inRange(c, exitX) || Math.abs(surfaceY(c, exitX) - exitY) > SNAP_TOL) continue;
    const y = surfaceY(c, fx);
    if (y < bestY) {
      bestY = y;
      best = c;
    }
  }
  if (best) {
    b.surf = best;
    b.route = best.id;
    b.y = bestY - b.h;
    return true;
  }
  b.grounded = false;
  b.surf = null;
  return false;
}

/** Move an airborne body. Velocity must already include gravity. Returns true on landing. */
export function moveAir(b: Body, dt: number, level: Level): boolean {
  const prevBottom = bottom(b);
  const prevFx = feetX(b);
  b.x += b.vx * dt;
  clampWalls(b);
  b.y += b.vy * dt;
  if (b.vy < 0) return false;
  const fx = feetX(b);
  const nb = bottom(b);
  const goal = level.byFloor.length - 2;
  // No skipping the turn: you can land on the stairs you left, the next section
  // of the route, or anything lower. (The lobby, id 0, sits beside landing 1.)
  const reach = Math.max(b.route, 1) + 1;
  let best: Surface | null = null;
  let bestY = Infinity;
  for (const c of nearby(level, [floorAtY(prevBottom, goal), floorAtY(nb, goal)])) {
    if (c.id > reach || !inRange(c, fx)) continue;
    const sy = surfaceY(c, fx);
    const psy = surfaceY(c, Math.min(c.x1, Math.max(c.x0, prevFx)));
    if (prevBottom <= psy + 0.5 && nb >= sy - 0.001 && sy < bestY) {
      bestY = sy;
      best = c;
    }
  }
  if (!best) return false;
  b.y = bestY - b.h;
  b.vy = 0;
  b.grounded = true;
  b.surf = best;
  b.route = best.id;
  return true;
}
