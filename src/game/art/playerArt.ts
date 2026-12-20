import { getImageProps } from "next/image";
import type { StaticImageData } from "next/image";
import jumpsSheet from "@/assets/player-jumps.webp";
import reactSheet from "@/assets/player-react.webp";
import runSheet from "@/assets/player-run.webp";
import { C } from "./palette";
import { makeCanvas, outline } from "./sprites";

// The player is Megan's own artwork: three sheets, each a 3 x 2 grid with one
// pose per cell. On load each pose is cropped, scaled down to the game's
// character size with one shared scale, given the same dark outline as the
// other sprites, and anchored so the feet (or hips, in the air) line up.

export type PlayerFrame = { c: HTMLCanvasElement; ax: number; ay: number };
type SheetKey = "react" | "run" | "jumps";
// feet: lowest point on the ground (lifted a few px for a hop).
// hips: hips held at standing height, for poses in the air.
type Anchor = "feet" | "hips";

/** How tall the standing pose is in game pixels (the drawn NPCs are about 26). */
const STAND_H = 28;
/** The standing pose that sets the scale; the other sheets are matched to it. */
const REF: [SheetKey, number] = ["react", 0];
export const RUN_FRAMES = 6;

// game pose -> [sheet, cell (row-major), how it sits on the ground, lift in px]
const MAP: Record<string, [SheetKey, number, Anchor, number?]> = {
  idle: ["react", 0, "feet"],
  // a 6-frame run cycle with alternating legs, in order
  run0: ["run", 0, "feet"],
  run1: ["run", 1, "feet"],
  run2: ["run", 2, "feet"],
  run3: ["run", 3, "feet"],
  run4: ["run", 4, "feet"],
  run5: ["run", 5, "feet"],
  jump: ["jumps", 2, "hips"], // tuck
  fall: ["jumps", 4, "hips"], // legs reaching for the landing
  hurt: ["react", 1, "feet"], // bumped back, wincing
  slip: ["react", 2, "feet"], // feet skidding out, arms flung wide
  tapped: ["react", 3, "feet"], // hands on knees
  cheer0: ["react", 4, "feet"], // fists up
  cheer1: ["react", 5, "feet", 5], // victory hop
};

type Cell = { x0: number; y0: number; x1: number; y1: number; torsoX: number; hipY: number; shirt: number };

const SHEETS: Record<SheetKey, StaticImageData> = { react: reactSheet, run: runSheet, jumps: jumpsSheet };

/** A resized copy from the image optimiser (about 830 px wide) instead of the full sheet. */
function sheetUrl(img: StaticImageData) {
  const { props } = getImageProps({ src: img, alt: "", width: 768, height: 512, quality: 75 });
  const first = props.srcSet?.split(",")[0]?.trim().split(" ")[0];
  return first || props.src;
}

async function loadSheet(key: SheetKey) {
  const img = new Image();
  img.src = sheetUrl(SHEETS[key]);
  await img.decode();
  const { c, ctx } = makeCanvas(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, 0, 0);
  return { canvas: c, data: ctx.getImageData(0, 0, c.width, c.height) };
}

const pct = (arr: number[], p: number) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];
};

/** Bounding box, torso centre and hip line of the pose in one grid cell. */
function measureCell(d: ImageData, col: number, row: number): Cell {
  const cw = d.width / 3, ch = d.height / 2;
  const cx0 = Math.round(col * cw), cy0 = Math.round(row * ch);
  const cx1 = Math.round((col + 1) * cw), cy1 = Math.round((row + 1) * ch);
  const colCount = new Array(cx1 - cx0).fill(0);
  const rowCount = new Array(cy1 - cy0).fill(0);
  const solid = (x: number, y: number) => d.data[(y * d.width + x) * 4 + 3] > 140;
  for (let y = cy0; y < cy1; y++)
    for (let x = cx0; x < cx1; x++)
      if (solid(x, y)) {
        colCount[x - cx0]++;
        rowCount[y - cy0]++;
      }
  // ignore stray specks: a real edge has a few pixels in it
  const first = (a: number[]) => a.findIndex((n) => n >= 3);
  const last = (a: number[]) => a.length - 1 - [...a].reverse().findIndex((n) => n >= 3);
  const x0 = cx0 + first(colCount), x1 = cx0 + last(colCount) + 1;
  const y0 = cy0 + first(rowCount), y1 = cy0 + last(rowCount) + 1;
  // the purple tee: saturated violet in the upper part of the figure (the shoes are purple too, lower down)
  const xs: number[] = [], ys: number[] = [];
  const yMax = y0 + (y1 - y0) * 0.62;
  for (let y = y0; y < yMax; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * d.width + x) * 4;
      const r = d.data[i], g = d.data[i + 1], b = d.data[i + 2];
      if (d.data[i + 3] > 200 && b > 120 && g < 90 && b > r * 1.12 && b - g > 80) {
        xs.push(x);
        ys.push(y);
      }
    }
  return { x0, y0, x1, y1, torsoX: pct(xs, 0.5), hipY: pct(ys, 0.93), shirt: xs.length };
}

/** Shrink a crop smoothly (halving first keeps detail), then make the edges hard. */
function shrink(src: HTMLCanvasElement, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number) {
  let cur = makeCanvas(sw, sh);
  cur.ctx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  let w = sw, h = sh;
  while (w / 2 > dw * 1.5) {
    w = Math.round(w / 2);
    h = Math.round(h / 2);
    const next = makeCanvas(w, h);
    next.ctx.imageSmoothingEnabled = true;
    next.ctx.imageSmoothingQuality = "high";
    next.ctx.drawImage(cur.c, 0, 0, w, h);
    cur = next;
  }
  const out = makeCanvas(dw + 2, dh + 2); // 1px border for the outline
  out.ctx.imageSmoothingEnabled = true;
  out.ctx.imageSmoothingQuality = "high";
  out.ctx.drawImage(cur.c, 1, 1, dw, dh);
  const img = out.ctx.getImageData(0, 0, dw + 2, dh + 2);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] >= 110 ? 255 : 0;
  out.ctx.putImageData(img, 0, 0);
  outline(out.c, C.outline);
  return out.c;
}

function flipped(f: PlayerFrame): PlayerFrame {
  const { c, ctx } = makeCanvas(f.c.width, f.c.height);
  ctx.translate(f.c.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(f.c, 0, 0);
  return { c, ax: f.c.width - f.ax, ay: f.ay };
}

let frames: Record<string, [PlayerFrame, PlayerFrame]> | null = null;
let loading: Promise<void> | null = null;

/** Start loading the player art (safe to call more than once). Until it is ready the drawn doll stands in. */
export function loadPlayerArt() {
  if (typeof window === "undefined") return Promise.resolve();
  loading ??= (async () => {
    const keys = Object.keys(SHEETS) as SheetKey[];
    const loaded = await Promise.all(keys.map(loadSheet));
    const sheets = Object.fromEntries(keys.map((k, i) => [k, loaded[i]])) as Record<SheetKey, (typeof loaded)[number]>;
    const cells = Object.fromEntries(
      keys.map((k) => [k, Array.from({ length: 6 }, (_, i) => measureCell(sheets[k].data, i % 3, Math.floor(i / 3)))]),
    ) as Record<SheetKey, Cell[]>;

    // one scale for everything: the standing pose sets it, and the other sheets
    // are matched to it by the size of the tee (each sheet draws her a little differently)
    const stand = cells[REF[0]][REF[1]];
    const sRef = STAND_H / (stand.y1 - stand.y0);
    const median = (k: SheetKey) => pct(cells[k].map((c) => c.shirt), 0.5);
    const scale = Object.fromEntries(
      keys.map((k) => [k, k === REF[0] ? sRef : sRef * Math.sqrt(median(REF[0]) / median(k))]),
    ) as Record<SheetKey, number>;
    const legStand = (stand.y1 - stand.hipY) * sRef;

    const out: Record<string, [PlayerFrame, PlayerFrame]> = {};
    for (const [pose, [k, idx, anchor, lift = 0]] of Object.entries(MAP)) {
      const cell = cells[k][idx];
      const s = scale[k];
      const sw = cell.x1 - cell.x0, sh = cell.y1 - cell.y0;
      const dw = Math.max(1, Math.round(sw * s)), dh = Math.max(1, Math.round(sh * s));
      const c = shrink(sheets[k].canvas, cell.x0, cell.y0, sw, sh, dw, dh);
      const ax = Math.round((cell.torsoX - cell.x0) * s) + 1;
      const hip = (cell.hipY - cell.y0) * s + 1;
      const ay = Math.round(anchor === "feet" ? dh + 1 + lift : hip + legStand);
      const f = { c, ax, ay };
      out[pose] = [f, flipped(f)];
    }
    frames = out;
    // dev only: lets the browser console inspect the frames
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __playerArt: { frames: out, cells, scale } });
  })().catch(() => {
    loading = null; // keep the doll; a later call can retry
  });
  return loading;
}

/** The frame for a game pose (facing left when flip), or null while the art is loading. */
export function playerFrame(pose: string, flip: boolean): PlayerFrame | null {
  const f = frames?.[pose] ?? frames?.idle;
  return f ? f[flip ? 1 : 0] : null;
}
