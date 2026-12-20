import { describe, expect, it } from "vitest";
import {
  BOARD_SIZE, Entry, MIN_SEC_PER_FLOOR, cleanInitials, decodeEntry, encodeEntry, plausible, qualifies, rankScore,
} from "./leaderboard";
import { Deps, MemoryStore, getBoards, makeTicket, readTicket, startRun, submitScore } from "@/server/scores";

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
      (await startRun(d, { mode })).body.ticket as string;
    return { d, later, ticket };
  }

  it("adds a climb and returns its place on the board", async () => {
    const { d, later, ticket } = setup();
    const t = await ticket();
    later(50);
    const r = await submitScore(d, { ticket: t, initials: "MEA", floor: 20, time: 45.2 }, "1.2.3.4");
    expect(r.status).toBe(200);
    expect(r.body.rank).toBe(0);
    const boards = (await getBoards(d)).body.boards as { quick: Entry[]; full: Entry[] };
    expect(boards.quick.map((e) => [e.initials, e.floor, e.time])).toEqual([["MEA", 20, 45.2]]);
    expect(boards.full).toEqual([]);
  });

  it("keeps only the top ten, best first", async () => {
    const { d, later, ticket } = setup();
    for (let i = 0; i < 12; i++) {
      const t = await ticket("full");
      later(400);
      await submitScore(d, { ticket: t, initials: "ABC", floor: 10 + i, time: 300 }, `ip${i}`);
    }
    const board = (await getBoards(d)).body.boards as { full: Entry[] };
    expect(board.full.map((e) => e.floor)).toEqual([21, 20, 19, 18, 17, 16, 15, 14, 13, 12]);
  });

  it("turns away a reused ticket, rude initials, and times faster than the clock allows", async () => {
    const { d, later, ticket } = setup();
    const t = await ticket();
    later(10);
    // 20 floors can't be climbed in the 10 seconds since the ticket
    expect((await submitScore(d, { ticket: t, initials: "MEA", floor: 5, time: 40 }, "a")).body.error).toBe("implausible");
    expect((await submitScore(d, { ticket: t, initials: "MEA", floor: 20, time: 5 }, "a")).body.error).toBe("implausible");
    expect((await submitScore(d, { ticket: t, initials: "KKK", floor: 3, time: 8 }, "a")).body.error).toBe("bad-initials");
    expect((await submitScore(d, { ticket: "nope", initials: "MEA", floor: 3, time: 8 }, "a")).body.error).toBe("bad-ticket");
    expect((await submitScore(d, { ticket: t, initials: "MEA", floor: 3, time: 8 }, "a")).status).toBe(200);
    expect((await submitScore(d, { ticket: t, initials: "MEA", floor: 3, time: 8 }, "a")).body.error).toBe("used-ticket");
  });

  it("slows down one sender who submits too often", async () => {
    const { d, later, ticket } = setup();
    const codes: number[] = [];
    for (let i = 0; i < 8; i++) {
      const t = await ticket();
      later(10);
      codes.push((await submitScore(d, { ticket: t, initials: "MEA", floor: 3, time: 8 }, "same")).status);
    }
    expect(codes.slice(0, 6).every((c) => c === 200)).toBe(true);
    expect(codes.slice(6)).toEqual([429, 429]);
  });
});
