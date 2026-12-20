import { C } from "./palette";

// People are drawn as posed pixel "dolls" (head, torso, limbs as 2px strokes)
// into small canvases, then get a 1px dark outline. Frames are cached.

export const FRAME_W = 24;
export const FRAME_H = 30;
export const ANCHOR_X = 12; // feet centre
export const ANCHOR_Y = 28; // first row below the shoes

type Pt = [number, number];
type Limb = { a: Pt; b: Pt }; // elbow/knee, hand/foot relative to shoulder/hip
type PoseDef = {
  bob: number;
  lean: number;
  legs: [Limb, Limb]; // back, front
  arms: [Limb, Limb];
  eyes?: "open" | "shut" | "x";
  mouth?: boolean;
  headDrop?: number;
};

const L = (a: Pt, b: Pt): Limb => ({ a, b });
const STAND: [Limb, Limb] = [L([-1, 5], [-1, 9]), L([1, 5], [1, 9])];
const HANG: [Limb, Limb] = [L([-1, 3], [-1, 6]), L([1, 3], [1, 6])];

export const POSES: Record<string, PoseDef> = {
  idle0: { bob: 0, lean: 0, legs: STAND, arms: HANG },
  idle1: { bob: 1, lean: 0, legs: [L([-1, 4], [-1, 8]), L([1, 4], [1, 8])], arms: [L([-1, 3], [-2, 5]), L([1, 3], [2, 5])] },
  run0: { bob: 0, lean: 1, legs: [L([-2, 4], [-4, 8]), L([3, 3], [3, 8])], arms: [L([2, 3], [4, 2]), L([-2, 3], [-3, 5])] },
  run1: { bob: -1, lean: 1, legs: [L([0, 5], [-1, 10]), L([2, 2], [1, 6])], arms: [L([0, 3], [1, 5]), L([0, 3], [1, 5])] },
  run2: { bob: 0, lean: 1, legs: [L([3, 3], [3, 8]), L([-2, 4], [-4, 8])], arms: [L([-2, 3], [-3, 5]), L([2, 3], [4, 2])] },
  run3: { bob: -1, lean: 1, legs: [L([2, 2], [1, 6]), L([0, 5], [-1, 10])], arms: [L([0, 3], [1, 5]), L([0, 3], [1, 5])] },
  jump: { bob: -1, lean: 0, legs: [L([-1, 4], [-3, 8]), L([3, 2], [2, 6])], arms: [L([1, -2], [2, -5]), L([2, -1], [4, -4])], mouth: true },
  fall: { bob: 0, lean: 0, legs: [L([-2, 5], [-3, 9]), L([2, 4], [3, 8])], arms: [L([-2, 0], [-4, -2]), L([2, 0], [4, -2])] },
  hurt: { bob: 0, lean: -1, legs: [L([-2, 5], [-3, 9]), L([2, 5], [3, 9])], arms: [L([-2, -2], [-3, -5]), L([2, -2], [3, -5])], eyes: "x", mouth: true },
  slip: { bob: 0, lean: -1, legs: [L([-2, 5], [-2, 9]), L([3, 2], [6, 3])], arms: [L([-3, 0], [-5, -2]), L([3, -1], [5, -3])], eyes: "shut", mouth: true },
  cheer0: { bob: -1, lean: 0, legs: [L([-1, 5], [-1, 10]), L([1, 5], [1, 10])], arms: [L([-1, -3], [-2, -7]), L([1, -3], [2, -7])], eyes: "shut", mouth: true },
  cheer1: { bob: -2, lean: 0, legs: [L([-1, 5], [-2, 11]), L([1, 5], [2, 11])], arms: [L([-2, -3], [-4, -6]), L([2, -3], [4, -6])], eyes: "shut", mouth: true },
  sit: { bob: 5, lean: 1, legs: [L([3, -1], [4, 4]), L([4, 0], [5, 4])], arms: [L([2, 3], [4, 4]), L([2, 3], [5, 4])], eyes: "shut", headDrop: 1 },
  five: { bob: 0, lean: 0, legs: STAND, arms: [L([-1, 3], [-1, 6]), L([1, -4], [2, -8])], mouth: true },
  wave: { bob: 0, lean: 0, legs: STAND, arms: [L([-1, 3], [-1, 6]), L([2, -3], [4, -7])], mouth: true },
};

export type Look = {
  kind: "runner" | "fire" | "vest";
  skin: readonly string[];
  hair: string;
  long: boolean;
  shirt: readonly string[];
  shorts: readonly string[];
  shoe: readonly string[];
  band?: string; // headband (and the front shoe's stripe)
  bib?: boolean;
  waves?: boolean; // shoulder-length wavy hair worn down (the player)
  eye?: string; // iris colour under the lash line
  leggings?: boolean; // legs covered to the ankle in the shorts colour
};

export const PLAYER_LOOK: Look = {
  kind: "runner",
  skin: C.player.skin,
  hair: C.player.hair.mid,
  long: true,
  shirt: C.player.shirt,
  shorts: C.player.shorts,
  shoe: C.player.shoe,
  band: C.player.band,
  bib: true,
  waves: true,
  eye: C.player.eye,
  leggings: true,
};

// Shoulder-length waves, side part, darker at the roots and caramel at the
// ends. Offsets are from the head's top-left; the face looks right (+x).
const WAVES: [number, number, number, keyof typeof C.player.hair][] = [
  // [dx, dy, width, tone]
  [1, -2, 4, "root"],
  [-1, -1, 7, "root"],
  [3, -1, 1, "light"], // side part shine
  [-1, 0, 7, "root"],
  [4, 0, 2, "mid"], // fringe swept forward
  [5, 1, 1, "mid"],
  [-2, 1, 5, "root"],
  [-2, 2, 5, "mid"],
  [-2, 3, 5, "mid"],
  [-2, 4, 4, "mid"],
  [-1, 4, 1, "light"],
  [-3, 5, 4, "mid"],
  [-3, 6, 4, "ends"],
  [-2, 6, 1, "light"],
  [-3, 7, 4, "ends"],
  [-2, 8, 4, "ends"],
  [-1, 8, 1, "light"],
  [-3, 9, 3, "ends"],
  [-3, 9, 1, "light"],
];

export function lookFor(seed: number, kind: Look["kind"] = "runner"): Look {
  return {
    kind,
    skin: C.skin[seed % C.skin.length],
    hair: C.hair[(seed >> 2) % C.hair.length],
    long: seed % 3 === 0,
    shirt: kind === "vest" ? C.vest : C.shirts[(seed >> 1) % C.shirts.length],
    shorts: C.shorts[seed % 2],
    shoe: seed % 2 ? ["#ffffff", "#c8ccd6"] : ["#ff6b4a", "#b0331f"],
    bib: kind === "runner",
  };
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return { c, ctx };
}

function stroke(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, col: string, w = 2) {
  let [x0, y0] = a;
  const [x1, y1] = b;
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  ctx.fillStyle = col;
  for (;;) {
    ctx.fillRect(x0, y0, w, w);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}

const px = (ctx: CanvasRenderingContext2D, x: number, y: number, col: string, w = 1, h = 1) => {
  ctx.fillStyle = col;
  ctx.fillRect(x, y, w, h);
};

export function outline(c: HTMLCanvasElement, col: string) {
  const ctx = c.getContext("2d")!;
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const W = c.width, H = c.height;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3] > 0;
  const r = parseInt(col.slice(1, 3), 16), g = parseInt(col.slice(3, 5), 16), b = parseInt(col.slice(5, 7), 16);
  const mark: number[] = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) mark.push((y * W + x) * 4);
  for (const i of mark) {
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

function drawDoll(ctx: CanvasRenderingContext2D, look: Look, p: PoseDef) {
  const hx = ANCHOR_X + p.lean;
  const hy = 18 + p.bob;
  const fire = look.kind === "fire";
  const sk = look.skin;
  const shoulderB: Pt = [hx - 1, hy - 7];
  const shoulderF: Pt = [hx + 1, hy - 7];
  const hip: Pt = [hx - 1, hy];
  const add = (o: Pt, d: Pt): Pt => [o[0] + d[0], o[1] + d[1]];

  const leg = (l: Limb, back: boolean) => {
    const knee = add(hip, l.a);
    const foot = add(hip, l.b);
    const pants = fire ? C.fire.coat[back ? 2 : 1] : look.shorts[back ? 2 : 1];
    const skin = fire ? C.fire.coat[back ? 2 : 1] : look.leggings ? look.shorts[back ? 2 : 1] : sk[back ? 1 : 0];
    stroke(ctx, hip, knee, pants);
    stroke(ctx, knee, foot, skin);
    const shoe = fire ? C.fire.boot : look.shoe[back ? 1 : 0];
    px(ctx, foot[0] - 1, foot[1], shoe, fire ? 5 : 4, 2);
    if (!fire && !back) px(ctx, foot[0] - 1, foot[1] + 1, look.band ?? look.shoe[1], 1, 1);
  };
  const arm = (l: Limb, back: boolean, sh: Pt) => {
    const elbow = add(sh, l.a);
    const hand = add(sh, l.b);
    const sleeve = fire ? C.fire.coat[back ? 2 : 1] : look.shirt[back ? 2 : 1];
    stroke(ctx, sh, elbow, sleeve);
    stroke(ctx, elbow, hand, fire ? C.fire.coat[back ? 2 : 1] : sk[back ? 1 : 0]);
    if (fire) px(ctx, hand[0], hand[1], C.fire.boot, 2, 2);
    else px(ctx, hand[0], hand[1], sk[back ? 1 : 0], 2, 2);
  };

  // back limbs, tank
  if (fire) {
    px(ctx, hx - 6, hy - 10, C.fire.tank[1], 3, 9);
    px(ctx, hx - 6, hy - 10, C.fire.tank[0], 1, 9);
    px(ctx, hx - 4, hy - 10, C.fire.tank[2], 1, 9);
    px(ctx, hx - 6, hy - 11, C.fire.tank[2], 3, 1);
  }
  arm(p.arms[0], true, shoulderB);
  leg(p.legs[0], true);

  // torso
  const top = hy - 8;
  const len = fire ? 11 : 8;
  const sh = fire ? C.fire.coat : look.shirt;
  px(ctx, hx - 3, top, sh[1], 6, len);
  px(ctx, hx + 2, top, sh[0], 1, len);
  px(ctx, hx - 3, top, sh[2], 1, len);
  px(ctx, hx - 3, top + len - 1, sh[2], 6, 1);
  if (fire) {
    px(ctx, hx - 3, top + 4, C.fire.silver, 6, 1);
    px(ctx, hx - 3, top + 3, C.fire.stripe, 6, 1);
    px(ctx, hx - 3, top + 9, C.fire.stripe, 6, 1);
  } else if (look.kind === "vest") {
    px(ctx, hx - 2, top + 3, C.vestStripe, 5, 1);
    px(ctx, hx, top, C.shirts[6][1], 1, 3);
  } else {
    // shorts
    px(ctx, hx - 3, hy - 1, look.shorts[1], 6, 3);
    px(ctx, hx - 3, hy - 1, look.shorts[2], 1, 3);
    if (look.bib) {
      px(ctx, hx - 1, top + 2, C.player.bib, 4, 3);
      px(ctx, hx, top + 3, C.player.bibInk);
      px(ctx, hx + 2, top + 3, C.player.bibInk);
    }
  }
  if (look.kind === "vest") {
    px(ctx, hx - 3, hy - 1, C.shorts[0][1], 6, 3);
  }

  leg(p.legs[1], false);

  // head
  const hd = p.headDrop ?? 0;
  const hxl = hx - 2 + (hd ? 1 : 0);
  const hyt = hy - 15 + hd;
  px(ctx, hxl, hyt, sk[0], 6, 7);
  px(ctx, hxl, hyt + 1, sk[1], 1, 5);
  px(ctx, hxl + 1, hyt + 6, sk[1], 3, 1);
  px(ctx, hxl + 6, hyt + 3, sk[0]); // nose
  ctx.clearRect(hxl, hyt, 1, 1);
  ctx.clearRect(hxl + 5, hyt, 1, 1);
  ctx.clearRect(hxl, hyt + 6, 1, 1);
  if (fire) {
    px(ctx, hxl - 1, hyt - 2, C.fire.helmet[1], 8, 3);
    px(ctx, hxl, hyt - 3, C.fire.helmet[1], 6, 1);
    px(ctx, hxl + 1, hyt - 3, C.fire.helmet[0], 3, 1);
    px(ctx, hxl - 3, hyt + 1, C.fire.helmet[2], 4, 1); // long back brim
    px(ctx, hxl + 6, hyt + 1, C.fire.helmet[2], 2, 1);
    px(ctx, hxl - 1, hyt + 1, C.fire.helmet[2], 8, 1);
  } else if (look.kind === "vest") {
    px(ctx, hxl, hyt - 1, "#24324a", 6, 2);
    px(ctx, hxl + 5, hyt, "#24324a", 3, 1);
  } else if (look.waves) {
    for (const [dx, dy, wd, tone] of WAVES) px(ctx, hxl + dx, hyt + dy, C.player.hair[tone], wd, 1);
  } else {
    px(ctx, hxl, hyt - 1, look.hair, 6, 2);
    px(ctx, hxl + 1, hyt - 1, look.hair, 4, 1);
    px(ctx, hxl, hyt + 1, look.hair, 2, look.long ? 5 : 3);
    if (look.long) px(ctx, hxl - 2, hyt + 1, look.hair, 2, 3); // ponytail
    if (look.band) {
      px(ctx, hxl, hyt + 1, look.band, 6, 1);
      px(ctx, hxl - 1, hyt + 1, look.band, 1, 2);
    }
  }
  // face
  const ex = hxl + 4, ey = hyt + 3;
  const eyes = p.eyes ?? "open";
  if (eyes === "open") {
    px(ctx, ex, ey, C.ink, 1, 2);
    if (look.eye) px(ctx, ex, ey + 1, look.eye); // lash line over a blue iris
  } else if (eyes === "shut") px(ctx, ex - 1, ey + 1, C.ink, 2, 1);
  else {
    px(ctx, ex - 1, ey, C.ink);
    px(ctx, ex + 1, ey, C.ink);
    px(ctx, ex, ey + 1, C.ink);
  }
  if (!look.waves) px(ctx, hxl + 2, hyt + 3, sk[2]); // ear (hidden under hair worn down)
  if (p.mouth) px(ctx, hxl + 4, hyt + 5, look.waves ? C.player.lips : sk[2], 2, 1);
  else if (look.waves) px(ctx, hxl + 5, hyt + 5, C.player.lips); // resting smile

  arm(p.arms[1], false, shoulderF);
}

const cache = new Map<string, HTMLCanvasElement>();

export function personFrame(look: Look, key: string, pose: string, flip: boolean) {
  const id = `${key}:${pose}:${flip ? 1 : 0}`;
  let c = cache.get(id);
  if (c) return c;
  const base = makeCanvas(FRAME_W, FRAME_H);
  drawDoll(base.ctx, look, POSES[pose] ?? POSES.idle0);
  outline(base.c, C.outline);
  if (flip) {
    const f = makeCanvas(FRAME_W, FRAME_H);
    f.ctx.translate(FRAME_W, 0);
    f.ctx.scale(-1, 1);
    f.ctx.drawImage(base.c, 0, 0);
    c = f.c;
  } else c = base.c;
  cache.set(id, c);
  return c;
}

// ---- Small item sprites from character maps
type Legend = Record<string, string>;
function fromMap(rows: string[], legend: Legend) {
  const h = rows.length;
  const w = rows[0].length;
  const { c, ctx } = makeCanvas(w, h);
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const col = legend[row[x]];
      if (col) px(ctx, x, y, col);
    }
  });
  return c;
}

const itemCache = new Map<string, HTMLCanvasElement | HTMLCanvasElement[]>();
function memo<T extends HTMLCanvasElement | HTMLCanvasElement[]>(k: string, make: () => T): T {
  let v = itemCache.get(k) as T | undefined;
  if (!v) {
    v = make();
    itemCache.set(k, v);
  }
  return v;
}

export const coinFrames = () =>
  memo("coin", () => {
    const lg = { o: C.outline, h: C.coin[0], b: C.coin[1], s: C.coin[2], d: C.coin[3] };
    return [
      ["..oooo..", ".ohhbbo.", "ohbbdbso", "ohbdbbso", "ohbbdbso", "obbdbsso", ".osssso.", "..oooo.."],
      ["...oo...", "..ohbo..", "..ohdo..", "..ohdo..", "..ohdo..", "..obdo..", "..osso..", "...oo..."],
      ["...oo...", "...hb...", "...hs...", "...hs...", "...hs...", "...bs...", "...bs...", "...oo..."],
      ["...oo...", "..obho..", "..odho..", "..odho..", "..odho..", "..odbo..", "..osso..", "...oo..."],
    ].map((r) => fromMap(r, lg));
  });

export const heartSprite = (empty = false) =>
  memo(empty ? "heart0" : "heart1", () =>
    fromMap(
      [".oo.oo.", "ohhobbo", "ohbbbbo", ".obbbso", "..obso.", "...o..."],
      empty
        ? { o: C.outline, h: "#4a4458", b: "#2e2a3a", s: "#221f2b" }
        : { o: C.outline, h: C.heart[0], b: C.heart[1], s: C.heart[2] },
    ),
  );

export const cupSprite = () =>
  memo("cup", () =>
    fromMap(["oooooo", "ollllo", "ohhhbo", "ohhhbo", "oaaaao", "ohhhbo", ".ohbo.", ".oooo."], {
      o: C.outline, l: C.water[1], h: C.cup[0], b: C.cup[1], a: C.cup[2],
    }),
  );

export const shoeSprite = () =>
  memo("shoe", () =>
    fromMap(["....ooo..", "...ohhbo.", ".oooohbo.", "ohhhhhhbo", "oaaaaaaao", ".ooooooo."], {
      o: C.outline, h: C.player.shoe[0], b: C.player.shoe[1], a: C.player.shoeAccent,
    }),
  );

export const headIcon = () =>
  memo("head", () =>
    // front view: side-swept fringe, blue eyes, waves past the chin
    fromMap([".ooooo.", "orrrrro", "ormmrso", "msbsbsm", "msssssm", "emslsme", ".e...e."], {
      o: C.outline, r: C.player.hair.root, m: C.player.hair.mid, e: C.player.hair.ends,
      s: C.player.skin[0], b: C.player.eye, l: C.player.lips,
    }),
  );

export const bottleFrames = () =>
  memo("bottle", () => {
    const base = fromMap([".ooo.", ".ogo.", "oohoo", "ohllo", "ohllo", "ohlbo", "ohbbo", "ooooo"], {
      o: C.outline, g: C.bottle[4], h: C.bottle[0], l: C.bottle[1], b: C.bottle[2],
    });
    const out: HTMLCanvasElement[] = [];
    for (let i = 0; i < 8; i++) {
      const { c, ctx } = makeCanvas(11, 11);
      ctx.translate(5.5, 5.5);
      ctx.rotate((i * Math.PI) / 4);
      ctx.drawImage(base, -2.5, -4);
      out.push(c);
    }
    return out;
  });

export { makeCanvas };
