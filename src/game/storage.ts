import { Mode } from "./config";

// Personal bests live in this browser only. Every access is guarded so the
// game still runs when storage is blocked (private mode, sandboxed frames).

export type StoreLike = Pick<Storage, "getItem" | "setItem">;
export type Saved = {
  bestFull: number | null;
  bestQuick: number | null;
  highFloor: number;
  muted: boolean;
};

const KEY = "hustle-hancock:v1";
export const EMPTY: Saved = { bestFull: null, bestQuick: null, highFloor: 1, muted: false };

function defaultStore(): StoreLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

export function loadSaved(store: StoreLike | null = defaultStore()): Saved {
  if (!store) return { ...EMPTY };
  try {
    const raw = store.getItem(KEY);
    if (!raw) return { ...EMPTY };
    const d = JSON.parse(raw) as Record<string, unknown>;
    return {
      bestFull: num(d.bestFull),
      bestQuick: num(d.bestQuick),
      highFloor: num(d.highFloor) ?? 1,
      muted: d.muted === true,
    };
  } catch {
    return { ...EMPTY };
  }
}

export function saveSaved(data: Saved, store: StoreLike | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function bestFor(s: Saved, mode: Mode) {
  return mode === "full" ? s.bestFull : s.bestQuick;
}

/** Returns the updated record and whether this run set a new best time. */
export function recordFinish(s: Saved, mode: Mode, time: number): { saved: Saved; newBest: boolean } {
  const prev = bestFor(s, mode);
  const newBest = prev === null || time < prev;
  if (!newBest) return { saved: s, newBest };
  return {
    saved: mode === "full" ? { ...s, bestFull: time } : { ...s, bestQuick: time },
    newBest,
  };
}

export function recordFloor(s: Saved, floor: number): Saved {
  return floor > s.highFloor ? { ...s, highFloor: floor } : s;
}
