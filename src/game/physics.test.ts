import { describe, expect, it } from "vitest";
import { FLIGHT_X0, FLIGHT_X1, GRAVITY, HALF_H, JUMP_V, MAX_FALL, PLAYER_H, PLAYER_W } from "./config";
import { generateLevel, landingY, midY } from "./level";
import { Body, bottom, feetX, moveAir, moveGrounded } from "./physics";

const level = generateLevel("full");
const surf = (floor: number, kind: string) => level.byFloor[floor].find((s) => s.kind === kind)!;
// Read through a function so TypeScript doesn't keep an earlier `surf = null` narrowing
const surfOf = (b: Body) => b.surf;

function bodyOn(kind: string, floor: number, fx: number): Body {
  const s = surf(floor, kind);
  const b: Body = { x: fx - PLAYER_W / 2, y: 0, w: PLAYER_W, h: PLAYER_H, vx: 0, vy: 0, grounded: true, surf: s, route: s.id };
  moveGrounded(b, 0, level);
  return b;
}

describe("grounded movement", () => {
  it("follows the slope of flight A", () => {
    const b = bodyOn("flightA", 3, FLIGHT_X0 + 10);
    moveGrounded(b, 20, level);
    expect(bottom(b)).toBeCloseTo(landingY(3) - (HALF_H * (feetX(b) - FLIGHT_X0)) / 80, 5);
  });

  it("walking right off a landing climbs flight A, not back down flight B", () => {
    const b = bodyOn("landing", 5, FLIGHT_X0 - 1);
    moveGrounded(b, 3, level);
    expect(b.surf?.kind).toBe("flightA");
    expect(b.surf?.floor).toBe(5);
  });

  it("walking left off a mid-landing climbs flight B", () => {
    const b = bodyOn("mid", 5, FLIGHT_X1 + 1);
    moveGrounded(b, -3, level);
    expect(b.surf?.kind).toBe("flightB");
    expect(bottom(b)).toBeLessThan(midY(5));
  });

  it("walking off the top of flight A lands on the mid-landing", () => {
    const b = bodyOn("flightA", 2, FLIGHT_X1 - 1);
    moveGrounded(b, 3, level);
    expect(b.surf?.kind).toBe("mid");
    expect(bottom(b)).toBe(midY(2));
  });

  it("walking down flight A ends on that floor's landing", () => {
    const b = bodyOn("flightA", 4, FLIGHT_X0 + 1);
    moveGrounded(b, -3, level);
    expect(b.surf?.kind).toBe("landing");
    expect(b.surf?.floor).toBe(4);
  });

  it("walls stop the body", () => {
    const b = bodyOn("landing", 2, 20);
    moveGrounded(b, -100, level);
    expect(b.x).toBe(8);
  });
});

describe("one-way platforms", () => {
  it("lands when falling onto a surface from above", () => {
    const b = bodyOn("landing", 6, 28);
    b.grounded = false;
    b.surf = null;
    b.y -= 10;
    b.vy = 200;
    let landed = false;
    for (let i = 0; i < 30 && !landed; i++) landed = moveAir(b, 1 / 60, level);
    expect(landed).toBe(true);
    const on = surfOf(b);
    expect(on?.kind).toBe("landing");
    expect(on?.floor).toBe(6);
  });

  it("passes through a surface from below while rising", () => {
    // Under flight B near the turn, then jump straight up through it
    const b = bodyOn("flightA", 7, 110);
    const startBottom = bottom(b);
    b.grounded = false;
    b.surf = null;
    b.vy = -400;
    for (let i = 0; i < 6; i++) moveAir(b, 1 / 60, level);
    expect(bottom(b)).toBeLessThan(startBottom - 20);
    expect(b.grounded).toBe(false);
  });
});

// Jump straight up (or with some sideways speed) at full height and report where you come down
function jumpFrom(kind: string, floor: number, fx: number, vx = 0) {
  const b = bodyOn(kind, floor, fx);
  b.grounded = false;
  b.surf = null;
  b.vx = vx;
  b.vy = -JUMP_V;
  for (let i = 0; i < 240; i++) {
    b.vy = Math.min(MAX_FALL, b.vy + GRAVITY / 60);
    if (moveAir(b, 1 / 60, level)) break;
  }
  const on = surfOf(b);
  return on && `${on.kind} ${on.floor}`;
}

describe("no skipping the turn", () => {
  it("a jump three quarters up flight A comes back down on flight A, not the flight above", () => {
    for (const fx of [100, 108, 116]) expect(jumpFrom("flightA", 7, fx)).toBe("flightA 7");
  });

  it("a jump three quarters up flight B comes back down on flight B, not the next floor's flight A", () => {
    for (const fx of [76, 68, 60]) expect(jumpFrom("flightB", 7, fx)).toBe("flightB 7");
  });

  it("still lets you hop the turn onto the mid-landing, or from the mid-landing onto flight B", () => {
    expect(jumpFrom("flightA", 7, FLIGHT_X1 - 6, 60)).toBe("mid 7");
    expect(jumpFrom("mid", 7, FLIGHT_X1 + 4, -60)).toBe("flightB 7");
  });

  it("still lets you jump from the lobby floor up onto the first flight", () => {
    expect(jumpFrom("lobby", 1, FLIGHT_X0 + 30, 20)).toBe("flightA 1");
  });
});
