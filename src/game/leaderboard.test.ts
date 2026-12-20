import { describe, expect, it } from "vitest";
import {
  BOARD_SIZE, Entry, MIN_SEC_PER_FLOOR, cleanInitials, decodeEntry, encodeEntry, plausible, qualifies, rankScore,
} from "./leaderboard";
import { BoardStore, CachedStore, Deps, MemoryStore, getBoards, makeTicket, readTicket, startRun, submitScore } from "@/server/scores";
import { RecordedRun, recordRun } from "./autopilot";
import { SIM_VERSION, STEP } from "./replay";

const entry = (initials: string, floor: number, time: number): Entry => ({ initials, floor, time, date: "2026-12-19", id: initials });

describe("leaderboard rules", () => {
  it("ranks more floors first, then the faster time", () => {
    expect(rankScore(94, 300)).toBeGreaterThan(rankScore(93, 100));
    expect(rankScore(94, 250)).toBeGreaterThan(rankScore(94, 300));
    expect(rankScore(47, 120.5)).toBeGreaterThan(rankScore(47, 120.51));
  });

  it("takes three capital letters and turns away rude ones", () => {
    expect(cleanInitials("MEA")).toBe("MEA");
    for (const bad of ["mea", "ME", "MEAN", "M3A", "", null, 7, "KKK", "ASS"]) expect(cleanInitials(bad)).toBeNull();
  });

  it("knows when a run makes the board", () => {
    expect(qualifies([], 2, 10)).toBe(true);
    expect(qualifies([], 1, 10)).toBe(false); // never left the ground floor
    const full = Array.from({ length: BOARD_SIZE }, (_, i) => entry("ABC", 50 - i, 100));
    expect(qualifies(full, 41, 100)).toBe(false);
    expect(qualifies(full, 41, 99)).toBe(true);
    expect(qualifies(full, 42, 500)).toBe(true);
  });

  it("rejects floors and times an honest climb can't produce", () => {
    expect(plausible("full", 94, 220)).toBe(true);
    expect(plausible("full", 94, 93 * MIN_SEC_PER_FLOOR - 1)).toBe(false);
    expect(plausible("quick", 21, 200)).toBe(false); // above the quick climb's top
    expect(plausible("full", 12.5, 200)).toBe(false);
    expect(plausible("full", 12, Number.NaN)).toBe(false);
  });

  it("stores an entry as one string and reads it back", () => {
    const e = entry("MEA", 94, 231.45);
    expect(decodeEntry(encodeEntry(e))).toEqual(e);
    expect(decodeEntry("junk")).toBeNull();
  });
});

describe("run tickets", () => {
  it("reads back what it signed, and nothing tampered with or stale", () => {
    const t = makeTicket("s3cret", "quick", 1_000_000, "abc");
    expect(readTicket("s3cret", t, 1_060_000)).toEqual({ mode: "quick", start: 1_000_000, nonce: "abc" });
    expect(readTicket("other", t, 1_060_000)).toBeNull();
    const [body, mac] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ m: "full", s: 1_000_000, n: "abc" })).toString("base64url");
    expect(readTicket("s3cret", `${forged}.${mac}`, 1_060_000)).toBeNull();
    expect(readTicket("s3cret", `${body}.${mac}`, 1_000_000 + 7 * 3600 * 1000)).toBeNull();
  });
});

describe("score server", () => {
  function setup() {
    let clock = Date.UTC(2026, 11, 19, 15);
    const d: Deps = { store: new MemoryStore(), secret: "test", now: () => clock };
    const later = (sec: number) => { clock += sec * 1000; };
    const ticket = async (mode: "full" | "quick" = "quick") =>
      (await startRun(d, { mode, v: SIM_VERSION })).body.ticket as string;
    /** Signs a ticket, lets the run's real time pass, and sends the run. */
    const send = async (run: RecordedRun, initials = "MEA", sender = "1.2.3.4", over: Record<string, unknown> = {}) => {
      const t = await ticket(run.world.mode);
      later(run.steps * STEP + 1);
      return submitScore(d, { ticket: t, initials, floor: run.floor, time: run.time, inputs: run.inputs, v: SIM_VERSION, ...over }, sender);
    };
    return { d, later, ticket, send };
  }
  // real climbs by the autopilot: to floor 6, and one that ends in a game over
  const toSix = recordRun("quick", { maxSteps: 60 * 400, untilFloor: 6 });
  const ended = recordRun("quick", { maxSteps: 60 * 400 });

  it("adds a climb at the floor and time its replay reaches", async () => {
    const { d, send } = setup();
    expect(toSix.floor).toBe(6);
    const r = await send(toSix);
    expect(r.status).toBe(200);
    expect(r.body.rank).toBe(0);
    const boards = (await getBoards(d)).body.boards as { quick: Entry[]; full: Entry[] };
    expect(boards.quick.map((e) => [e.initials, e.floor])).toEqual([["MEA", 6]]);
    expect(boards.quick[0].time).toBeCloseTo(toSix.time, 2); // kept to the hundredth
    expect(boards.full).toEqual([]);
    expect((await send(ended, "ABC", "5.6.7.8")).body.rank).toBe(0);
  });

  it("keeps only the top ten, best first", async () => {
    const { d, send } = setup();
    for (let f = 2; f <= 13; f++) await send(recordRun("quick", { maxSteps: 60 * 400, untilFloor: f }), "ABC", `ip${f}`);
    const board = (await getBoards(d)).body.boards as { quick: Entry[] };
    expect(board.quick.map((e) => e.floor)).toEqual([13, 12, 11, 10, 9, 8, 7, 6, 5, 4]);
  });

  it("turns away a run whose numbers its replay doesn't reach", async () => {
    const { send } = setup();
    expect((await send(toSix, "MEA", "a", { floor: 7 })).body.error).toBe("replay-mismatch");
    expect((await send(toSix, "MEA", "b", { time: toSix.time - 5 })).body.error).toBe("replay-mismatch");
    // edited controls: the same claim, but a stretch of running halfway up swapped for standing still
    const parts = toSix.inputs.split(",");
    const i = parts.findIndex((p, k) => k > parts.length / 2 && p.startsWith("2"));
    parts[i] = "0" + parts[i].slice(1);
    const edited = parts.join(",");
    expect(edited).not.toBe(toSix.inputs);
    expect((await send(toSix, "MEA", "c", { inputs: edited })).body.error).toBe("replay-mismatch");
  });

  it("turns away missing controls, old pages, rude initials, bad and reused tickets", async () => {
    const { d, later, ticket, send } = setup();
    expect((await send(toSix, "MEA", "a", { inputs: undefined })).body.error).toBe("bad-inputs");
    expect((await send(toSix, "MEA", "a", { inputs: "nonsense" })).body.error).toBe("bad-inputs");
    expect((await send(toSix, "MEA", "a", { v: undefined })).body.error).toBe("old-version");
    expect((await startRun(d, { mode: "quick" })).body.error).toBe("old-version");
    expect((await send(toSix, "KKK", "a")).body.error).toBe("bad-initials");
    expect((await send(toSix, "MEA", "a", { ticket: "nope" })).body.error).toBe("bad-ticket");
    // more steps than the seconds since the ticket was signed
    const t = await ticket();
    later(5);
    const early = { ticket: t, initials: "MEA", floor: toSix.floor, time: toSix.time, inputs: toSix.inputs, v: SIM_VERSION };
    expect((await submitScore(d, early, "a")).body.error).toBe("implausible");
    later(toSix.steps * STEP);
    expect((await submitScore(d, early, "a")).status).toBe(200);
    expect((await submitScore(d, early, "a")).body.error).toBe("used-ticket");
  });

  it("slows down one sender who submits too often", async () => {
    const { send } = setup();
    const codes: number[] = [];
    for (let i = 0; i < 8; i++) codes.push((await send(toSix, "MEA", "same")).status);
    expect(codes.slice(0, 6).every((c) => c === 200)).toBe(true);
    expect(codes.slice(6)).toEqual([429, 429]);
  });
});

describe("board memo", () => {
  function counting() {
    const inner = new MemoryStore();
    let reads = 0;
    let fail = false;
    const store: BoardStore = {
      top: (m) => { reads++; return fail ? Promise.reject(new Error("down")) : inner.top(m); },
      add: (m, s, e) => inner.add(m, s, e),
      claim: (n) => inner.claim(n),
      hit: (k) => inner.hit(k),
    };
    let clock = 0;
    const cached = new CachedStore(store, new Map(), 5000, () => clock);
    return { cached, reads: () => reads, later: (ms: number) => { clock += ms; }, fail: (f: boolean) => { fail = f; } };
  }

  it("reads each board from the database at most once every five seconds", async () => {
    const c = counting();
    await Promise.all([c.cached.top("quick"), c.cached.top("quick"), c.cached.top("full")]);
    c.later(4000);
    await c.cached.top("quick");
    expect(c.reads()).toBe(2);
    c.later(1500);
    await c.cached.top("quick");
    expect(c.reads()).toBe(3);
  });

  it("shows a new score at once, and doesn't remember a failed read", async () => {
    const c = counting();
    expect(await c.cached.top("quick")).toEqual([]);
    await c.cached.add("quick", rankScore(5, 20), "MEA|5|2000|2026-12-19|x");
    expect(await c.cached.top("quick")).toEqual(["MEA|5|2000|2026-12-19|x"]);
    expect(c.reads()).toBe(1);
    c.later(6000);
    c.fail(true);
    await expect(c.cached.top("full")).rejects.toThrow();
    c.fail(false);
    expect(await c.cached.top("full")).toEqual([]);
    expect(c.reads()).toBe(3);
  });
});
