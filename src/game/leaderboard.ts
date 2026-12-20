import { Mode, goalFloor } from "./config";

// Rules for the shared top-ten boards, used by both the game and the server.
// A board ranks the highest floor first, then the fastest time, so anyone who
// reaches the top sits above everyone who didn't.

export const BOARD_SIZE = 10;
/**
 * No honest climb beats this pace. Walking the stairs takes about 2.4 s a
 * floor, and even a speed boost held the whole way only gets to about 2.0.
 */
export const MIN_SEC_PER_FLOOR = 1.6;
export const MAX_TIME = 9999.99;
export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const MODES: Mode[] = ["full", "quick"];

export type Entry = { initials: string; floor: number; time: number; date: string; id: string };
export type Boards = Record<Mode, Entry[]>;

// Three-letter words that shouldn't go up on a public board
const BLOCKED = new Set([
  "ASS", "AZZ", "CNT", "COC", "COK", "CUM", "CUN", "DCK", "DIC", "DIK", "DIX", "FAG", "FCK", "FKN",
  "FKU", "FUC", "FUK", "FUQ", "FXX", "HOE", "JAP", "JIZ", "KIK", "KKK", "KUM", "KYK", "NAZ", "NGA",
  "NGR", "NIG", "PNS", "PUS", "SEX", "SHT", "SLT", "SUK", "TIT", "TWT", "VAG", "WOP", "WTF", "XXX",
]);

export const isMode = (m: unknown): m is Mode => m === "full" || m === "quick";
export const isBlocked = (s: string) => BLOCKED.has(s);

/** Three capital letters that aren't on the blocked list, or null. */
export function cleanInitials(s: unknown): string | null {
  if (typeof s !== "string" || !/^[A-Z]{3}$/.test(s)) return null;
  return isBlocked(s) ? null : s;
}

/** One number that sorts runs: higher is better. More floors first, then less time. */
export function rankScore(floor: number, time: number) {
  const cs = Math.min(Math.round(MAX_TIME * 100), Math.max(0, Math.round(time * 100)));
  return floor * 1_000_000 + (999_999 - cs);
}

/** Could this run make the board as it stands? (The server has the final say.) */
export function qualifies(board: Entry[], floor: number, time: number) {
  if (floor < 2) return false;
  if (board.length < BOARD_SIZE) return true;
  const last = board[board.length - 1];
  return rankScore(floor, time) > rankScore(last.floor, last.time);
}

/** Is this a result an honest climb could produce? */
export function plausible(mode: Mode, floor: number, time: number) {
  return (
    Number.isInteger(floor) && floor >= 2 && floor <= goalFloor(mode) &&
    Number.isFinite(time) && time > 0 && time <= MAX_TIME &&
    time >= (floor - 1) * MIN_SEC_PER_FLOOR
  );
}

/** A board entry stored as one string: initials|floor|centiseconds|yyyy-mm-dd|id */
export function encodeEntry(e: Entry) {
  return [e.initials, e.floor, Math.round(e.time * 100), e.date, e.id].join("|");
}

export function decodeEntry(s: unknown): Entry | null {
  if (typeof s !== "string") return null;
  const [initials, floor, cs, date, id] = s.split("|");
  const f = Number(floor), t = Number(cs) / 100;
  if (!cleanInitials(initials) || !Number.isInteger(f) || !Number.isFinite(t) || !date || !id) return null;
  return { initials, floor: f, time: t, date, id };
}
