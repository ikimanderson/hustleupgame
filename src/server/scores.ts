import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Mode } from "@/game/config";
import {
  BOARD_SIZE, Boards, Entry, MODES, cleanInitials, decodeEntry, encodeEntry, isMode, plausible, rankScore,
} from "@/game/leaderboard";

// Server side of the top-ten boards. Route handlers in src/app/api/scores
// wrap these functions; tests call them directly with the memory store.

/** What the boards need from a database. Board members come back best first. */
export interface BoardStore {
  top(mode: Mode): Promise<string[]>;
  add(mode: Mode, score: number, member: string): Promise<{ rank: number | null; top: string[] }>;
  /** True the first time a run ticket is used, false after that. */
  claim(nonce: string): Promise<boolean>;
  /** Counts a submission for one sender within the last minute. */
  hit(key: string): Promise<number>;
}

const boardKey = (mode: Mode) => `hustle:board:${mode}`;

/** Upstash Redis over its REST API, one pipelined request per call. */
export class UpstashStore implements BoardStore {
  constructor(private url: string, private token: string) {}

  private async pipe(cmds: (string | number)[][]): Promise<unknown[]> {
    const res = await fetch(`${this.url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(cmds.map((c) => c.map(String))),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`board store ${res.status}`);
    const out = (await res.json()) as { result?: unknown; error?: string }[];
    const bad = out.find((o) => o.error);
    if (bad) throw new Error(`board store: ${bad.error}`);
    return out.map((o) => o.result);
  }

  async top(mode: Mode) {
    const [top] = await this.pipe([["ZREVRANGE", boardKey(mode), 0, BOARD_SIZE - 1]]);
    return (top as string[]) ?? [];
  }

  async add(mode: Mode, score: number, member: string) {
    const k = boardKey(mode);
    const [, , rank, top] = await this.pipe([
      ["ZADD", k, score, member],
      ["ZREMRANGEBYRANK", k, 0, -(BOARD_SIZE + 1)], // keep only the top ten
      ["ZREVRANK", k, member],
      ["ZREVRANGE", k, 0, BOARD_SIZE - 1],
    ]);
    return { rank: typeof rank === "number" ? rank : null, top: (top as string[]) ?? [] };
  }

  async claim(nonce: string) {
    const [ok] = await this.pipe([["SET", `hustle:used:${nonce}`, 1, "NX", "EX", 7 * 86400]]);
    return ok === "OK";
  }

  async hit(key: string) {
    const [n] = await this.pipe([["INCR", `hustle:rate:${key}`], ["EXPIRE", `hustle:rate:${key}`, 60]]);
    return Number(n);
  }
}

/** In-memory boards for the dev server and tests. Gone when the server restarts. */
export class MemoryStore implements BoardStore {
  private boards = new Map<Mode, { score: number; member: string }[]>();
  private used = new Set<string>();
  private rate = new Map<string, { n: number; until: number }>();

  private sorted(mode: Mode) {
    return [...(this.boards.get(mode) ?? [])].sort((a, b) => b.score - a.score || (a.member < b.member ? 1 : -1));
  }

  async top(mode: Mode) {
    return this.sorted(mode).map((e) => e.member);
  }

  async add(mode: Mode, score: number, member: string) {
    const kept = [...(this.boards.get(mode) ?? []), { score, member }];
    this.boards.set(mode, kept);
    const top = this.sorted(mode).slice(0, BOARD_SIZE);
    this.boards.set(mode, top);
    const i = top.findIndex((e) => e.member === member);
    return { rank: i < 0 ? null : i, top: top.map((e) => e.member) };
  }

  async claim(nonce: string) {
    if (this.used.has(nonce)) return false;
    this.used.add(nonce);
    return true;
  }

  async hit(key: string) {
    const now = Date.now();
    const r = this.rate.get(key);
    const next = r && r.until > now ? { n: r.n + 1, until: r.until } : { n: 1, until: now + 60_000 };
    this.rate.set(key, next);
    return next.n;
  }
}

// ---- Run tickets: signed when a climb starts, checked when its score comes in

const TICKET_LIFE = 6 * 3600 * 1000;
/** Allowance for the ticket request landing a little after the climb starts. */
const CLOCK_SLACK = 5;

const sign = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("base64url");

export function makeTicket(secret: string, mode: Mode, now: number, nonce = randomBytes(12).toString("base64url")) {
  const body = Buffer.from(JSON.stringify({ m: mode, s: now, n: nonce })).toString("base64url");
  return `${body}.${sign(secret, body)}`;
}

export function readTicket(secret: string, ticket: unknown, now: number): { mode: Mode; start: number; nonce: string } | null {
  if (typeof ticket !== "string" || ticket.length > 400) return null;
  const [body, mac] = ticket.split(".");
  if (!body || !mac) return null;
  const want = Buffer.from(sign(secret, body));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const d = JSON.parse(Buffer.from(body, "base64url").toString()) as { m: unknown; s: unknown; n: unknown };
    if (!isMode(d.m) || typeof d.s !== "number" || typeof d.n !== "string") return null;
    if (now - d.s > TICKET_LIFE || d.s > now + 1000) return null;
    return { mode: d.m, start: d.s, nonce: d.n };
  } catch {
    return null;
  }
}

// ---- What the routes do

export type Deps = { store: BoardStore; secret: string; now: () => number };
export type Reply = { status: number; body: Record<string, unknown> };

const entries = (members: string[]) => members.map(decodeEntry).filter((e): e is Entry => e !== null);

export async function getBoards(d: Deps): Promise<Reply> {
  const [full, quick] = await Promise.all(MODES.map((m) => d.store.top(m)));
  const boards: Boards = { full: entries(full), quick: entries(quick) };
  return { status: 200, body: { boards } };
}

export async function startRun(d: Deps, input: unknown): Promise<Reply> {
  const mode = (input as { mode?: unknown } | null)?.mode;
  if (!isMode(mode)) return { status: 400, body: { error: "bad-mode" } };
  const board = entries(await d.store.top(mode));
  return { status: 200, body: { ticket: makeTicket(d.secret, mode, d.now()), board } };
}

const MAX_PER_MINUTE = 6;

export async function submitScore(d: Deps, input: unknown, sender: string): Promise<Reply> {
  const b = (input ?? {}) as { ticket?: unknown; initials?: unknown; floor?: unknown; time?: unknown };
  const now = d.now();
  const t = readTicket(d.secret, b.ticket, now);
  if (!t) return { status: 400, body: { error: "bad-ticket" } };
  const initials = cleanInitials(b.initials);
  if (!initials) return { status: 400, body: { error: "bad-initials" } };
  const floor = Number(b.floor), time = Number(b.time);
  if (!plausible(t.mode, floor, time)) return { status: 400, body: { error: "implausible" } };
  // the run's clock can't have run longer than the time since its ticket was signed
  if (time > (now - t.start) / 1000 + CLOCK_SLACK) return { status: 400, body: { error: "implausible" } };
  const who = createHash("sha256").update(`${d.secret}:${sender}`).digest("base64url").slice(0, 16);
  if ((await d.store.hit(who)) > MAX_PER_MINUTE) return { status: 429, body: { error: "slow-down" } };
  if (!(await d.store.claim(t.nonce))) return { status: 409, body: { error: "used-ticket" } };
  const e: Entry = { initials, floor, time, date: new Date(now).toISOString().slice(0, 10), id: t.nonce.slice(0, 8) };
  const { rank, top } = await d.store.add(t.mode, rankScore(floor, time), encodeEntry(e));
  return { status: 200, body: { rank, id: e.id, board: entries(top) } };
}

// ---- Wiring for the deployed site

const g = globalThis as unknown as { __hustleBoards?: MemoryStore };

/**
 * Upstash settings come from the Vercel integration (either naming it uses).
 * The ticket key is LEADERBOARD_SECRET if set, otherwise derived from the
 * database token, which only the server knows. On the dev server with no
 * database, boards live in memory so the game can be tried locally.
 */
export function deps(): Deps | null {
  const env = process.env;
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  const now = () => Date.now();
  if (url && token) {
    const secret = env.LEADERBOARD_SECRET ?? createHash("sha256").update(`hustle-ticket:${token}`).digest("base64url");
    return { store: new UpstashStore(url, token), secret, now };
  }
  if (env.NODE_ENV !== "production") {
    g.__hustleBoards ??= new MemoryStore();
    return { store: g.__hustleBoards, secret: env.LEADERBOARD_SECRET ?? "dev-only-secret", now };
  }
  return null;
}
