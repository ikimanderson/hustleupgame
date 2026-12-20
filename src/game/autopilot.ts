import { Mode } from "./config";
import { Recorder, STEP } from "./replay";
import { Input, World, createWorld, stepWorld } from "./world";

// For tests only: a simple bot that plays the real game, hazards and all, so
// recorded runs can be replayed. It runs toward the next flight and hops now
// and then. Everything it does depends only on the world, so it is repeatable.

export function autopilotInput(w: World, step: number, held: { dir: "left" | "right" }): Input {
  const k = w.player.surf?.kind;
  if (k === "lobby" || k === "landing" || k === "flightA") held.dir = "right";
  else if (k === "mid" || k === "flightB") held.dir = "left";
  const phase = step % 50;
  return {
    left: held.dir === "left",
    right: held.dir === "right",
    jumpPressed: phase === 0,
    jumpHeld: phase < 10,
  };
}

export type RecordedRun = { inputs: string; steps: number; floor: number; time: number; ended: boolean; world: World };

/** Plays a climb with the autopilot until it ends, reaches a floor, or runs out of steps. */
export function recordRun(mode: Mode, opts: { maxSteps: number; untilFloor?: number }): RecordedRun {
  const w = createWorld(mode);
  const rec = new Recorder();
  const held = { dir: "right" as "left" | "right" };
  for (let i = 0; i < opts.maxSteps && !w.result; i++) {
    if (opts.untilFloor && w.maxFloor >= opts.untilFloor) break;
    const inp = autopilotInput(w, i, held);
    rec.add(inp);
    stepWorld(w, inp, STEP);
    w.events.length = 0;
  }
  const r = w.result;
  return {
    inputs: rec.encode(),
    steps: rec.steps,
    floor: r ? r.floor : w.maxFloor,
    time: r ? r.time : w.time,
    ended: !!r,
    world: w,
  };
}
