import { describe, expect, it } from "vitest";
import { recordRun } from "./autopilot";
import { MAX_STEPS, Recorder, SIM_VERSION, codeInput, decodeInputs, inputCode, replayRun } from "./replay";
import { bottleHop } from "./world";

/**
 * Where the autopilot's quick climb ends. If this changes, the game now plays
 * differently: bump SIM_VERSION in replay.ts (so pages from before the change
 * stop sending scores that won't replay) and record the new numbers here.
 */
const GOLDEN: Record<number, { floor: number; time: number; ended: boolean }> = {
  1: { floor: 14, time: 115.9999999999947, ended: true },
};

describe("run replays", () => {
  it("packs each step's controls and reads them back", () => {
    for (let c = 0; c < 16; c++) expect(inputCode(codeInput(c))).toBe(c);
    const rec = new Recorder();
    const a = codeInput(2), b = codeInput(2 | 4 | 8);
    for (let i = 0; i < 100; i++) rec.add(a);
    rec.add(b);
    for (let i = 0; i < 40; i++) rec.add(codeInput(6));
    expect(rec.encode()).toBe("22s,e1,614");
    expect(decodeInputs(rec.encode())).toEqual({ codes: [2, 14, 6], counts: [100, 1, 40], steps: 141 });
  });

  it("turns away malformed recordings and ones longer than an hour", () => {
    for (const bad of [undefined, 3, "", "z1", "21,", "2", "20", "2-1", "21,,21", "2zzzzz"]) {
      expect(decodeInputs(bad)).toBeNull();
    }
    const hour = MAX_STEPS.toString(36);
    expect(decodeInputs(`0${hour}`)?.steps).toBe(MAX_STEPS);
    expect(decodeInputs(`0${hour},01`)).toBeNull();
  });

  it("lands exactly where the live run did, hazards and all", () => {
    for (const mode of ["quick", "full"] as const) {
      for (const maxSteps of [60 * 20, 60 * 75, 60 * 400]) {
        const run = recordRun(mode, { maxSteps });
        const again = replayRun(mode, decodeInputs(run.inputs)!);
        expect(again).toEqual({ floor: run.floor, time: run.time, ended: run.ended });
      }
    }
  });

  it("stops at the end of a run, whatever comes after", () => {
    const run = recordRun("quick", { maxSteps: 60 * 400 });
    expect(run.ended).toBe(true);
    const extra = decodeInputs(`${run.inputs},2${(60 * 30).toString(36)}`)!;
    expect(replayRun("quick", extra)).toEqual({ floor: run.floor, time: run.time, ended: true });
  });

  it("plays the autopilot's climb the same as when SIM_VERSION was set", () => {
    const run = recordRun("quick", { maxSteps: 60 * 400 });
    expect(replayRun("quick", decodeInputs(run.inputs)!)).toEqual(GOLDEN[SIM_VERSION]);
  });

  it("bounces bottles 7 px high, about three times a second", () => {
    const at = (t: number) => bottleHop({ id: 0, s: 0, speed: 0, t });
    const period = Math.PI / 9;
    expect(at(0)).toBe(0);
    expect(at(period / 2)).toBeCloseTo(7, 6);
    expect(at(period * 3.5)).toBeCloseTo(7, 6);
    for (let t = 0; t < 2; t += 0.01) {
      expect(at(t)).toBeGreaterThanOrEqual(0);
      expect(at(t)).toBeLessThanOrEqual(7);
    }
  });
});
