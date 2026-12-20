import {
  AIR_ACCEL,
  BOTTLES_FROM,
  BOOST_MULT,
  BOOST_TIME,
  BUMP_COOLDOWN,
  COUNTDOWN,
  COYOTE,
  CROWD_MULT,
  CROWD_TALK,
  DOOR_OPEN,
  DOOR_WARN,
  FLOOR_H,
  FLOOR_POINTS,
  GRAVITY,
  GROUND_ACCEL,
  GROUND_DECEL,
  HEARTS,
  INVULN,
  JUMP_BUFFER,
  JUMP_CUT,
  JUMP_V,
  LIVES,
  MAX_FALL,
  Mode,
  PLAYER_H,
  PLAYER_W,
  RUN_SPEED,
  SLIP_SPEED,
  SLIP_TIME,
  STUN,
  TAPOUT_TIME,
  TOKEN_POINTS,
  WALL_L,
  WATER_FULL_POINTS,
  ZONES,
  zoneOf,
} from "./config";
import { raised, timeBonus } from "./format";
import {
  Door,
  Level,
  PATH_PER_FLOOR,
  floorAtY,
  generateLevel,
  isCheckpoint,
  landingY,
  pathLength,
  pathPoint,
  surfaceY,
} from "./level";
import { Body, bottom, feetX, moveAir, moveGrounded, overlap } from "./physics";
import { Rng, makeRng } from "./rng";

export type Input = { left: boolean; right: boolean; jumpHeld: boolean; jumpPressed: boolean };
export const NO_INPUT: Input = { left: false, right: false, jumpHeld: false, jumpPressed: false };

export type Anim = "idle" | "run" | "jump" | "fall" | "hurt" | "slip" | "celebrate" | "tapped";
export type Player = Body & {
  facing: 1 | -1;
  coyote: number;
  jumpBuf: number;
  jumpHeld: boolean;
  invuln: number;
  stun: number;
  slip: number;
  slipDir: number;
  boost: number;
  bumpCd: number;
  crowd: number; // > 0 while squeezing past another climber
  hearts: number;
  anim: Anim;
  animT: number;
};

export type Bottle = { id: number; s: number; speed: number; t: number };
export type EventType =
  | "jump" | "land" | "coin" | "water" | "boost" | "life" | "hit" | "bump" | "slip"
  | "floor" | "checkpoint" | "tapout" | "respawn" | "finish" | "gameover" | "splash"
  | "door" | "count" | "go";
export type GameEvent = { t: EventType; x: number; y: number; n?: number };

export type State = "countdown" | "play" | "tapped" | "finished" | "over";
export type Result = { time: number; tokens: number; raised: number; score: number; floor: number };

export type World = {
  level: Level;
  mode: Mode;
  goal: number;
  player: Player;
  walkerS: number[];
  bottles: Bottle[];
  bottleTimer: number;
  nextId: number;
  taken: Set<number>;
  doorOpen: boolean[];
  time: number; // race clock, runs from GO
  clock: number; // world clock, drives doors and animation
  floor: number;
  maxFloor: number;
  checkpoint: number;
  lives: number;
  tokens: number;
  score: number;
  state: State;
  stateT: number;
  events: GameEvent[];
  rng: Rng;
  result: Result | null;
  warped: boolean; // a dev warp was used, so this run can't count as a best
};

function makePlayer(floor: number): Player {
  const surf = null;
  return {
    x: WALL_L + 12,
    y: landingY(floor) - PLAYER_H,
    w: PLAYER_W,
    h: PLAYER_H,
    vx: 0,
    vy: 0,
    grounded: true,
    surf,
    route: 0, // set by placeOnLanding
    facing: 1,
    coyote: 0,
    jumpBuf: 0,
    jumpHeld: false,
    invuln: 0,
    stun: 0,
    slip: 0,
    slipDir: 0,
    boost: 0,
    bumpCd: 0,
    crowd: 0,
    hearts: HEARTS,
    anim: "idle",
    animT: 0,
  };
}

function placeOnLanding(w: World, floor: number) {
  const p = w.player;
  const land = w.level.byFloor[floor].find((s) => s.kind === "landing")!;
  p.x = WALL_L + 12;
  p.y = land.y0 - p.h;
  p.vx = 0;
  p.vy = 0;
  p.grounded = true;
  p.surf = land;
  p.route = land.id;
}

export function createWorld(mode: Mode, seed?: number): World {
  const level = generateLevel(mode, seed);
  const w: World = {
    level,
    mode,
    goal: level.goal,
    player: makePlayer(1),
    walkerS: level.walkers.map((k) => k.s),
    bottles: [],
    bottleTimer: 2,
    nextId: 1,
    taken: new Set(),
    doorOpen: level.doors.map(() => false),
    time: 0,
    clock: 0,
    floor: 1,
    maxFloor: 1,
    checkpoint: 1,
    lives: LIVES,
    tokens: 0,
    score: 0,
    state: "countdown",
    stateT: COUNTDOWN,
    events: [],
    rng: makeRng(0xbeef),
    result: null,
    warped: false,
  };
  placeOnLanding(w, 1);
  return w;
}

const emit = (w: World, t: EventType, x: number, y: number, n?: number) => w.events.push({ t, x, y, n });
const approach = (v: number, target: number, step: number) =>
  v < target ? Math.min(target, v + step) : Math.max(target, v - step);

/** Approximate path distance of the player, for spawning bottles ahead. */
export function playerPathS(w: World) {
  const p = w.player;
  const f = floorAtY(bottom(p), w.goal);
  const frac = Math.max(0, Math.min(1, (landingY(f) - bottom(p)) / FLOOR_H));
  return (f - 1) * PATH_PER_FLOOR + frac * PATH_PER_FLOOR;
}

export function doorPhase(d: Door, clock: number): "closed" | "warn" | "open" {
  const t = (clock + d.phase) % d.period;
  if (t > d.period - DOOR_OPEN) return "open";
  if (t > d.period - DOOR_OPEN - DOOR_WARN) return "warn";
  return "closed";
}

// Hitboxes are a little smaller than the sprites so near-misses feel fair
export const walkerBox = (fire: boolean) => (fire ? { w: 10, h: 18 } : { w: 8, h: 16 });
export const SITTER_BOX = { w: 12, h: 13 };
export const BOTTLE_BOX = { w: 6, h: 7 };
/**
 * A bottle bounces 7 px high, about three hops a second. It counts for hits, so
 * it is plain arithmetic: browsers may round Math.sin differently, and a score
 * replay on the server has to land exactly where the player did.
 */
const HOP_PERIOD = Math.PI / 9;
export const bottleHop = (b: Bottle) => {
  const ph = (b.t % HOP_PERIOD) / HOP_PERIOD;
  return 28 * ph * (1 - ph);
};

function knock(p: Player, dir: number, vx: number, vy: number) {
  p.vx = dir * vx;
  p.vy = -vy;
  p.grounded = false;
  p.surf = null;
  p.slip = 0;
}

function hurt(w: World, fromX: number, forceDir?: number) {
  const p = w.player;
  const dir = forceDir ?? (feetX(p) < fromX ? -1 : 1);
  p.hearts -= 1;
  p.invuln = INVULN;
  p.stun = STUN;
  knock(p, dir, 110, 150);
  emit(w, "hit", feetX(p), p.y);
  if (p.hearts <= 0) {
    w.state = "tapped";
    w.stateT = TAPOUT_TIME;
    p.anim = "tapped";
    emit(w, "tapout", feetX(p), p.y);
  }
}

function bump(w: World, fromX: number) {
  const p = w.player;
  const dir = feetX(p) < fromX ? -1 : 1;
  p.stun = STUN;
  p.bumpCd = BUMP_COOLDOWN;
  knock(p, dir, 95, 120);
  emit(w, "bump", feetX(p), p.y);
}

function updatePlayer(w: World, inp: Input, dt: number) {
  const p = w.player;
  const lvl = w.level;
  p.invuln = Math.max(0, p.invuln - dt);
  p.stun = Math.max(0, p.stun - dt);
  p.slip = Math.max(0, p.slip - dt);
  p.boost = Math.max(0, p.boost - dt);
  p.bumpCd = Math.max(0, p.bumpCd - dt);
  p.crowd = Math.max(0, p.crowd - dt);
  p.coyote = Math.max(0, p.coyote - dt);
  p.jumpBuf = Math.max(0, p.jumpBuf - dt);
  if (inp.jumpPressed) p.jumpBuf = JUMP_BUFFER;
  p.jumpHeld = inp.jumpHeld;

  const locked = p.stun > 0 || p.slip > 0;
  const dir = locked ? 0 : (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  const speed = RUN_SPEED * (p.boost > 0 ? BOOST_MULT : 1) * (p.crowd > 0 ? CROWD_MULT : 1);
  if (p.slip > 0) p.vx = p.slipDir * SLIP_SPEED;
  else if (p.stun > 0) p.vx = approach(p.vx, 0, (p.grounded ? GROUND_DECEL : 120) * dt);
  else {
    const accel = p.grounded ? (dir !== 0 ? GROUND_ACCEL : GROUND_DECEL) : AIR_ACCEL;
    p.vx = approach(p.vx, dir * speed, accel * dt);
  }
  if (dir !== 0) p.facing = dir as 1 | -1;

  if (p.jumpBuf > 0 && (p.grounded || p.coyote > 0) && !locked) {
    p.vy = -JUMP_V;
    p.grounded = false;
    p.surf = null;
    p.coyote = 0;
    p.jumpBuf = 0;
    emit(w, "jump", feetX(p), bottom(p));
  }

  if (p.grounded) {
    if (!moveGrounded(p, p.vx * dt, lvl)) p.coyote = COYOTE;
  } else {
    const g = GRAVITY * (p.vy < 0 && !p.jumpHeld ? JUMP_CUT : 1);
    p.vy = Math.min(MAX_FALL, p.vy + g * dt);
    if (moveAir(p, dt, lvl)) {
      p.stun = Math.min(p.stun, 0.08);
      emit(w, "land", feetX(p), bottom(p));
    }
  }

  // Puddles: step in one while on the ground and you slide back down
  if (p.grounded && p.slip <= 0 && p.surf) {
    const fx = feetX(p);
    for (const pd of lvl.puddles) {
      if (pd.surf === p.surf.id && fx >= pd.x0 && fx <= pd.x1) {
        p.slip = SLIP_TIME;
        p.slipDir = p.surf.kind === "flightA" ? -1 : 1;
        emit(w, "slip", fx, bottom(p));
        break;
      }
    }
  }

  // Animation state
  const prev = p.anim;
  if (p.invuln > INVULN - 0.35 && p.stun > 0) p.anim = "hurt";
  else if (p.slip > 0) p.anim = "slip";
  else if (!p.grounded) p.anim = p.vy < 0 ? "jump" : "fall";
  else if (Math.abs(p.vx) > 4) p.anim = "run";
  else p.anim = "idle";
  p.animT = prev === p.anim ? p.animT + dt * (p.anim === "run" ? Math.abs(p.vx) / RUN_SPEED : 1) : 0;
}

function updateActors(w: World, dt: number) {
  const p = w.player;
  const lvl = w.level;
  const pf = w.floor;
  const px = p.x, py = p.y;
  const total = pathLength(w.goal);

  // Walkers climb slowly; only the ones near the player move. Running into one
  // doesn't knock you back: you squeeze past at half speed. Jumping over is faster.
  lvl.walkers.forEach((wk, i) => {
    const pt0 = pathPoint(w.walkerS[i], w.goal);
    if (pt0.floor < pf - 2 || pt0.floor > pf + 3) return;
    w.walkerS[i] = Math.min(total - 1, w.walkerS[i] + wk.speed * dt);
    if (w.state !== "play" || p.invuln > 0) return;
    const pt = pathPoint(w.walkerS[i], w.goal);
    const bx = walkerBox(wk.fire);
    if (!overlap(px, py, p.w, p.h, pt.x - bx.w / 2, pt.y - bx.h, bx.w, bx.h)) return;
    p.crowd = 0.1;
    if (p.bumpCd <= 0) {
      p.bumpCd = CROWD_TALK;
      emit(w, "bump", feetX(p), p.y);
    }
  });

  // Climbers sitting on the steps are a wall: jump them or get knocked back
  if (w.state === "play" && p.invuln <= 0 && p.stun <= 0) {
    for (const st of lvl.sitters) {
      const surf = lvl.surfaces[st.surf];
      if (Math.abs(surf.floor - pf) > 1) continue;
      const sy = surfaceY(surf, st.x);
      if (overlap(px, py, p.w, p.h, st.x - SITTER_BOX.w / 2, sy - SITTER_BOX.h, SITTER_BOX.w, SITTER_BOX.h)) {
        bump(w, st.x);
        break;
      }
    }
  }

  // Bottles bounce down the flights toward the player, from this climb's BOTTLES_FROM floor
  const z = ZONES[zoneOf(pf, w.goal)];
  const ps = playerPathS(w);
  if (z.bottleEvery > 0 && pf >= BOTTLES_FROM[w.mode] && w.state === "play") {
    w.bottleTimer -= dt;
    if (w.bottleTimer <= 0) {
      w.bottleTimer = z.bottleEvery * w.rng.range(0.7, 1.3);
      const s = ps + PATH_PER_FLOOR * w.rng.range(1.25, 1.75);
      if (s < total - 4) w.bottles.push({ id: w.nextId++, s, speed: z.bottleSpeed * w.rng.range(0.9, 1.15), t: 0 });
    }
  }
  w.bottles = w.bottles.filter((b) => {
    b.s -= b.speed * dt;
    b.t += dt;
    if (b.s <= 0 || b.s < ps - PATH_PER_FLOOR * 2.5) return false;
    if (w.state !== "play" || p.invuln > 0) return true;
    const pt = pathPoint(b.s, w.goal);
    const top = pt.y - BOTTLE_BOX.h - bottleHop(b);
    if (overlap(px, py, p.w, p.h, pt.x - BOTTLE_BOX.w / 2, top, BOTTLE_BOX.w, BOTTLE_BOX.h)) {
      hurt(w, pt.x);
      emit(w, "splash", pt.x, top);
      return false;
    }
    return true;
  });

  // Stairwell doors swing open on a timer
  lvl.doors.forEach((d, i) => {
    const open = doorPhase(d, w.clock) === "open";
    if (open && !w.doorOpen[i] && Math.abs(d.floor - pf) <= 1) emit(w, "door", WALL_L + 20, landingY(d.floor) - 16);
    w.doorOpen[i] = open;
    if (!open || w.state !== "play" || p.invuln > 0) return;
    const ly = landingY(d.floor);
    if (overlap(px, py, p.w, p.h, WALL_L + 2, ly - 30, 50, 31)) hurt(w, WALL_L, 1);
  });

  // Pickups
  if (w.state !== "play") return;
  for (const pk of lvl.pickups) {
    if (w.taken.has(pk.id) || Math.abs(pk.floor - pf) > 1) continue;
    if (!overlap(px, py, p.w, p.h, pk.x - 4, pk.y - 4, 8, 8)) continue;
    w.taken.add(pk.id);
    if (pk.kind === "token") {
      w.tokens += 1;
      w.score += TOKEN_POINTS;
      emit(w, "coin", pk.x, pk.y);
    } else if (pk.kind === "water") {
      if (p.hearts < HEARTS) p.hearts += 1;
      else w.score += WATER_FULL_POINTS;
      emit(w, "water", pk.x, pk.y);
    } else if (pk.kind === "boost") {
      p.boost = BOOST_TIME;
      emit(w, "boost", pk.x, pk.y);
    } else {
      w.lives += 1;
      emit(w, "life", pk.x, pk.y);
    }
  }
}

function updateProgress(w: World) {
  const p = w.player;
  w.floor = floorAtY(bottom(p), w.goal);
  if (!p.grounded || !p.surf) return;
  if (w.floor > w.maxFloor) {
    w.score += FLOOR_POINTS * (w.floor - w.maxFloor);
    w.maxFloor = w.floor;
    emit(w, "floor", feetX(p), p.y, w.floor);
  }
  const s = p.surf;
  if (s.kind === "landing" && isCheckpoint(s.floor, w.goal) && s.floor > w.checkpoint) {
    w.checkpoint = s.floor;
    emit(w, "checkpoint", feetX(p), p.y, s.floor);
  }
  if (s.kind === "landing" && s.floor === w.goal) {
    w.state = "finished";
    w.stateT = 0;
    p.anim = "celebrate";
    p.vx = 0;
    const bonus = timeBonus(w.mode, w.time);
    w.score += bonus;
    w.result = { time: w.time, tokens: w.tokens, raised: raised(w.tokens), score: w.score, floor: w.goal };
    emit(w, "finish", feetX(p), p.y);
  }
}

export function respawn(w: World) {
  const p = w.player;
  placeOnLanding(w, w.checkpoint);
  p.hearts = HEARTS;
  p.invuln = 2;
  p.stun = 0;
  p.slip = 0;
  p.boost = 0;
  p.anim = "idle";
  w.bottles = [];
  w.bottleTimer = 2.5;
  w.floor = w.checkpoint;
  w.state = "play";
  emit(w, "respawn", feetX(p), p.y);
}

/** Advance the world by one fixed step. Events for this step land in w.events. */
export function stepWorld(w: World, inp: Input, dt: number) {
  w.clock += dt;
  const p = w.player;
  switch (w.state) {
    case "countdown": {
      const before = Math.ceil(w.stateT / (COUNTDOWN / 3));
      w.stateT -= dt;
      const after = Math.ceil(w.stateT / (COUNTDOWN / 3));
      if (after !== before && after > 0) emit(w, "count", 0, 0, after);
      if (w.stateT <= 0) {
        w.state = "play";
        emit(w, "go", 0, 0);
      }
      updateActors(w, dt);
      break;
    }
    case "play":
      w.time += dt;
      updatePlayer(w, inp, dt);
      updateActors(w, dt);
      if (w.state === "play") updateProgress(w);
      break;
    case "tapped":
      w.time += dt;
      w.stateT -= dt;
      p.animT += dt;
      if (!p.grounded) {
        p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);
        moveAir(p, dt, w.level);
      } else p.vx = 0;
      updateActors(w, dt);
      if (w.stateT <= 0) {
        w.lives -= 1;
        if (w.lives <= 0) {
          w.state = "over";
          w.result = { time: w.time, tokens: w.tokens, raised: raised(w.tokens), score: w.score, floor: w.maxFloor };
          emit(w, "gameover", feetX(p), p.y);
        } else respawn(w);
      }
      break;
    case "finished":
    case "over":
      w.stateT += dt;
      p.animT += dt;
      break;
  }
}

/** Dev-only: jump straight to a floor's landing to test later zones and the finish. */
export function warpTo(w: World, floor: number) {
  const f = Math.max(1, Math.min(w.goal - 1, floor));
  w.warped = true;
  placeOnLanding(w, f);
  w.floor = f;
  w.maxFloor = Math.max(w.maxFloor, f);
  w.bottles = [];
}
