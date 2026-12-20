import { describe, expect, it } from "vitest";
import { formatMoney, formatTime, raised, timeBonus } from "./format";
import { EMPTY, StoreLike, loadSaved, recordFinish, recordFloor, saveSaved } from "./storage";

describe("format", () => {
  it("formats race times", () => {
    expect(formatTime(0)).toBe("0:00.0");
    expect(formatTime(252.37)).toBe("4:12.3");
    expect(formatTime(252.37, 2)).toBe("4:12.37");
    expect(formatTime(59.99, 2)).toBe("0:59.99");
    expect(formatTime(-3)).toBe("0:00.0");
  });

  it("formats dollars raised", () => {
    expect(formatMoney(0)).toBe("$0");
    expect(formatMoney(12500)).toBe("$12,500");
    expect(raised(4)).toBe(100);
  });

  it("gives a time bonus only under par", () => {
    expect(timeBonus("quick", 80)).toBe(200);
    expect(timeBonus("quick", 200)).toBe(0);
  });
});

function memoryStore(): StoreLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const throwing: StoreLike = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

describe("storage", () => {
  it("round-trips saved bests", () => {
    const store = memoryStore();
    const { saved } = recordFinish(EMPTY, "full", 300);
    expect(saveSaved({ ...saved, muted: true }, store)).toBe(true);
    expect(loadSaved(store)).toEqual({ bestFull: 300, bestQuick: null, highFloor: 1, muted: true });
  });

  it("falls back to defaults when storage throws or holds junk", () => {
    expect(loadSaved(throwing)).toEqual(EMPTY);
    expect(saveSaved(EMPTY, throwing)).toBe(false);
    const store = memoryStore();
    store.data.set("hustle-hancock:v1", "{not json");
    expect(loadSaved(store)).toEqual(EMPTY);
    expect(loadSaved(null)).toEqual(EMPTY);
  });

  it("only replaces a best time with a faster one", () => {
    const a = recordFinish(EMPTY, "quick", 90);
    expect(a.newBest).toBe(true);
    const b = recordFinish(a.saved, "quick", 95);
    expect(b.newBest).toBe(false);
    expect(b.saved.bestQuick).toBe(90);
    const c = recordFinish(b.saved, "quick", 80);
    expect(c.saved.bestQuick).toBe(80);
  });

  it("tracks the highest floor reached", () => {
    expect(recordFloor(EMPTY, 12).highFloor).toBe(12);
    expect(recordFloor({ ...EMPTY, highFloor: 40 }, 12).highFloor).toBe(40);
  });
});
