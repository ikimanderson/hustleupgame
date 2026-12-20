import { describe, expect, it } from "vitest";
import { Mode } from "./config";
import { PATH_PER_FLOOR, pathPoint } from "./level";
import { feetX } from "./physics";
import { Input, World, createWorld, respawn, stepWorld, warpTo } from "./world";

const DT = 1 / 60;

function clearHazards(w: World) {
  w.level.walkers = [];
  w.level.sitters = [];
  w.level.puddles = [];
  w.level.doors = [];
  w.doorOpen = [];
  w.walkerS = [];
  w.bottleTimer = Infinity;
}

// Steers like a player who never jumps: right up A flights, left up B flights.
function autopilot(w: World): Input {
  const k = w.player.surf?.kind;
  const right = k === "flightA" || k === "landing" || k === "lobby";
  const left = k === "mid" || k === "flightB";
  return { left, right: right && !left, jumpHeld: false, jumpPressed: false };
}

function run(mode: Mode, maxSeconds: number) {
  const w = createWorld(mode);
  clearHazards(w);
  let last: Input = { left: false, right: true, jumpHeld: false, jumpPressed: false };
  for (let i = 0; i < maxSeconds / DT && w.state !== "finished"; i++) {
    if (w.player.grounded) last = autopilot(w);
    stepWorld(w, last, DT);
  }
  return w;
}

describe("world", () => {
  it("counts down before the race clock starts", () => {
    const w = createWorld("quick");
    stepWorld(w, { left: false, right: true, jumpHeld: false, jumpPressed: false }, DT);
    expect(w.state).toBe("countdown");
    expect(w.time).toBe(0);
    expect(w.player.x).toBe(20);
  });

  it("reaches the top of the quick climb by walking the switchbacks", () => {
    const w = run("quick", 120);
    expect(w.state).toBe("finished");
    expect(w.result?.floor).toBe(20);
    expect(w.maxFloor).toBe(20);
  });

  it("reaches floor 94 on the full climb in a sensible time", () => {
    const w = run("full", 600);
    expect(w.state).toBe("finished");
    expect(w.result!.time).toBeGreaterThan(150);
    expect(w.result!.time).toBeLessThan(330);
  });

  it("hits a checkpoint at floor 10 and respawns there", () => {
    const w = run("quick", 120);
    expect(w.checkpoint).toBe(10);
    w.state = "play";
    w.player.hearts = 0;
    respawn(w);
    expect(w.player.surf?.kind).toBe("landing");
    expect(w.player.surf?.floor).toBe(10);
    expect(w.player.hearts).toBe(3);
  });

  // Put one climber d0 px ahead of the player running up flight A, then jump (or not)
  function passClimber(fire: boolean, d0: number, jump: boolean) {
    const w = createWorld("quick");
    clearHazards(w);
    w.level.walkers = [{ id: 999, s: 9 * PATH_PER_FLOOR, speed: fire ? 15 : 28, look: 1, fire }];
    w.walkerS = [9 * PATH_PER_FLOOR];
    w.state = "play";
    warpTo(w, 3);
    let placedAt = -1;
    let touched = false;
    let passedAt = -1;
    for (let i = 0; i < 360 && passedAt < 0; i++) {
      let inp: Input = { left: false, right: true, jumpHeld: jump && placedAt >= 0, jumpPressed: false };
      if (placedAt < 0 && w.player.surf?.kind === "flightA" && feetX(w.player) >= 64) {
        placedAt = i;
        w.walkerS[0] = 2 * PATH_PER_FLOOR + (feetX(w.player) + d0 - 48);
        inp = { left: false, right: true, jumpHeld: jump, jumpPressed: jump };
      }
      stepWorld(w, inp, DT);
      if (w.player.crowd > 0) touched = true;
      if (placedAt >= 0 && feetX(w.player) > pathPoint(w.walkerS[0], w.goal).x + 10) passedAt = i;
    }
    return { touched, seconds: passedAt < 0 ? Infinity : (passedAt - placedAt) * DT };
  }

  it("a slow climber can be jumped cleanly with a fair timing window", () => {
    for (const fire of [false, true]) {
      const clean = [];
      for (let d0 = 6; d0 <= 44; d0 += 2) {
        const r = passClimber(fire, d0, true);
        if (!r.touched && r.seconds < 2) clean.push(d0);
      }
      // at least 8 px of run-up distance works, about 0.15 s of timing
      expect(clean.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("walking into a climber slows you down but never traps you", () => {
    for (const fire of [false, true]) {
      const r = passClimber(fire, 20, false);
      expect(r.touched).toBe(true);
      expect(r.seconds).toBeLessThan(3);
    }
  });

  it("drops water bottles on the quick climb from floor 12", () => {
    const w = createWorld("quick");
    clearHazards(w);
    const still: Input = { left: false, right: false, jumpHeld: false, jumpPressed: false };
    while (w.state === "countdown") stepWorld(w, still, DT);
    const watch = (floor: number) => {
      warpTo(w, floor);
      w.bottleTimer = 0;
      let most = 0;
      for (let i = 0; i < 12 / DT; i++) {
        w.player.invuln = 99;
        stepWorld(w, still, DT);
        most = Math.max(most, w.bottles.length);
      }
      return most;
    };
    expect(watch(11)).toBe(0);
    expect(watch(12)).toBeGreaterThan(0);
    expect(watch(18)).toBeGreaterThan(0); // on 19 they would drop from above the top, so none come
  });

  it("drops no water bottles until you're above floor 32", () => {
    const w = createWorld("full");
    clearHazards(w);
    const still: Input = { left: false, right: false, jumpHeld: false, jumpPressed: false };
    while (w.state === "countdown") stepWorld(w, still, DT);
    // stand on a floor for 12 seconds and report the most bottles seen at once
    const watch = (floor: number) => {
      warpTo(w, floor);
      w.bottleTimer = 0;
      let most = 0;
      for (let i = 0; i < 12 / DT; i++) {
        w.player.invuln = 99;
        stepWorld(w, still, DT);
        most = Math.max(most, w.bottles.length);
      }
      return most;
    };
    expect(watch(20)).toBe(0);
    expect(watch(32)).toBe(0); // in the middle zone, which used to start bottles at 31
    expect(watch(33)).toBeGreaterThan(0);
  });

  it("flags a dev warp so the run can't count as a best time", () => {
    const w = createWorld("full");
    expect(w.warped).toBe(false);
    warpTo(w, 50);
    expect(w.warped).toBe(true);
    expect(w.player.surf?.floor).toBe(50);
  });

  it("a jump lifts the player off the stairs", () => {
    const w = createWorld("quick");
    clearHazards(w);
    for (let i = 0; i < 200; i++) stepWorld(w, { left: false, right: false, jumpHeld: false, jumpPressed: false }, DT);
    expect(w.state).toBe("play");
    const y0 = w.player.y;
    stepWorld(w, { left: false, right: false, jumpHeld: true, jumpPressed: true }, DT);
    for (let i = 0; i < 15; i++) stepWorld(w, { left: false, right: false, jumpHeld: true, jumpPressed: false }, DT);
    expect(w.player.y).toBeLessThan(y0 - 25);
  });
});
