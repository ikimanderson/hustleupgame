import {
  BOOST_TIME,
  FLIGHT_X0,
  FLIGHT_X1,
  HUD_H,
  INVULN,
  Mode,
  STRIP_X,
  VIEW_H,
  VIEW_W,
  WALL_L,
  WALL_R,
  goalFloor,
  zoneOf,
} from "./config";
import { drawText, textWidth } from "./art/font";
import { C } from "./art/palette";
import { TOP_ALT, drawPanorama, drawStrip, drawTitleScene } from "./art/skyline";
import { RUN_FRAMES, loadPlayerArt, playerFrame } from "./art/playerArt";
import {
  ANCHOR_X,
  ANCHOR_Y,
  Look,
  PLAYER_LOOK,
  bottleFrames,
  coinFrames,
  cupSprite,
  headIcon,
  heartSprite,
  lookFor,
  personFrame,
  shoeSprite,
} from "./art/sprites";
import { FLIGHT_BASE, drawBunting, drawDoor, drawJug, drawTable, stairArt } from "./art/stairwell";
import { formatMoney, formatTime } from "./format";
import { Boards } from "./leaderboard";
import { floorAtY, landingY, midY, pathPoint, surfaceY } from "./level";
import { bottom, feetX } from "./physics";
import { Saved, bestFor, floorFor } from "./storage";
import { GameEvent, World, bottleHop, doorPhase } from "./world";

export type Scene = "title" | "play" | "pause" | "initials" | "board";
export type View = {
  scene: Scene;
  world: World | null;
  mode: Mode;
  menuIdx: number;
  pauseIdx: number;
  saved: Saved;
  newBest: boolean;
  newBestFloor: boolean;
  boards: Boards | null;
  boardsOffline: boolean;
  boardMode: Mode;
  boardMark: string | null;
  boardNote: string | null;
  topTen: boolean;
  /** The server has a newer version of the game; scores save after a reload. */
  stale: boolean;
  entry: {
    letters: string[];
    idx: number;
    note: string | null;
    saving: boolean;
    from: "end" | "quit";
    floor: number;
    time: number;
  } | null;
  clock: number;
  reduced: boolean;
  touch: boolean;
};

type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; col: string; g: number };
type Popup = { text: string; x: number; y: number; t: number; col: string; scale: number };

const CAM_OFFSET = 150;
const BUMP_LINES = ["ON YOUR LEFT!", "EXCUSE ME!", "COMING THROUGH!", "SORRY!", "PARDON ME!"];
const VOLUNTEER: Look = lookFor(7, "vest");
const VOLUNTEER2: Look = lookFor(12, "vest");

export class Renderer {
  ctx: CanvasRenderingContext2D;
  /** Menu choices drawn this frame, in game pixels, so a tap on the screen can pick one. */
  hits: { x: number; y: number; w: number; h: number; idx: number }[] = [];
  camY = -180;
  parts: Particle[] = [];
  pops: Popup[] = [];
  shake = 0;
  flash = 0;
  bumpN = 0;
  private wallPatterns: CanvasPattern[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    this.ctx.imageSmoothingEnabled = false;
    void loadPlayerArt();
  }

  private target(w: World) {
    const t = bottom(w.player) - CAM_OFFSET;
    return Math.max(landingY(w.goal) - 120, Math.min(-180, t));
  }

  snap(w: World) {
    this.camY = this.target(w);
    this.parts = [];
    this.pops = [];
  }

  update(dt: number, w: World | null) {
    if (w) {
      const t = this.target(w);
      if (Math.abs(t - this.camY) > 420) this.camY = t;
      else this.camY += (t - this.camY) * Math.min(1, dt * 7);
    }
    this.shake = Math.max(0, this.shake - dt);
    this.flash = Math.max(0, this.flash - dt);
    for (const p of this.parts) {
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const p of this.pops) p.t += dt;
    this.pops = this.pops.filter((p) => p.t < 1.1);
  }

  private burst(x: number, y: number, n: number, cols: readonly string[], speed = 60, g = 160, life = 0.5) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
      const s = speed * (0.5 + Math.random() * 0.7);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.4, life, max: life, col: cols[i % cols.length], g });
    }
  }

  private pop(text: string, x: number, y: number, col: string, scale = 1) {
    this.pops.push({ text, x, y, t: 0, col, scale });
  }

  onEvent(e: GameEvent, w: World, reduced: boolean) {
    const p = w.player;
    switch (e.t) {
      case "jump":
      case "land":
        this.burst(e.x, e.y, e.t === "jump" ? 4 : 3, ["#d8d2c6", "#b5ada0"], 30, 60, 0.3);
        break;
      case "coin":
        this.burst(e.x, e.y, 6, C.coin, 50, 40, 0.4);
        this.pop("+$25", e.x, e.y - 6, C.hudGold);
        break;
      case "water":
        this.burst(e.x, e.y, 8, C.water, 50, 200, 0.5);
        this.pop(p.hearts >= 3 ? "REFRESHED!" : "+1 HEART", e.x, e.y - 8, C.water[1]);
        break;
      case "boost":
        this.burst(e.x, e.y, 10, [C.hudTeal, C.white, C.hudGold], 70, 40, 0.6);
        this.pop("HIGH FIVE!", e.x, e.y - 12, C.hudTeal);
        break;
      case "life":
        this.burst(e.x, e.y, 10, C.heart, 60, 40, 0.6);
        this.pop("1UP!", e.x, e.y - 10, C.heart[1]);
        break;
      case "hit":
        this.burst(e.x, e.y + 8, 8, [C.white, C.heart[1]], 80, 120, 0.4);
        this.pop("OOF!", e.x, e.y - 4, C.heart[1]);
        if (!reduced) {
          this.shake = 0.25;
          this.flash = 0.2;
        }
        break;
      case "bump":
        this.pop(BUMP_LINES[this.bumpN++ % BUMP_LINES.length], e.x, e.y - 6, C.white);
        if (!reduced) this.shake = 0.08;
        break;
      case "slip":
        this.burst(e.x, e.y, 6, C.water, 50, 200, 0.4);
        this.pop("WHOA!", e.x, e.y - 26, C.water[1]);
        break;
      case "splash":
        this.burst(e.x, e.y, 8, C.water, 60, 220, 0.45);
        break;
      case "checkpoint":
        this.burst(e.x, e.y, 18, ["#ff3b5c", "#ffd23f", "#2ee6c9", "#5aa0ff"], 90, 120, 0.9);
        this.pop("CHECKPOINT!", e.x, e.y - 8, C.hudGold);
        break;
      case "tapout":
        this.pop("TAPPED OUT!", e.x, e.y - 10, C.heart[1]);
        break;
      case "respawn":
        this.burst(e.x, e.y + 10, 10, [C.white, C.hudTeal], 50, 0, 0.5);
        break;
      case "finish":
        this.burst(e.x, e.y, 30, ["#ff3b5c", "#ffd23f", "#2ee6c9", "#5aa0ff", "#ffffff"], 120, 120, 1.2);
        break;
      case "door":
        this.burst(e.x + 20, e.y + 14, 5, ["#d8d2c6"], 40, 40, 0.4);
        break;
    }
  }

  // ---------------------------------------------------------------- drawing
  /** The menu choice under a point in game pixels, if any. */
  hitAt(x: number, y: number) {
    return this.hits.find((h) => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h)?.idx ?? null;
  }

  draw(v: View) {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    this.hits = [];
    if (v.scene === "board") {
      this.drawBoard(v);
      return;
    }
    if (v.scene === "title" || !v.world) {
      this.drawTitle(v);
      return;
    }
    const w = v.world;
    const showPanorama = w.state === "finished" && w.stateT > 1.4;
    ctx.save();
    if (this.shake > 0) {
      const s = Math.round(Math.sin(v.clock * 90) * 2);
      ctx.translate(s, Math.round(Math.cos(v.clock * 77) * 1));
    }
    if (showPanorama) drawPanorama(ctx, v.clock);
    else this.drawWorld(w, v);
    ctx.restore();
    this.drawHud(w);
    if (w.state === "countdown") {
      const n = Math.ceil(w.stateT / 0.8);
      drawText(ctx, String(n), 88, 70, C.hudGold, { scale: 4, align: "center", outline: C.outline });
    } else if (w.state === "play" && w.time < 0.7) {
      drawText(ctx, "GO!", 88, 70, C.hudTeal, { scale: 4, align: "center", outline: C.outline });
    }
    if (this.flash > 0) {
      ctx.fillStyle = C.heart[1];
      ctx.fillRect(0, HUD_H, VIEW_W, 2);
      ctx.fillRect(0, VIEW_H - 2, VIEW_W, 2);
      ctx.fillRect(0, HUD_H, 2, VIEW_H);
      ctx.fillRect(VIEW_W - 2, HUD_H, 2, VIEW_H);
    }
    if ((w.state === "finished" && w.stateT > 1.4) || (w.state === "over" && w.stateT > 0.6)) this.drawResult(v);
    if (v.scene === "pause") this.drawPause(v);
    if (v.scene === "initials") this.drawInitials(v);
  }

  private wall(z: number) {
    if (!this.wallPatterns.length) {
      this.wallPatterns = stairArt().walls.map((c) => this.ctx.createPattern(c, "repeat")!);
    }
    return this.wallPatterns[z];
  }

  private person(look: Look, key: string, pose: string, flip: boolean, x: number, y: number) {
    this.ctx.drawImage(personFrame(look, key, pose, flip), Math.round(x) - ANCHOR_X, Math.round(y) - ANCHOR_Y);
  }

  private drawWorld(w: World, v: View) {
    const ctx = this.ctx;
    const cy = Math.round(this.camY);
    const A = stairArt();
    const goal = w.goal;
    const alt = Math.max(0, Math.min(TOP_ALT, -(cy + CAM_OFFSET)));
    drawStrip(ctx, cy, (alt / ((goal - 1) * 96)) * TOP_ALT, v.clock);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HUD_H, STRIP_X, VIEW_H - HUD_H);
    ctx.clip();

    const fTop = floorAtY(cy - 100, goal);
    const fBot = floorAtY(cy + VIEW_H + 120, goal);
    const floors: number[] = [];
    for (let n = Math.max(1, fBot - 1); n <= Math.min(goal, fTop + 1); n++) floors.push(n);

    // back wall bands
    ctx.save();
    ctx.translate(0, -cy);
    for (const n of floors) {
      ctx.fillStyle = this.wall(zoneOf(n, goal));
      ctx.fillRect(0, landingY(n) - 96, STRIP_X, 96);
    }
    ctx.restore();
    if (cy + VIEW_H > 0) {
      ctx.fillStyle = "#24212c";
      ctx.fillRect(0, -cy + 6, STRIP_X, VIEW_H);
    }
    const ceil = landingY(goal) - 84 - cy;
    if (ceil > HUD_H - 200) {
      ctx.fillStyle = "#3a3631";
      ctx.fillRect(0, ceil - 300, STRIP_X, 300);
      ctx.fillStyle = "#57514a";
      ctx.fillRect(0, ceil - 3, STRIP_X, 3);
    }

    // wall details: stripe, big floor numbers, lights, standpipe
    for (const n of floors) {
      const zc = C.walls[zoneOf(n, goal)];
      const ly = landingY(n) - cy;
      ctx.fillStyle = zc.stripe;
      ctx.fillRect(WALL_L, ly - 34, WALL_R - WALL_L, 3);
      ctx.fillStyle = zc.stripeHi;
      ctx.fillRect(WALL_L, ly - 34, WALL_R - WALL_L, 1);
      drawText(ctx, String(n), 14, ly - 66, zc.stripe, { scale: 2, shadow: zc.shade });
      if (n < goal) {
        const my = midY(n) - cy;
        ctx.drawImage(A.glow, WALL_R - 60, my - 66);
        ctx.fillStyle = "#3d4650";
        ctx.fillRect(WALL_R - 27, my - 64, 7, 2);
        ctx.fillStyle = "#fff6d8";
        ctx.fillRect(WALL_R - 26, my - 62, 5, 3);
        ctx.fillStyle = "#3d4650";
        ctx.fillRect(WALL_R - 25, my - 62, 1, 3);
        ctx.fillRect(WALL_R - 23, my - 62, 1, 3);
        // hose valve on the standpipe
        ctx.fillStyle = "#7a1f17";
        ctx.fillRect(WALL_R - 13, my - 24, 7, 5);
        ctx.fillStyle = "#ff6b5c";
        ctx.fillRect(WALL_R - 12, my - 23, 2, 2);
      }
      if (n >= 2) {
        const d = w.level.doors.find((dd) => dd.floor === n);
        const st = n === goal ? "exit" : d ? doorPhase(d, w.clock) : "closed";
        // an open door shows its lit doorway here; the swung panel is drawn in front later
        drawDoor(ctx, WALL_L + 5, ly, st === "open" ? "exit" : st, w.clock);
        if (st === "warn" && (v.reduced || Math.floor(w.clock * 10) % 2 === 0)) {
          drawText(ctx, "!", WALL_L + 16, ly - 44, C.hudRed, { scale: 2, align: "center", outline: C.outline });
        }
      }
    }
    ctx.fillStyle = "#b8362a";
    ctx.fillRect(WALL_R - 11, HUD_H, 3, VIEW_H);
    ctx.fillStyle = "#ff6b5c";
    ctx.fillRect(WALL_R - 11, HUD_H, 1, VIEW_H);
    ctx.fillStyle = "#6e1a12";
    ctx.fillRect(WALL_R - 9, HUD_H, 1, VIEW_H);

    // start and finish banners, checkpoint bunting
    if (floors.includes(1)) {
      const y = -78 - cy;
      ctx.fillStyle = "#3d4650";
      ctx.fillRect(56, y - 8, 1, 8);
      ctx.fillRect(118, y - 8, 1, 8);
      ctx.fillStyle = "#d0393b";
      ctx.fillRect(52, y, 72, 11);
      ctx.fillStyle = "#ff6b6b";
      ctx.fillRect(52, y, 72, 1);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 ? C.white : C.ink;
        ctx.fillRect(52 + i * 2, y + 1, 2, 10);
        ctx.fillRect(116 + i * 2, y + 1, 2, 10);
      }
      drawText(ctx, "START", 88, y + 2, C.white, { align: "center" });
    }
    if (floors.includes(goal)) {
      const y = landingY(goal) - 78 - cy;
      ctx.fillStyle = C.ink;
      ctx.fillRect(10, y, 100, 11);
      for (let i = 0; i < 50; i++) {
        ctx.fillStyle = (i + Math.floor(i / 25)) % 2 ? C.white : C.ink;
        ctx.fillRect(10 + (i % 25) * 4, y + (i < 25 ? 0 : 9), 4, 2);
      }
      drawText(ctx, "FINISH", 60, y + 2, C.hudGold, { align: "center" });
    }
    for (const cp of w.level.checkpoints) {
      if (!floors.includes(cp)) continue;
      drawBunting(ctx, WALL_L + 2, landingY(cp) - cy - 46, 38);
    }

    // stairs: back flights, slabs, then front flights
    for (const n of floors) if (n < goal) ctx.drawImage(A.flightB, FLIGHT_X0, landingY(n) - 96 - (FLIGHT_BASE - 48) - cy);
    for (const n of floors) {
      const ly = landingY(n) - cy;
      ctx.drawImage(A.landing, WALL_L, ly);
      if (n < goal) ctx.drawImage(A.landing, FLIGHT_X1, midY(n) - cy);
    }
    if (floors.includes(1)) {
      // lobby terrazzo and the timing mat
      const y = -cy;
      ctx.fillStyle = "#d9d2c3";
      ctx.fillRect(FLIGHT_X0, y, WALL_R - FLIGHT_X0, 2);
      ctx.fillStyle = "#a99f8e";
      ctx.fillRect(FLIGHT_X0, y + 2, WALL_R - FLIGHT_X0, 4);
      for (let x = FLIGHT_X0; x < WALL_R; x += 6) {
        ctx.fillStyle = "#8a806f";
        ctx.fillRect(x + 2, y + 3, 1, 1);
      }
      for (let x = WALL_L + 4; x < WALL_L + 36; x += 2) {
        ctx.fillStyle = (x / 2) % 2 ? C.white : C.ink;
        ctx.fillRect(x, y - 1, 2, 1);
      }
    }
    for (const n of floors) if (n < goal) ctx.drawImage(A.flightA, FLIGHT_X0, landingY(n) - FLIGHT_BASE - cy);

    // props
    for (const pr of w.level.props) {
      if (!floors.includes(pr.floor)) continue;
      const y = pr.y - cy;
      if (pr.kind === "station") {
        drawTable(ctx, pr.x, y, 18, 0);
        drawJug(ctx, pr.x + 11, y - 10);
      } else {
        const reached = w.checkpoint >= pr.floor;
        this.person(VOLUNTEER2, "v2", reached ? (Math.floor(v.clock * 4) % 2 ? "wave" : "five") : "idle0", false, pr.x + 8, y);
        drawTable(ctx, pr.x + 10, y, 22, 4);
      }
    }

    // puddles
    for (const pd of w.level.puddles) {
      const s = w.level.surfaces[pd.surf];
      if (!floors.includes(s.floor)) continue;
      for (let x = pd.x0; x <= pd.x1; x++) {
        const y = Math.round(surfaceY(s, x)) - cy;
        const edge = x === pd.x0 || x === pd.x1;
        ctx.fillStyle = C.water[edge ? 2 : 1];
        ctx.fillRect(x, y - 1, 1, edge ? 2 : 3);
      }
      const gx = pd.x0 + 2 + (Math.floor(v.clock * 6) % (pd.x1 - pd.x0 - 3));
      ctx.fillStyle = C.white;
      ctx.fillRect(gx, Math.round(surfaceY(s, gx)) - cy - 1, 2, 1);
    }

    // pickups
    const coins = coinFrames();
    for (const pk of w.level.pickups) {
      if (!floors.includes(pk.floor)) continue;
      const taken = w.taken.has(pk.id);
      const x = Math.round(pk.x);
      const y = Math.round(pk.y) - cy;
      if (pk.kind === "boost") {
        const pose = taken ? "idle0" : Math.floor(v.clock * 3) % 2 ? "five" : "wave";
        this.person(VOLUNTEER, "v1", pose, true, x, y + 12);
        continue;
      }
      if (taken) continue;
      const bob = Math.round(Math.sin(v.clock * 4 + pk.id) * 1.5);
      if (pk.kind === "token") ctx.drawImage(coins[(Math.floor(v.clock * 8) + pk.id) % 4], x - 4, y - 4 + bob);
      else if (pk.kind === "water") ctx.drawImage(cupSprite(), x - 3, y - 3);
      else {
        ctx.drawImage(shoeSprite(), x - 4, y - 3 + bob);
        drawText(ctx, "1UP", x, y - 12 + bob, C.heart[1], { align: "center", outline: C.outline });
      }
    }

    // sitters, walkers, bottles
    for (const st of w.level.sitters) {
      const s = w.level.surfaces[st.surf];
      if (!floors.includes(s.floor)) continue;
      const y = surfaceY(s, st.x) - cy;
      this.person(lookFor(st.look), `s${st.look}`, "sit", s.kind === "flightA", st.x, y + 1);
      if (Math.floor(v.clock * 2 + st.id) % 3 === 0) {
        ctx.fillStyle = C.water[1];
        ctx.fillRect(st.x + (s.kind === "flightA" ? -4 : 4), Math.round(y) - 16, 1, 2);
      }
    }
    w.level.walkers.forEach((wk, i) => {
      const pt = pathPoint(w.walkerS[i], goal);
      if (!floors.includes(pt.floor) && !floors.includes(pt.floor + 1)) return;
      const look = lookFor(wk.look, wk.fire ? "fire" : "runner");
      const f = Math.floor((w.clock * wk.speed) / 5 + wk.id) % 4;
      this.person(look, `${wk.fire ? "f" : "w"}${wk.look}`, `run${f}`, pt.dir < 0, pt.x, pt.y - cy);
    });
    const bf = bottleFrames();
    for (const b of w.bottles) {
      const pt = pathPoint(b.s, goal);
      const y = pt.y - 3.5 - bottleHop(b) - cy;
      ctx.drawImage(bf[Math.floor(b.t * 14) % 8], Math.round(pt.x) - 5, Math.round(y) - 5);
    }

    this.drawPlayer(w, v, cy);

    // open doors swing out in front of everything
    for (const n of floors) {
      if (n < 2) continue;
      const d = w.level.doors.find((dd) => dd.floor === n);
      if (n !== goal && d && doorPhase(d, w.clock) === "open") drawDoor(ctx, WALL_L + 5, landingY(n) - cy, "open", w.clock);
    }

    for (const p of this.parts) {
      ctx.fillStyle = p.col;
      ctx.fillRect(Math.round(p.x), Math.round(p.y - cy), 1, 1);
    }
    for (const p of this.pops) {
      const tw = textWidth(p.text, p.scale);
      const x = Math.max(4 + tw / 2, Math.min(STRIP_X - 4 - tw / 2, p.x));
      drawText(ctx, p.text, x, p.y - cy - p.t * 14, p.col, { align: "center", outline: C.outline, scale: p.scale });
    }

    // concrete columns framing the cutaway
    for (const [x, w0] of [[0, WALL_L], [WALL_R, STRIP_X - WALL_R]] as const) {
      ctx.fillStyle = "#4f4b47";
      ctx.fillRect(x, HUD_H, w0, VIEW_H);
      ctx.fillStyle = "#6e675e";
      ctx.fillRect(x + (x === 0 ? w0 - 1 : 0), HUD_H, 1, VIEW_H);
      ctx.fillStyle = "#2f2c28";
      ctx.fillRect(x + (x === 0 ? 0 : w0 - 1), HUD_H, 1, VIEW_H);
    }
    ctx.restore();
  }

  private drawPlayer(w: World, v: View, cy: number) {
    const p = w.player;
    if (p.invuln > 0 && w.state === "play" && p.invuln < INVULN - 0.3) {
      if (v.reduced) this.ctx.globalAlpha = 0.55;
      else if (Math.floor(v.clock * 20) % 2) return;
    }
    let pose = "idle0";
    switch (p.anim) {
      case "idle":
        pose = Math.floor(p.animT * 2) % 2 ? "idle1" : "idle0";
        break;
      case "run":
        pose = `run${Math.floor(p.animT * 14) % 4}`;
        break;
      case "celebrate":
        pose = Math.floor(v.clock * 4) % 2 ? "cheer1" : "cheer0";
        break;
      case "tapped":
        pose = p.grounded ? "sit" : "hurt";
        break;
      default:
        pose = p.anim;
    }
    if (w.state === "finished") pose = Math.floor(v.clock * 4) % 2 ? "cheer1" : "cheer0";
    // Megan's sprite art when it has loaded; the drawn doll until then
    const artPose =
      w.state === "finished" || p.anim === "celebrate" ? (Math.floor(v.clock * 3) % 2 ? "cheer1" : "cheer0")
      : p.anim === "run" ? `run${Math.floor(p.animT * 14) % RUN_FRAMES}`
      : p.anim === "tapped" ? (p.grounded ? "tapped" : "hurt")
      : p.anim; // idle, jump, fall, hurt, slip
    const art = playerFrame(artPose, p.facing < 0);
    if (art) this.ctx.drawImage(art.c, Math.round(feetX(p) - art.ax), Math.round(bottom(p) - cy - art.ay));
    else this.person(PLAYER_LOOK, "player", pose, p.facing < 0, feetX(p), bottom(p) - cy);
    if (p.boost > 0 && Math.floor(v.clock * 12) % 2) {
      this.ctx.fillStyle = C.hudTeal;
      this.ctx.fillRect(Math.round(feetX(p) - p.facing * 8), Math.round(bottom(p) - cy - 12), 3, 1);
      this.ctx.fillRect(Math.round(feetX(p) - p.facing * 10), Math.round(bottom(p) - cy - 7), 4, 1);
    }
    this.ctx.globalAlpha = 1;
  }

  private drawHud(w: World) {
    const ctx = this.ctx;
    ctx.fillStyle = C.hudBg;
    ctx.fillRect(0, 0, VIEW_W, HUD_H);
    ctx.fillStyle = "#2b2838";
    ctx.fillRect(0, HUD_H - 1, VIEW_W, 1);
    let x = 3;
    x += drawText(ctx, "FL", x, 3, C.hudGold) + 2;
    x += drawText(ctx, String(w.floor), x, 3, C.hudInk) + 1;
    drawText(ctx, `/${w.goal}`, x, 3, "#8a86a0");
    for (let i = 0; i < 3; i++) ctx.drawImage(heartSprite(i >= w.player.hearts), 56 + i * 8, 3);
    ctx.drawImage(headIcon(), 84, 3);
    drawText(ctx, `x${w.lives}`, 93, 3, C.hudInk);
    drawText(ctx, formatTime(w.time), 116, 3, C.hudInk);
    drawText(ctx, formatMoney(w.tokens * 25), 253, 3, C.hudGold, { align: "right" });
    if (w.player.boost > 0) {
      ctx.fillStyle = C.hudTeal;
      ctx.fillRect(0, HUD_H - 1, Math.round(VIEW_W * (w.player.boost / BOOST_TIME)), 1);
    }
  }

  private panel(x: number, y: number, w: number, h: number) {
    const ctx = this.ctx;
    ctx.fillStyle = C.outline;
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = "#f4efe6";
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = C.hudBg;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#2b2838";
    ctx.fillRect(x, y + h - 2, w, 2);
  }

  private drawResult(v: View) {
    const w = v.world!;
    const r = w.result!;
    const ctx = this.ctx;
    if (w.state === "over") {
      ctx.fillStyle = "rgba(20,18,28,0.6)";
      ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H);
    }
    const won = w.state === "finished";
    const X = 40, Y = 44, W = 176, H = 136;
    this.panel(X, Y, W, H);
    drawText(ctx, won ? "YOU MADE IT!" : "TAPPED OUT", 128, Y + 9, won ? C.hudGold : C.hudRed, { scale: 2, align: "center" });
    const row = (label: string, val: string, i: number, col: string = C.hudInk) => {
      drawText(ctx, label, X + 14, Y + 34 + i * 12, "#8a86a0");
      drawText(ctx, val, X + W - 14, Y + 34 + i * 12, col, { align: "right" });
    };
    row("FLOOR", `${r.floor}/${w.goal}`, 0);
    row("TIME", formatTime(r.time, 2), 1);
    row("RAISED", formatMoney(r.raised), 2, C.hudGold);
    row("SCORE", r.score.toLocaleString("en-US"), 3);
    const best = bestFor(v.saved, w.mode);
    const bestFloor = floorFor(v.saved, w.mode);
    const flash = v.reduced || Math.floor(v.clock * 3) % 2;
    if (w.warped) drawText(ctx, "DEV WARP: NOT SAVED", 128, Y + 86, C.hudRed, { align: "center" });
    else if (won && v.newBest) {
      if (flash) drawText(ctx, "NEW BEST TIME!", 128, Y + 86, C.hudTeal, { align: "center" });
    } else if (!won && !best && v.newBestFloor) {
      if (flash) drawText(ctx, "NEW BEST FLOOR!", 128, Y + 86, C.hudTeal, { align: "center" });
    } else row("BEST", best ? formatTime(best, 2) : bestFloor > 1 ? `FLOOR ${bestFloor}` : "--", 4, C.hudTeal);
    if (v.topTen && v.scene !== "initials") {
      if (flash) drawText(ctx, "YOU MADE THE TOP TEN!", 128, Y + 106, C.hudGold, { align: "center" });
      drawText(ctx, v.touch ? "JUMP: ADD YOUR INITIALS" : "SPACE: ADD YOUR INITIALS", 128, Y + 118, C.hudInk, { align: "center" });
      return;
    }
    drawText(ctx, v.touch ? "JUMP: CLIMB AGAIN" : "SPACE: CLIMB AGAIN", 128, Y + 106, C.hudInk, { align: "center" });
    if (v.stale && !w.warped) drawText(ctx, "GAME UPDATED: RELOAD PAGE", 128, Y + 118, C.hudRed, { align: "center" });
    else drawText(ctx, v.touch ? "PAUSE: TITLE" : "ESC: TITLE", 128, Y + 118, "#8a86a0", { align: "center" });
  }

  /** Three letters for the top ten, arcade style, over the end-of-run panel. */
  private drawInitials(v: View) {
    const en = v.entry;
    if (!en) return;
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(20,18,28,0.6)";
    ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H);
    const X = 40, Y = 44, W = 176, H = 132;
    this.panel(X, Y, W, H);
    drawText(ctx, "TOP TEN!", 128, Y + 8, C.hudGold, { scale: 2, align: "center" });
    // what goes on the board
    const top = v.world ? goalFloor(v.world.mode) : 0;
    const where = en.floor >= top ? "THE TOP" : `FLOOR ${en.floor}`;
    drawText(ctx, `${where} IN ${formatTime(en.time, 2)}`, 128, Y + 27, C.hudTeal, { align: "center" });
    drawText(ctx, "YOUR INITIALS", 128, Y + 39, C.hudInk, { align: "center" });
    // three letter boxes, then END
    const bx = 66, by = Y + 51, bh = 28;
    for (let i = 0; i < 4; i++) {
      const x = bx + i * 30;
      const w = i < 3 ? 22 : 34;
      const sel = en.idx === i;
      ctx.fillStyle = sel ? C.hudGold : "#4a4660";
      ctx.fillRect(x - 1, by - 1, w + 2, bh + 2);
      ctx.fillStyle = "#2b2838";
      ctx.fillRect(x, by, w, bh);
      if (i < 3) drawText(ctx, en.letters[i], x + w / 2, by + 4, sel ? C.hudGold : C.white, { scale: 3, align: "center" });
      else drawText(ctx, "END", x + w / 2, by + 11, sel ? C.hudGold : C.hudInk, { align: "center" });
      this.hits.push({ x: x - 3, y: by - 4, w: w + 6, h: bh + 8, idx: i });
    }
    if (en.note) drawText(ctx, en.note, 128, Y + 89, en.saving ? C.hudTeal : C.hudRed, { align: "center" });
    else drawText(ctx, "ARROWS: CHANGE LETTER", 128, Y + 89, C.hudInk, { align: "center" });
    drawText(ctx, v.touch ? "JUMP: NEXT  TAP: PICK" : "SPACE: NEXT", 128, Y + 102, C.hudInk, { align: "center" });
    const back = en.from === "quit" ? "SKIP" : "BACK";
    drawText(ctx, v.touch ? `PAUSE: ${back}` : `ESC: ${back}`, 128, Y + 115, "#8a86a0", { align: "center" });
  }

  /** The shared top ten for one climb, over the title backdrop. */
  private drawBoard(v: View) {
    const ctx = this.ctx;
    drawTitleScene(ctx, v.clock);
    ctx.fillStyle = "rgba(20,18,28,0.55)";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const X = 20, Y = 10, W = 216, H = 204;
    this.panel(X, Y, W, H);
    drawText(ctx, "TOP TEN", 128, Y + 8, C.hudGold, { scale: 2, align: "center" });
    const label = v.boardMode === "full" ? "FULL CLIMB" : "QUICK CLIMB";
    drawText(ctx, `< ${label} >`, 128, Y + 29, C.hudTeal, { align: "center" });
    this.hits.push({ x: X, y: Y + 22, w: W, h: 18, idx: 0 }); // tap to switch climbs
    const rank = X + 24, name = X + 36, floor = X + 124, time = X + W - 12;
    const head = "#8a86a0";
    drawText(ctx, "NAME", name, Y + 46, head);
    drawText(ctx, "FLOOR", floor, Y + 46, head, { align: "right" });
    drawText(ctx, "TIME", time, Y + 46, head, { align: "right" });
    const board = v.boards?.[v.boardMode] ?? [];
    if (!v.boards) {
      drawText(ctx, v.boardsOffline ? "BOARD OFFLINE" : "LOADING...", 128, Y + 100, C.hudInk, { align: "center" });
    } else if (!board.length) {
      drawText(ctx, "NO CLIMBERS YET", 128, Y + 94, C.hudInk, { align: "center" });
      drawText(ctx, "BE THE FIRST!", 128, Y + 108, C.hudGold, { align: "center" });
    }
    const flash = v.reduced || Math.floor(v.clock * 3) % 2;
    const top = goalFloor(v.boardMode);
    board.forEach((e, i) => {
      const y = Y + 60 + i * 12;
      const mine = e.id === v.boardMark;
      const col = mine ? (flash ? C.hudGold : C.white) : C.hudInk;
      drawText(ctx, String(i + 1), rank, y, col, { align: "right" });
      drawText(ctx, e.initials, name, y, col);
      drawText(ctx, e.floor >= top ? "TOP" : String(e.floor), floor, y, col, { align: "right" });
      drawText(ctx, formatTime(e.time, 2), time, y, col, { align: "right" });
    });
    if (v.boardNote) drawText(ctx, v.boardNote, 128, Y + 181, C.hudTeal, { align: "center" });
    drawText(ctx, v.touch ? "ARROWS: CLIMB  JUMP: BACK" : "ARROWS: CLIMB  SPACE: BACK", 128, Y + 193, head, { align: "center" });
  }

  private drawPause(v: View) {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(20,18,28,0.55)";
    ctx.fillRect(0, HUD_H, VIEW_W, VIEW_H);
    const X = 64, Y = 58, W = 128, H = 106;
    this.panel(X, Y, W, H);
    drawText(ctx, "PAUSED", 128, Y + 9, C.hudGold, { scale: 2, align: "center" });
    // rows 18 px apart so each is a fair finger-sized target on a phone
    ["RESUME", "RESTART", "QUIT TO TITLE"].forEach((t, i) => {
      const sel = v.pauseIdx === i;
      const y = Y + 34 + i * 18;
      drawText(ctx, (sel ? "> " : "  ") + t, X + 18, y, sel ? C.hudGold : C.hudInk);
      this.hits.push({ x: X + 4, y: y - 6, w: W - 8, h: 18, idx: i });
    });
    if (v.touch) drawText(ctx, "TAP A CHOICE", 128, Y + 92, "#8a86a0", { align: "center" });
  }

  private drawTitle(v: View) {
    const ctx = this.ctx;
    drawTitleScene(ctx, v.clock); // the portrait art sits over the canvas in the page (Game.tsx)
    drawText(ctx, "HUSTLE UP", 10, 12, C.hudGold, { scale: 2, outline: C.outline, shadow: "#b0331f" });
    drawText(ctx, "THE HANCOCK", 10, 30, C.white, { scale: 2, outline: C.outline, shadow: "#3a3e4c" });
    drawText(ctx, "94 FLOORS OF STAIRS", 10, 50, C.white, { outline: C.outline });
    const X = 10, Y = 68, W = 142, H = 103;
    this.panel(X, Y, W, H);
    const modes: [Mode, string][] = [["full", "FULL CLIMB"], ["quick", "QUICK CLIMB"]];
    modes.forEach(([m, label], i) => {
      const sel = v.menuIdx === i;
      const y = Y + 8 + i * 26;
      drawText(ctx, (sel ? "> " : "  ") + label, X + 6, y, sel ? C.hudGold : C.hudInk);
      drawText(ctx, `${goalFloor(m)} FL`, X + W - 6, y, sel ? C.hudGold : "#8a86a0", { align: "right" });
      // a finished climb shows its best time, an unfinished one its best floor
      const b = bestFor(v.saved, m);
      const f = floorFor(v.saved, m);
      drawText(ctx, b ? `BEST ${formatTime(b, 2)}` : f > 1 ? `BEST FLOOR ${f}` : "BEST --", X + 18, y + 10, C.hudTeal);
      this.hits.push({ x: X, y: y - 5, w: W, h: 26, idx: i });
    });
    const boardSel = v.menuIdx === 2;
    drawText(ctx, (boardSel ? "> " : "  ") + "TOP TEN", X + 6, Y + 60, boardSel ? C.hudGold : C.hudInk);
    this.hits.push({ x: X, y: Y + 55, w: W, h: 16, idx: 2 });
    // how to pick a choice and how to start it; the second line pulses gold so it's never blank
    const go = boardSel ? "VIEW" : "START";
    const pick = v.touch ? "TAP A CHOICE" : "ARROWS TO CHOOSE";
    const start = v.touch ? "OR < > AND JUMP" : `SPACE TO ${go}`;
    const pulse = !v.reduced && Math.floor(v.clock * 2) % 2 === 1;
    drawText(ctx, pick, X + W / 2, Y + 77, C.hudInk, { align: "center" });
    drawText(ctx, start, X + W / 2, Y + 89, pulse ? C.hudGold : C.white, { align: "center" });
    // the controls for the climb itself, outlined so they read over the road;
    // short enough to end before the portrait's fist (about x = 158)
    const hint = v.touch ? "HOLD < > TO RUN" : "ARROWS RUN  SPACE JUMPS";
    drawText(ctx, hint, 6, 212, C.white, { outline: C.outline });
    if (v.saved.highFloor > 1) {
      drawText(ctx, `HIGHEST FLOOR ${v.saved.highFloor}`, X + 2, Y + H + 8, C.white, { outline: C.outline });
    }
  }
}
