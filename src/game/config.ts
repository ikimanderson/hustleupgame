// Every tunable number in one place. Units: internal pixels and seconds.

export const VIEW_W = 256;
export const VIEW_H = 224;
export const HUD_H = 12;

// Stairwell cutaway (left) and window strip (right)
export const WALL_L = 8; // inner face of left wall
export const WALL_R = 168; // inner face of right wall
export const STRIP_X = 176; // window strip starts here
export const LAND_W = 40; // landing width
export const FLIGHT_X0 = WALL_L + LAND_W; // 48
export const FLIGHT_X1 = WALL_R - LAND_W; // 128
export const FLOOR_H = 96; // one floor
export const HALF_H = FLOOR_H / 2; // rise of one flight
export const STEPS_PER_FLIGHT = 10;

export const TOP_FLOOR = 94;
export const QUICK_FLOOR = 20;
export const CHECKPOINT_EVERY = 10;

export type Mode = "full" | "quick";
export const goalFloor = (m: Mode) => (m === "full" ? TOP_FLOOR : QUICK_FLOOR);

// Player physics
export const PLAYER_W = 10;
export const PLAYER_H = 22;
export const RUN_SPEED = 84;
export const BOOST_MULT = 1.45;
export const BOOST_TIME = 5;
export const GROUND_ACCEL = 700;
export const GROUND_DECEL = 900;
export const AIR_ACCEL = 450;
// A floaty 16-bit arc (~56 px apex, 0.8 s in the air) so you can clear a
// climber who is a step or two uphill on a 0.6 slope.
export const GRAVITY = 700;
export const JUMP_V = 280;
export const JUMP_CUT = 2.6; // gravity multiplier when jump is released early
export const MAX_FALL = 380;
export const COYOTE = 0.08;
export const JUMP_BUFFER = 0.11;
export const SNAP_TOL = 2.5; // px tolerance when stepping between surfaces

// Damage and status
export const HEARTS = 3;
export const LIVES = 3;
export const INVULN = 1.3;
export const STUN = 0.32;
export const BUMP_COOLDOWN = 0.45;
export const CROWD_MULT = 0.5; // squeezing past a climber halves your speed
export const CROWD_TALK = 1.2; // seconds between "on your left!" lines
export const SLIP_TIME = 0.55;
export const SLIP_SPEED = 105;
export const TAPOUT_TIME = 2.2;
export const COUNTDOWN = 2.4;

// Scoring
export const TOKEN_DOLLARS = 25;
export const TOKEN_POINTS = 100;
export const FLOOR_POINTS = 50;
export const WATER_FULL_POINTS = 50;
export const PAR_SECONDS: Record<Mode, number> = { full: 420, quick: 90 };
export const TIME_BONUS_PER_SEC = 20;

// Hazard tuning per zone. Zones split the climb in thirds of the goal,
// so the full climb is floors 1-30, 31-60, 61-94 and the quick climb ramps faster.
export const ZONES = [
  { walker: 0.35, sitter: 0.2, puddle: 0.15, door: 0, bottleEvery: 0, bottleSpeed: 0 },
  { walker: 0.5, sitter: 0.25, puddle: 0.25, door: 0.4, bottleEvery: 3.6, bottleSpeed: 72 },
  { walker: 0.6, sitter: 0.3, puddle: 0.32, door: 0.65, bottleEvery: 2.3, bottleSpeed: 96 },
];
export const zoneOf = (floor: number, goal: number) => {
  const f = floor / goal;
  return f <= 0.32 ? 0 : f <= 0.64 ? 1 : 2;
};

// Real floor numbers, set for each climb
/** Water bottles start falling from this floor. */
export const BOTTLES_FROM: Record<Mode, number> = { full: 33, quick: 12 };
/** Stairwell doors swing open from this floor up. */
export const DOORS_FROM: Record<Mode, number> = { full: 62, quick: 16 };

export const DOOR_OPEN = 0.9;
export const DOOR_WARN = 0.6;

export const SEED = 0x94_1632;
