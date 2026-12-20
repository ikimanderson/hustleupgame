import { C } from "./palette";
import { makeCanvas } from "./sprites";

// Pre-rendered concrete flights, landings and block walls for the stairwell.

export const FLIGHT_CANVAS_H = 84;
export const FLIGHT_BASE = 66; // canvas y of the walking line at the low end
const SLOPE = 0.6;

type Pal = { conc: readonly string[]; rail: readonly string[] };

function flight(p: Pal) {
  const { c, ctx } = makeCanvas(80, FLIGHT_CANVAS_H);
  const T = (i: number) => Math.round(FLIGHT_BASE - 2.4 - 4.8 * i);
  for (let x = 0; x < 80; x++) {
    const i = Math.floor(x / 8);
    const t = T(i);
    const u = Math.round(FLIGHT_BASE + 9 - SLOPE * x);
    ctx.fillStyle = p.conc[2];
    ctx.fillRect(x, t, 1, u - t);
    ctx.fillStyle = p.conc[0];
    ctx.fillRect(x, t, 1, 1);
    ctx.fillStyle = p.conc[1];
    ctx.fillRect(x, t + 1, 1, 1);
    if (x % 8 === 0 && i > 0) {
      ctx.fillStyle = p.conc[1];
      ctx.fillRect(x, t, 1, T(i - 1) - t + 1);
      ctx.fillStyle = p.rail[0];
      ctx.fillRect(x, t, 2, 1); // yellow safety nosing
    }
    // a little texture in the concrete
    if ((x * 7) % 5 === 0) {
      ctx.fillStyle = p.conc[3];
      ctx.fillRect(x, t + 3 + (x % 3), 1, 1);
    }
    ctx.fillStyle = p.conc[3];
    ctx.fillRect(x, u - 2, 1, 2);
    ctx.fillStyle = p.conc[4];
    ctx.fillRect(x, u, 1, 1);
    ctx.fillStyle = "rgba(10,8,20,0.16)";
    ctx.fillRect(x, u + 1, 1, 5);
  }
  // handrail
  for (let x = 0; x < 80; x++) {
    const y = Math.round(FLIGHT_BASE - 16 - SLOPE * x);
    ctx.fillStyle = p.rail[0];
    ctx.fillRect(x, y, 1, 1);
    ctx.fillStyle = p.rail[1];
    ctx.fillRect(x, y + 1, 1, 1);
    if (x % 16 === 4) {
      ctx.fillStyle = p.rail[2];
      ctx.fillRect(x, y + 2, 1, T(Math.floor(x / 8)) - y - 2);
    }
  }
  return c;
}

function mirror(src: HTMLCanvasElement) {
  const { c, ctx } = makeCanvas(src.width, src.height);
  ctx.translate(src.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(src, 0, 0);
  return c;
}

function slab(w: number, p: Pal) {
  const { c, ctx } = makeCanvas(w, 14);
  const rows = [p.conc[0], p.conc[1], p.conc[2], p.conc[2], p.conc[2], p.conc[2], p.conc[2], p.conc[3], p.conc[4]];
  rows.forEach((col, y) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, y, w, 1);
  });
  ctx.fillStyle = "rgba(10,8,20,0.16)";
  ctx.fillRect(0, rows.length, w, 5);
  for (let x = 2; x < w; x += 5) {
    ctx.fillStyle = p.conc[3];
    ctx.fillRect(x, 3 + (x % 3), 1, 1);
  }
  return c;
}

function wallTile(z: (typeof C.walls)[number]) {
  const { c, ctx } = makeCanvas(32, 16);
  ctx.fillStyle = z.base;
  ctx.fillRect(0, 0, 32, 16);
  for (const [row, offs] of [[0, [0, 16]], [8, [8, 24]]] as const) {
    ctx.fillStyle = z.hi;
    ctx.fillRect(0, row, 32, 1);
    ctx.fillStyle = z.shade;
    ctx.fillRect(0, row + 6, 32, 1);
    ctx.fillStyle = z.mortar;
    ctx.fillRect(0, row + 7, 32, 1);
    for (const o of offs) {
      ctx.fillStyle = z.mortar;
      ctx.fillRect((o + 15) % 32, row, 1, 7);
      ctx.fillStyle = z.hi;
      ctx.fillRect(o % 32, row, 1, 6);
    }
  }
  // speckle
  ctx.fillStyle = z.shade;
  for (const [x, y] of [[4, 3], [21, 2], [12, 11], [28, 12], [9, 5], [25, 9]]) ctx.fillRect(x, y, 1, 1);
  return c;
}

let art: {
  flightA: HTMLCanvasElement;
  flightB: HTMLCanvasElement;
  landing: HTMLCanvasElement;
  walls: HTMLCanvasElement[];
  glow: HTMLCanvasElement;
} | null = null;

export function stairArt() {
  if (art) return art;
  const back = { conc: C.concBack, rail: ["#c9a845", "#a8862a", "#6e5510"] };
  const glow = (() => {
    const { c, ctx } = makeCanvas(72, 56);
    const steps = [[30, 0.05], [22, 0.06], [14, 0.07]] as const;
    for (const [r, a] of steps) {
      ctx.fillStyle = `rgba(255,236,190,${a})`;
      for (let y = 0; y < 56; y++)
        for (let x = 0; x < 72; x++) if (((x - 36) / 1.2) ** 2 + (y - 8) ** 2 <= r * r) ctx.fillRect(x, y, 1, 1);
    }
    return c;
  })();
  art = {
    flightA: flight({ conc: C.conc, rail: C.rail }),
    flightB: mirror(flight(back)),
    landing: slab(40, { conc: C.conc, rail: C.rail }),
    walls: C.walls.map(wallTile),
    glow,
  };
  return art;
}

const px = (ctx: CanvasRenderingContext2D, x: number, y: number, col: string, w = 1, h = 1) => {
  ctx.fillStyle = col;
  ctx.fillRect(x, y, w, h);
};

/** Steel stairwell door on a floor landing. y is the landing surface on screen. */
export function drawDoor(ctx: CanvasRenderingContext2D, x: number, y: number, state: "closed" | "warn" | "open" | "exit", t: number) {
  const top = y - 30;
  const shake = state === "warn" ? (Math.floor(t * 30) % 2 ? 1 : 0) : 0;
  if (state === "open") {
    // hinged on the right, swung out toward you: a foreshortened panel beside a lit doorway
    for (let i = 0; i <= 22; i++) {
      const h0 = 30 + Math.round(i * 0.25);
      const col = i < 2 ? C.door[0] : i > 19 ? C.door[3] : i % 7 === 0 ? C.door[2] : C.door[1];
      px(ctx, x + 22 + i, y - h0, col, 1, h0 + 1);
    }
    px(ctx, x + 22, y - 31, C.outline, 23, 1);
    px(ctx, x + 32, y - 18, C.door[3], 8, 2);
    return;
  }
  px(ctx, x - 1, top - 1, C.door[3], 24, 31);
  if (state === "exit") {
    px(ctx, x, top, C.hall, 22, 30);
    px(ctx, x + 2, top + 4, "#ffd27a", 18, 26);
    px(ctx, x + 6, top + 10, "#fff6d8", 10, 20);
    return;
  }
  px(ctx, x + shake, top, C.door[1], 22, 30);
  px(ctx, x + shake, top, C.door[0], 1, 30);
  px(ctx, x + 21 + shake, top, C.door[2], 1, 30);
  px(ctx, x + 14 + shake, top + 4, state === "warn" ? C.hall : C.doorGlass, 4, 8);
  px(ctx, x + 14 + shake, top + 4, C.white, 1, 3);
  px(ctx, x + 3 + shake, top + 15, C.door[3], 16, 2);
  px(ctx, x + 3 + shake, top + 15, C.door[0], 16, 1);
}

/** Folding aid table with paper cups. */
export function drawTable(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, cups: number) {
  px(ctx, x, y - 10, "#e9eef6", w, 2);
  px(ctx, x, y - 8, "#9aa3b2", w, 1);
  px(ctx, x + 1, y - 8, "#5d6676", 1, 8);
  px(ctx, x + w - 2, y - 8, "#5d6676", 1, 8);
  px(ctx, x + 1, y - 7, "#2f74d8", w - 2, 3); // table skirt
  for (let i = 0; i < cups; i++) {
    const cx = x + 2 + i * 4;
    px(ctx, cx, y - 14, C.outline, 3, 4);
    px(ctx, cx, y - 14, C.cup[0], 2, 3);
    px(ctx, cx, y - 14, C.water[1], 2, 1);
  }
}

export function drawBunting(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  const cols = ["#ff3b5c", "#ffd23f", "#2ee6c9", "#5aa0ff", "#ff8a63"];
  for (let i = 0; i < w; i++) px(ctx, x + i, y + Math.round(Math.sin((i / w) * Math.PI) * 4), "#3d4650");
  for (let k = 0; k < w / 6; k++) {
    const fx = x + 1 + k * 6;
    const fy = y + 1 + Math.round(Math.sin(((fx - x) / w) * Math.PI) * 4);
    ctx.fillStyle = cols[k % cols.length];
    ctx.fillRect(fx, fy, 5, 1);
    ctx.fillRect(fx + 1, fy + 1, 3, 1);
    ctx.fillRect(fx + 2, fy + 2, 1, 1);
  }
}

/** Water cooler jug for the mid-landing stations. */
export function drawJug(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y - 9, C.outline, 7, 9);
  px(ctx, x + 1, y - 8, C.water[2], 5, 7);
  px(ctx, x + 1, y - 8, C.water[1], 1, 7);
  px(ctx, x + 2, y - 11, C.outline, 3, 2);
  px(ctx, x + 3, y - 3, C.white, 1, 1);
}
