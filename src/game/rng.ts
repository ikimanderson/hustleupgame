// Seeded PRNG (mulberry32) so the course is identical every run.
export type Rng = {
  next: () => number; // [0, 1)
  range: (a: number, b: number) => number; // [a, b)
  int: (a: number, b: number) => number; // [a, b] inclusive
  chance: (p: number) => boolean;
  pick: <T>(arr: readonly T[]) => T;
};

export function makeRng(seed: number): Rng {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (a, b) => a + Math.floor((b - a + 1) * next()),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
  };
}
