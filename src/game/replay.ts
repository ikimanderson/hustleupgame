import { Mode } from "./config";
import { Input, createWorld, stepWorld } from "./world";

// A run's controls, recorded step by step, so the score server can play the
// climb back through the same game code and see the floor and time it really
// reaches. The game runs at a fixed step from a fixed seed, and the world only
// uses arithmetic every browser computes the same way, so a replay lands
// exactly where the player did.

/**
 * Bump this whenever a change to the game (world, physics, level, config
 * numbers) would make the same controls play out differently. Pages loaded
 * before the bump can't save scores until they reload. The replay test fails
 * when the game changes, as a reminder.
 */
export const SIM_VERSION = 1;
/** The fixed step the game runs at. */
export const STEP = 1 / 60;
/** An hour of play. A longer recording isn't replayed. */
export const MAX_STEPS = 60 * 60 * 60;
const MAX_RUNS = 100_000;
const MAX_TEXT = 700_000;

export const inputCode = (i: Input) =>
  (i.left ? 1 : 0) | (i.right ? 2 : 0) | (i.jumpHeld ? 4 : 0) | (i.jumpPressed ? 8 : 0);
export const codeInput = (c: number): Input => ({
  left: (c & 1) !== 0,
  right: (c & 2) !== 0,
  jumpHeld: (c & 4) !== 0,
  jumpPressed: (c & 8) !== 0,
});

/** A recording: runs of identical steps. */
export type Runs = { codes: number[]; counts: number[]; steps: number };

/** Collects a run's controls as the game steps. */
export class Recorder {
  private codes: number[] = [];
  private counts: number[] = [];
  steps = 0;

  add(i: Input) {
    const c = inputCode(i);
    const n = this.codes.length;
    if (n && this.codes[n - 1] === c) this.counts[n - 1]++;
    else {
      this.codes.push(c);
      this.counts.push(1);
    }
    this.steps++;
  }

  /** One hex digit for the controls and a base-36 count per run, e.g. "0b4,21,a3". */
  encode() {
    return this.codes.map((c, i) => c.toString(16) + this.counts[i].toString(36)).join(",");
  }
}

/** Reads a recording back, or null if it's malformed or longer than an hour. */
export function decodeInputs(text: unknown): Runs | null {
  if (typeof text !== "string" || !text || text.length > MAX_TEXT) return null;
  const parts = text.split(",");
  if (parts.length > MAX_RUNS) return null;
  const codes: number[] = [];
  const counts: number[] = [];
  let steps = 0;
  for (const p of parts) {
    if (!/^[0-9a-f][0-9a-z]{1,4}$/.test(p)) return null;
    const n = parseInt(p.slice(1), 36);
    if (!(n >= 1)) return null;
    steps += n;
    if (steps > MAX_STEPS) return null;
    codes.push(parseInt(p[0], 16));
    counts.push(n);
  }
  return { codes, counts, steps };
}

/** Where a replayed run got to: its result if it ended, or where it stood when the recording stopped. */
export type Replayed = { floor: number; time: number; ended: boolean };

/** Plays a recording back through a fresh world, one fixed step at a time, as the game did. */
export function replayRun(mode: Mode, runs: Runs): Replayed {
  const w = createWorld(mode);
  play: for (let r = 0; r < runs.codes.length; r++) {
    const inp = codeInput(runs.codes[r]);
    for (let k = 0; k < runs.counts[r]; k++) {
      if (w.result) break play;
      stepWorld(w, inp, STEP);
      w.events.length = 0;
    }
  }
  return w.result
    ? { floor: w.result.floor, time: w.result.time, ended: true }
    : { floor: w.maxFloor, time: w.time, ended: false };
}
