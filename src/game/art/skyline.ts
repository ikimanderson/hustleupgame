import { HUD_H, STRIP_X, VIEW_H, VIEW_W } from "../config";
import { makeRng } from "../rng";
import { BAYER4, mix } from "./palette";
import { makeCanvas } from "./sprites";

// Altitude-driven view out of the window strip, plus the title tower and the
// finish panorama. A February morning: low sun, snow on the roofs, the lake.

export const TOP_ALT = 93 * 96;
const EYE_Y = 100;

// k: how fast the layer sinks as you climb (nearer = faster). off: where its
// ground sits at street level, so the street starts low in the window.
type Layer = { canvas: HTMLCanvasElement; k: number; hmax: number; off: number };

const skyTop = (t: number) => mix("#7b86b8", "#2c62c8", t);
const skyLow = (t: number) => mix("#f6b59c", "#cfe7ff", Math.min(1, t * 1.2));

/** Posterised, Bayer-dithered vertical gradient: the 16-bit sky. */
export function ditherGradient(w: number, h: number, top: string, bottom: string, steps = 10) {
  const { c, ctx } = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const a = [parseInt(top.slice(1, 3), 16), parseInt(top.slice(3, 5), 16), parseInt(top.slice(5, 7), 16)];
  const b = [parseInt(bottom.slice(1, 3), 16), parseInt(bottom.slice(3, 5), 16), parseInt(bottom.slice(5, 7), 16)];
  for (let y = 0; y < h; y++) {
    const t = (y / Math.max(1, h - 1)) * steps;
    for (let x = 0; x < w; x++) {
      const th = BAYER4[(y & 3) * 4 + (x & 3)];
      const s = Math.min(steps, Math.floor(t) + (t - Math.floor(t) > th ? 1 : 0)) / steps;
      const i = (y * w + x) * 4;
      img.data[i] = a[0] + (b[0] - a[0]) * s;
      img.data[i + 1] = a[1] + (b[1] - a[1]) * s;
      img.data[i + 2] = a[2] + (b[2] - a[2]) * s;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

const gradCache = new Map<string, HTMLCanvasElement>();
function grad(w: number, h: number, top: string, bottom: string, steps: number) {
  const k = `${w}|${h}|${top}|${bottom}|${steps}`;
  let c = gradCache.get(k);
  if (!c) {
    c = ditherGradient(w, h, top, bottom, steps);
    gradCache.set(k, c);
  }
  return c;
}

function building(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, bottom: number, body: string, edge: string, win: string, lit: number, seed: number, snow = true) {
  ctx.fillStyle = body;
  ctx.fillRect(x, top, w, bottom - top);
  ctx.fillStyle = edge;
  ctx.fillRect(x, top, 1, bottom - top);
  if (snow) {
    ctx.fillStyle = "#eef4ff";
    ctx.fillRect(x, top, w, 1);
  }
  const r = makeRng(seed);
  for (let y = top + 3; y < bottom - 1; y += 3) {
    for (let xx = x + 2; xx < x + w - 1; xx += 2) {
      if (r.chance(0.55)) {
        ctx.fillStyle = r.chance(lit) ? "#ffd98a" : win;
        ctx.fillRect(xx, y, 1, 1);
      }
    }
  }
}

function makeLayer(seed: number, k: number, hmax: number, off: number, groundPad: number, opts: {
  minW: number; maxW: number; body: string[]; edge: string; win: string; lit: number; ground: string; street?: boolean; startX?: number;
}): Layer {
  const top = Math.ceil(hmax * k);
  const { c, ctx } = makeCanvas(80, top + groundPad);
  const r = makeRng(seed);
  let x = opts.startX ?? -4;
  while (x < 80) {
    const w = r.int(opts.minW, opts.maxW);
    const h = r.range(hmax * 0.25, hmax);
    const by = top - Math.round(h * k);
    building(ctx, x, by, w, top, r.pick(opts.body), opts.edge, opts.win, opts.lit, r.int(0, 9999));
    if (r.chance(0.3)) {
      // rooftop water tank / mechanical box
      ctx.fillStyle = opts.edge;
      ctx.fillRect(x + 2, by - 2, Math.min(4, w - 3), 2);
    }
    x += w + r.int(0, 2);
  }
  ctx.fillStyle = opts.ground;
  ctx.fillRect(0, top, 80, groundPad);
  if (opts.street) {
    // Michigan Ave at street level: snowbanks, road, lane marks, a few cars
    ctx.fillStyle = "#e9f0fb";
    ctx.fillRect(0, top, 80, 4);
    ctx.fillStyle = "#5a5f6b";
    ctx.fillRect(0, top + 4, 80, 14);
    ctx.fillStyle = "#f2d14b";
    for (let xx = 2; xx < 80; xx += 10) ctx.fillRect(xx, top + 11, 5, 1);
    for (const [cx, col] of [[8, "#d0393b"], [40, "#2f74d8"], [62, "#e8e8ee"]] as const) {
      ctx.fillStyle = col;
      ctx.fillRect(cx, top + 6, 12, 4);
      ctx.fillRect(cx + 3, top + 4, 6, 2);
      ctx.fillStyle = "#14121c";
      ctx.fillRect(cx + 1, top + 10, 3, 2);
      ctx.fillRect(cx + 8, top + 10, 3, 2);
    }
    ctx.fillStyle = "#dfe8f6";
    ctx.fillRect(0, top + 18, 80, groundPad - 18);
  }
  return { canvas: c, k, hmax, off };
}

let layers: { far: Layer; mid: Layer; near: Layer } | null = null;
let cloudSprite: HTMLCanvasElement | null = null;
let sunSprite: HTMLCanvasElement | null = null;
const skyCache = new Map<number, HTMLCanvasElement>();
let glass: HTMLCanvasElement | null = null;

function init() {
  if (layers) return layers;
  layers = {
    far: makeLayer(11, 0.006, 7000, 0, 80, {
      minW: 3, maxW: 7, body: ["#8e93b3", "#9da2c0", "#7f86a8"], edge: "#b9bdd6", win: "#7a80a2", lit: 0.15, ground: "#9aa0bd", startX: 30,
    }),
    mid: makeLayer(23, 0.016, 4800, 46, 140, {
      minW: 6, maxW: 13, body: ["#5f6684", "#6b6f8e", "#54607e", "#776f86"], edge: "#8b90ad", win: "#4b5170", lit: 0.25, ground: "#cfd9ea",
    }),
    near: makeLayer(37, 0.04, 2800, 84, 130, {
      minW: 12, maxW: 26, body: ["#4a4f66", "#5a4c52", "#3f4a5c", "#5d5a66"], edge: "#6d7390", win: "#33384c", lit: 0.35, ground: "#dfe8f6", street: true,
    }),
  };
  cloudSprite = (() => {
    const { c, ctx } = makeCanvas(34, 12);
    const puffs = [[8, 7, 6], [16, 5, 7], [25, 7, 6], [12, 9, 5], [21, 9, 5]];
    for (const [x, y, r] of puffs) {
      ctx.fillStyle = "#c9d6ea";
      ctx.beginPath();
      ctx.arc(x, y + 1, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const [x, y, r] of puffs) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x - 1, y - 1, r - 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // hard-edge the arcs so they read as pixel art
    const img = ctx.getImageData(0, 0, 34, 12);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] > 110 ? 255 : 0;
    ctx.putImageData(img, 0, 0);
    return c;
  })();
  sunSprite = (() => {
    const { c, ctx } = makeCanvas(24, 24);
    const rings: [number, string][] = [[11, "#ffe9b8"], [8, "#fff3c9"], [6, "#fffbe8"]];
    for (const [r, col] of rings) {
      ctx.fillStyle = col;
      for (let y = 0; y < 24; y++)
        for (let x = 0; x < 24; x++) if ((x - 11.5) ** 2 + (y - 11.5) ** 2 <= r * r) ctx.fillRect(x, y, 1, 1);
    }
    return c;
  })();
  return layers;
}

/** Draw a layer's buildings with their bases on groundY, leaving out the ground fill. */
function drawLayerTop(ctx: CanvasRenderingContext2D, lay: Layer, x: number, groundY: number) {
  const top = Math.ceil(lay.hmax * lay.k);
  ctx.drawImage(lay.canvas, 0, 0, 80, top, x, groundY - top, 80, top);
}

function skyFor(t: number, w: number, h: number) {
  const key = Math.round(t * 48) * 1000 + w;
  let c = skyCache.get(key);
  if (!c) {
    const tq = Math.round(t * 48) / 48;
    c = ditherGradient(w, h, skyTop(tq), skyLow(tq), 12);
    skyCache.set(key, c);
  }
  return c;
}

/** Window strip: the city at the climber's altitude. */
export function drawStrip(ctx: CanvasRenderingContext2D, camY: number, alt: number, clock: number) {
  const L = init();
  const x0 = STRIP_X;
  const t = Math.max(0, Math.min(1, alt / TOP_ALT));
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, HUD_H, VIEW_W - x0, VIEW_H - HUD_H);
  ctx.clip();

  ctx.drawImage(skyFor(t, 80, EYE_Y + 4), x0, 0);
  // sun low in the south-east
  ctx.drawImage(sunSprite!, x0 + 44, EYE_Y - 34 + Math.round(t * 4));

  // lake to the horizon
  const lakeY = EYE_Y + Math.round(alt * 0.0012);
  ctx.drawImage(grad(80, 8, "#9cc3e6", "#3f7fbf", 4), x0, lakeY);
  ctx.fillStyle = "#3f7fbf";
  ctx.fillRect(x0, lakeY + 8, 80, VIEW_H);
  ctx.fillStyle = "#cfe7ff";
  for (let i = 0; i < 7; i++) {
    const gx = x0 + ((i * 23 + Math.floor(clock * 3 + i)) % 80);
    const gy = lakeY + 3 + ((i * 11) % 40) + (i % 3);
    ctx.fillRect(gx, gy, 2 + (i % 2), 1);
  }

  for (const lay of [L.far, L.mid, L.near]) {
    const groundY = EYE_Y + lay.off + alt * lay.k;
    const y = Math.round(groundY - Math.ceil(lay.hmax * lay.k));
    if (y < VIEW_H) ctx.drawImage(lay.canvas, x0, y);
  }

  // low clouds you climb through near the top
  const cloudY = EYE_Y + (alt - 7300) * 0.05;
  for (let i = 0; i < 4; i++) {
    const cx = x0 - 30 + ((i * 41 + clock * (3 + i)) % 120);
    const cy = Math.round(cloudY + i * 14 - 20);
    if (cy > -20 && cy < VIEW_H) ctx.drawImage(cloudSprite!, Math.round(cx), cy);
  }

  // snow flurries near the ground
  if (alt < 3600) {
    ctx.fillStyle = "#ffffff";
    const n = Math.round(26 * (1 - alt / 3600));
    for (let i = 0; i < n; i++) {
      const sx = x0 + ((i * 37 + clock * (5 + (i % 4))) % 80);
      const sy = (i * 53 + clock * (18 + (i % 5) * 3)) % VIEW_H;
      ctx.fillRect(Math.floor(sx), Math.floor(sy), 1, 1);
    }
  }

  // building structure in front of the glass: floor slabs scroll 1:1 with the stairs
  for (let fy = Math.floor(camY / 96) * 96; fy < camY + VIEW_H + 96; fy += 96) {
    const sy = Math.round(fy - camY + 4);
    ctx.fillStyle = "#1c1e26";
    ctx.fillRect(x0, sy, 80, 9);
    ctx.fillStyle = "#3a3e4c";
    ctx.fillRect(x0, sy, 80, 1);
  }
  // the tower's X-brace sliding past the window
  const P = 18 * 96;
  for (let y = HUD_H; y < VIEW_H; y++) {
    const wy = camY + y;
    const ph = ((((-wy) % P) + P) % P) / P;
    for (const bx of [x0 - 30 + ph * 140, x0 + 110 - ph * 140]) {
      ctx.fillStyle = "#16171d";
      ctx.fillRect(Math.round(bx), y, 9, 1);
      ctx.fillStyle = "#33374a";
      ctx.fillRect(Math.round(bx), y, 1, 1);
    }
  }
  if (!glass) {
    const g = makeCanvas(80, VIEW_H);
    g.ctx.fillStyle = "rgba(255,255,255,0.10)";
    for (const [sx, w] of [[6, 3], [12, 1], [48, 2], [53, 1]]) {
      for (let y = 0; y < VIEW_H; y++) g.ctx.fillRect(sx + Math.floor((VIEW_H - y) * 0.35) % 80, y, w, 1);
    }
    g.ctx.fillStyle = "#23252e";
    g.ctx.fillRect(38, 0, 3, VIEW_H);
    g.ctx.fillStyle = "#3d4150";
    g.ctx.fillRect(38, 0, 1, VIEW_H);
    glass = g.c;
  }
  ctx.drawImage(glass, x0, 0);
  ctx.restore();
}

// ---- Title scene: the tapered black tower at dawn
function tower(ctx: CanvasRenderingContext2D, cx: number, base: number, topY: number, wBase: number, wTop: number, clock: number) {
  const H = base - topY;
  const r = makeRng(5);
  for (let y = topY; y < base; y++) {
    const t = (y - topY) / H;
    const w = Math.round(wTop + (wBase - wTop) * t);
    const x = Math.round(cx - w / 2);
    ctx.fillStyle = "#17181e";
    ctx.fillRect(x, y, w, 1);
    ctx.fillStyle = "#2a2c36";
    ctx.fillRect(x, y, 2, 1); // lit west edge
    ctx.fillStyle = "#0d0d12";
    ctx.fillRect(x + w - 2, y, 2, 1);
    // windows: faint grid, some lit (residences wake up)
    if ((y - topY) % 3 === 1) {
      for (let xx = x + 3; xx < x + w - 3; xx += 2) {
        ctx.fillStyle = r.chance(0.08) ? "#ffd98a" : "#232a3a";
        ctx.fillRect(xx, y, 1, 1);
      }
    }
  }
  // X-bracing: stacked X's across the face
  const bays = 5;
  const bayH = H / bays;
  ctx.fillStyle = "#4a4f62";
  for (let b = 0; b < bays; b++) {
    const y0 = topY + b * bayH;
    for (let y = Math.round(y0); y < Math.round(y0 + bayH); y++) {
      const t = (y - topY) / H;
      const w = wTop + (wBase - wTop) * t;
      const x = cx - w / 2;
      const f = (y - y0) / bayH;
      ctx.fillRect(Math.round(x + 1 + f * (w - 3)), y, 2, 1);
      ctx.fillRect(Math.round(x + w - 3 - f * (w - 3)), y, 2, 1);
    }
    const t = (y0 - topY) / H;
    const w = wTop + (wBase - wTop) * t;
    ctx.fillRect(Math.round(cx - w / 2), Math.round(y0), Math.round(w), 1);
  }
  // roof and twin antennas with blinking beacons
  ctx.fillStyle = "#0d0d12";
  ctx.fillRect(Math.round(cx - wTop / 2) + 1, topY - 3, wTop - 2, 3);
  ctx.fillStyle = "#d9dde6";
  const ax = [Math.round(cx - wTop / 2) + 6, Math.round(cx + wTop / 2) - 7];
  ctx.fillRect(ax[0], topY - 34, 1, 31);
  ctx.fillRect(ax[1], topY - 30, 1, 27);
  ctx.fillStyle = "#9aa0ad";
  ctx.fillRect(ax[0] + 1, topY - 34, 1, 31);
  ctx.fillRect(ax[1] + 1, topY - 30, 1, 27);
  if (Math.floor(clock * 1.5) % 2 === 0) {
    ctx.fillStyle = "#ff3b3b";
    ctx.fillRect(ax[0], topY - 36, 2, 2);
    ctx.fillRect(ax[1], topY - 32, 2, 2);
  }
  // observation deck glow near the top
  const dw = wTop + (wBase - wTop) * 0.04;
  ctx.fillStyle = "#ffc86b";
  ctx.fillRect(Math.round(cx - dw / 2) + 3, topY + 6, Math.round(dw) - 6, 1);
}

export function drawTitleScene(ctx: CanvasRenderingContext2D, clock: number) {
  const L = init();
  ctx.drawImage(skyFor(0.12, VIEW_W, 160), 0, 0);
  ctx.drawImage(sunSprite!, 120, 112);
  // lake on the east, horizon low
  ctx.drawImage(grad(VIEW_W, 10, "#9cc3e6", "#3f7fbf", 4), 0, 132);
  ctx.fillStyle = "#3f7fbf";
  ctx.fillRect(0, 142, VIEW_W, 82);
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = "#cfe7ff";
    ctx.fillRect((i * 29 + Math.floor(clock * 4)) % VIEW_W, 138 + ((i * 7) % 20), 3, 1);
  }
  // city behind and around the tower (buildings only, no ground, so the lake stays open)
  for (const x of [112, 192]) drawLayerTop(ctx, L.far, x, 140);
  for (const x of [104, 184]) drawLayerTop(ctx, L.mid, x, 172);
  tower(ctx, 176, 200, 56, 52, 32, clock); // left of centre: the portrait stands in front on the right
  for (const x of [92, 224]) drawLayerTop(ctx, L.near, x, 199);
  // snowy foreground street
  ctx.fillStyle = "#e9f0fb";
  ctx.fillRect(0, 198, VIEW_W, 26);
  ctx.fillStyle = "#5a5f6b";
  ctx.fillRect(0, 204, VIEW_W, 12);
  ctx.fillStyle = "#f2d14b";
  for (let x = 0; x < VIEW_W; x += 12) ctx.fillRect(x, 210, 6, 1); // centre line stays still
  ctx.fillStyle = "#dfe8f6";
  ctx.fillRect(0, 216, VIEW_W, 8);
  // street lamps
  for (const lx of [20, 92, 164, 236]) {
    ctx.fillStyle = "#2a2c36";
    ctx.fillRect(lx, 182, 1, 18);
    ctx.fillRect(lx - 2, 182, 5, 1);
    ctx.fillStyle = "#ffe08a";
    ctx.fillRect(lx - 2, 183, 2, 1);
    ctx.fillRect(lx + 2, 183, 1, 1);
  }
  // falling snow
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < 40; i++) {
    const sx = (i * 61 + clock * (6 + (i % 5))) % VIEW_W;
    const sy = (i * 37 + clock * (14 + (i % 4) * 4)) % VIEW_H;
    ctx.fillRect(Math.floor(sx), Math.floor(sy), 1, 1);
  }
}

/** Finish: the view from the top, city laid out far below. */
export function drawPanorama(ctx: CanvasRenderingContext2D, clock: number) {
  const L = init();
  ctx.drawImage(skyFor(1, VIEW_W, 120), 0, 0);
  ctx.drawImage(sunSprite!, 36, 40);
  ctx.drawImage(grad(VIEW_W, 10, "#a8d0f0", "#3f7fbf", 4), 0, 112);
  ctx.fillStyle = "#3f7fbf";
  ctx.fillRect(0, 122, VIEW_W, 102);
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = "#d9efff";
    ctx.fillRect((i * 31 + Math.floor(clock * 3)) % VIEW_W, 116 + ((i * 9) % 30), 2, 1);
  }
  for (const x of [98, 150, 202]) drawLayerTop(ctx, L.far, x, 118);
  for (const x of [120, 200]) drawLayerTop(ctx, L.mid, x, 150);
  ctx.fillStyle = "#8f9bb8";
  ctx.fillRect(98, 150, VIEW_W, 46);
  for (let i = 0; i < 3; i++) {
    const cx = ((i * 97 + clock * 4) % 300) - 40;
    ctx.drawImage(cloudSprite!, Math.round(cx), 60 + i * 18);
  }
  // window frame of the deck
  ctx.fillStyle = "#1c1e26";
  ctx.fillRect(0, 0, VIEW_W, 14);
  ctx.fillRect(0, 196, VIEW_W, 28);
  for (const mx of [0, 84, 170, 252]) ctx.fillRect(mx, 0, 4, VIEW_H);
  ctx.fillStyle = "#3a3e4c";
  ctx.fillRect(0, 196, VIEW_W, 1);
}
