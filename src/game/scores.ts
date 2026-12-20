import { Mode } from "./config";
import { Boards, Entry } from "./leaderboard";
import { SIM_VERSION } from "./replay";

// The game's side of the shared boards. Every call fails quietly (null) so
// the game plays the same when the boards are offline.

async function call<T>(path: string, body?: unknown): Promise<{ ok: boolean; data: T } | null> {
  try {
    const res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    return { ok: res.ok, data: (await res.json()) as T };
  } catch {
    return null;
  }
}

export async function fetchBoards(): Promise<Boards | null> {
  const r = await call<{ boards?: Boards }>("/api/scores");
  return r?.ok && r.data.boards ? r.data.boards : null;
}

/**
 * Asks for a signed ticket as a climb starts; also returns that climb's board.
 * { stale } means the server runs a newer version of the game than this page.
 */
export async function startClimb(
  mode: Mode,
): Promise<{ ticket: string; board: Entry[] } | { stale: true } | null> {
  const r = await call<{ ticket?: string; board?: Entry[]; error?: string }>("/api/scores/start", {
    mode,
    v: SIM_VERSION,
  });
  if (r?.data.error === "old-version") return { stale: true };
  return r?.ok && r.data.ticket && r.data.board ? { ticket: r.data.ticket, board: r.data.board } : null;
}

export type Submitted =
  | { ok: true; rank: number | null; id: string; board: Entry[] }
  | { ok: false; error: string };

/** Sends a run's initials and its recorded controls; the server replays them to place it. */
export async function submitScore(
  ticket: string,
  initials: string,
  floor: number,
  time: number,
  inputs: string,
): Promise<Submitted> {
  const r = await call<{ rank?: number | null; id?: string; board?: Entry[]; error?: string }>("/api/scores", {
    ticket, initials, floor, time, inputs, v: SIM_VERSION,
  });
  if (!r) return { ok: false, error: "offline" };
  if (!r.ok || !r.data.board || !r.data.id) return { ok: false, error: r.data.error ?? "offline" };
  return { ok: true, rank: r.data.rank ?? null, id: r.data.id, board: r.data.board };
}
