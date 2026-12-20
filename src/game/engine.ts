import { Mode, zoneOf } from "./config";
import { Audio, Sfx } from "./audio";
import { Input } from "./input";
import { Boards, LETTERS, isBlocked, qualifies } from "./leaderboard";
import { fetchBoards, startClimb, submitScore } from "./scores";
import { Renderer, Scene, View } from "./render";
import { Recorder, STEP } from "./replay";
import { Saved, floorFor, loadSaved, recordFinish, recordFloor, saveSaved } from "./storage";
import { EventType, World, createWorld, stepWorld, warpTo } from "./world";

const SFX: Partial<Record<EventType, Sfx>> = {
  jump: "jump", coin: "coin", water: "water", boost: "boost", life: "life", hit: "hit", bump: "bump",
  slip: "slip", floor: "floor", checkpoint: "checkpoint", tapout: "tapout", respawn: "respawn",
  finish: "finish", gameover: "gameover", splash: "splash", door: "door", count: "count", go: "go",
};
const TEMPO = [140, 148, 158];

export type EngineOpts = {
  debug?: boolean;
  touch?: boolean;
  onMuted?: (m: boolean) => void;
  onScene?: (s: Scene) => void;
};

export class Engine {
  readonly input: Input;
  readonly audio = new Audio();
  readonly renderer: Renderer;
  scene: Scene = "title";
  world: World | null = null;
  menuIdx = 0;
  pauseIdx = 0;
  saved: Saved;
  newBest = false;
  /** This climb's best floor when the run started, to spot a new best floor. */
  private startFloor = 1;
  /** The shared top-ten boards as last fetched (null until loaded). */
  boards: Boards | null = null;
  boardsOffline = false;
  boardMode: Mode = "full";
  /** The entry just added, lit up on the board, and a line about it. */
  boardMark: string | null = null;
  boardNote: string | null = null;
  /** This run made the top ten and can still be signed. */
  topTen = false;
  /** Initials being entered for that run. */
  entry: {
    letters: string[];
    idx: number;
    note: string | null;
    saving: boolean;
    /** Signing at the end of a run, or while quitting one; and what goes on the board. */
    from: "end" | "quit";
    floor: number;
    time: number;
  } | null = null;
  private ticket: string | null = null;
  /** This run's controls, sent with its score so the server can replay the climb. */
  private rec = new Recorder();
  /** The server runs a newer version of the game; scores need a reload to save. */
  stale = false;
  private runId = 0;
  clock = 0;
  reduced = false;
  touch: boolean;
  private debug: boolean;
  private opts: EngineOpts;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private running = false;
  private mq: MediaQueryList | null = null;
  private taps: [number, number][] = [];

  constructor(canvas: HTMLCanvasElement, opts: EngineOpts = {}) {
    this.opts = opts;
    this.debug = !!opts.debug;
    this.touch = !!opts.touch;
    this.renderer = new Renderer(canvas);
    this.input = new Input(() => this.audio.unlock());
    this.saved = loadSaved();
    this.audio.setMuted(this.saved.muted);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.input.attach(window);
    this.mq = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;
    this.reduced = !!this.mq?.matches;
    this.mq?.addEventListener?.("change", this.onMotion);
    document.addEventListener("visibilitychange", this.onHide);
    window.addEventListener("blur", this.onHide);
    if (this.debug) (window as unknown as { __hustle?: Engine }).__hustle = this;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
    this.opts.onMuted?.(this.saved.muted);
    this.refreshBoards();
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.input.detach();
    this.mq?.removeEventListener?.("change", this.onMotion);
    document.removeEventListener("visibilitychange", this.onHide);
    window.removeEventListener("blur", this.onHide);
    this.audio.destroy();
  }

  private onMotion = () => {
    this.reduced = !!this.mq?.matches;
  };

  private onHide = () => {
    if (document.visibilityState === "hidden" || !document.hasFocus()) this.autoPause();
  };

  private autoPause() {
    const w = this.world;
    if (this.scene === "play" && w && (w.state === "play" || w.state === "countdown" || w.state === "tapped")) {
      this.setScene("pause");
      this.pauseIdx = 0;
      this.audio.stopMusic();
    }
  }

  private setScene(s: Scene) {
    this.scene = s;
    this.opts.onScene?.(s);
  }

  toggleMute() {
    const m = !this.saved.muted;
    this.saved = { ...this.saved, muted: m };
    saveSaved(this.saved);
    this.audio.setMuted(m);
    this.opts.onMuted?.(m);
  }

  newGame(mode: Mode) {
    this.world = createWorld(mode);
    this.newBest = false;
    this.startFloor = floorFor(this.saved, mode);
    // a signed ticket from the server lets this run go on the board if it's good enough
    const run = ++this.runId;
    this.ticket = null;
    this.rec = new Recorder();
    this.topTen = false;
    this.entry = null;
    void startClimb(mode).then((r) => {
      if (!r || run !== this.runId) return;
      if ("stale" in r) {
        this.stale = true;
        return;
      }
      this.ticket = r.ticket;
      this.boards = { ...(this.boards ?? { full: [], quick: [] }), [mode]: r.board };
      this.boardsOffline = false;
    });
    this.renderer.snap(this.world);
    this.audio.stopMusic();
    this.audio.stepDur = 60 / TEMPO[0] / 4;
    this.setScene("play");
  }

  /** A tap or click on the game screen, in game pixels. It picks a menu choice on the next update. */
  tap(x: number, y: number) {
    this.taps.push([x, y]);
  }

  /** The menu choice tapped since the last update, if any (older taps are dropped). */
  private takeTap() {
    let idx: number | null = null;
    for (const [x, y] of this.taps) idx = this.renderer.hitAt(x, y) ?? idx;
    this.taps.length = 0;
    return idx;
  }

  /** Keeps a changed record in memory and in the browser. */
  private keep(s: Saved) {
    if (s === this.saved) return;
    this.saved = s;
    saveSaved(s);
  }

  toTitle() {
    this.world = null;
    this.audio.stopMusic();
    this.setScene("title");
    this.refreshBoards();
  }

  private refreshBoards() {
    void fetchBoards().then((b) => {
      if (b) {
        this.boards = b;
        this.boardsOffline = false;
      } else if (!this.boards) this.boardsOffline = true;
    });
  }

  /** The top-ten screen, over the title backdrop. */
  private showBoard() {
    this.world = null;
    this.audio.stopMusic();
    this.setScene("board");
  }

  private openEntry(from: "end" | "quit", floor: number, time: number) {
    const start = this.saved.initials ?? "AAA";
    this.entry = { letters: start.split(""), idx: 0, note: null, saving: false, from, floor, time };
    this.setScene("initials");
  }

  /** A run in progress that's good enough for the board as it stands. */
  private quitQualifies(w: World) {
    return !w.warped && !!this.ticket && !!this.boards && qualifies(this.boards[w.mode], w.maxFloor, w.time);
  }

  private sendEntry() {
    const en = this.entry;
    const w = this.world;
    if (!en || !w || !this.ticket) return;
    const initials = en.letters.join("");
    if (isBlocked(initials)) {
      en.note = "PICK OTHER LETTERS";
      en.idx = 0;
      this.audio.play("bump");
      return;
    }
    en.saving = true;
    en.note = "SAVING...";
    const mode = w.mode;
    const run = this.runId;
    void submitScore(this.ticket, initials, en.floor, en.time, this.rec.encode()).then((r) => {
      if (run !== this.runId || this.scene !== "initials") return;
      this.topTen = false;
      this.entry = null;
      this.ticket = null;
      this.boardMode = mode;
      if (r.ok) {
        this.boards = { ...(this.boards ?? { full: [], quick: [] }), [mode]: r.board };
        this.boardMark = r.rank === null ? null : r.id;
        this.boardNote = r.rank === null ? "BUMPED BY A BETTER CLIMB" : `YOU'RE NUMBER ${r.rank + 1}!`;
        this.keep({ ...this.saved, initials });
        this.audio.play("checkpoint");
      } else {
        this.boardMark = null;
        this.boardNote =
          r.error === "offline" ? "BOARD OFFLINE: NOT SAVED"
          : r.error === "old-version" ? "GAME UPDATED: RELOAD PAGE"
          : "COULDN'T SAVE THIS ONE";
        if (r.error === "old-version") this.stale = true;
      }
      this.showBoard();
    });
  }

  view(): View {
    return {
      scene: this.scene,
      world: this.world,
      mode: this.world?.mode ?? (this.menuIdx === 1 ? "quick" : "full"),
      menuIdx: this.menuIdx,
      pauseIdx: this.pauseIdx,
      saved: this.saved,
      newBest: this.newBest,
      newBestFloor: !!this.world && !this.world.warped && this.world.maxFloor > this.startFloor,
      boards: this.boards,
      boardsOffline: this.boardsOffline,
      boardMode: this.boardMode,
      boardMark: this.boardMark,
      boardNote: this.boardNote,
      topTen: this.topTen,
      stale: this.stale,
      entry: this.entry,
      clock: this.clock,
      reduced: this.reduced,
      touch: this.touch,
    };
  }

  private loop = (now: number) => {
    if (!this.running) return;
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    this.acc += dt;
    let n = 0;
    while (this.acc >= STEP && n < 5) {
      this.update(STEP);
      this.acc -= STEP;
      n++;
    }
    if (n === 5) this.acc = 0;
    this.renderer.draw(this.view());
    this.raf = requestAnimationFrame(this.loop);
  };

  private update(dt: number) {
    const I = this.input;
    I.pollPad();
    this.clock += dt;
    if (I.was("mute")) this.toggleMute();
    // A tap on a menu choice picks it outright; elsewhere taps do nothing
    const tapped = this.takeTap();

    if (this.scene === "title") {
      // full climb, quick climb, top ten
      if (I.was("up") || I.was("left")) {
        this.menuIdx = (this.menuIdx + 2) % 3;
        this.audio.play("select");
      }
      if (I.was("down") || I.was("right")) {
        this.menuIdx = (this.menuIdx + 1) % 3;
        this.audio.play("select");
      }
      if (tapped !== null) this.menuIdx = tapped;
      if (I.was("confirm") || tapped !== null) {
        this.audio.play("confirm");
        if (this.menuIdx === 2) {
          this.boardMode = "full";
          this.boardMark = null;
          this.boardNote = null;
          this.refreshBoards();
          this.showBoard();
        } else this.newGame(this.menuIdx === 0 ? "full" : "quick");
      }
    } else if (this.scene === "board") {
      if (I.was("left") || I.was("right") || I.was("up") || I.was("down") || tapped === 0) {
        this.boardMode = this.boardMode === "full" ? "quick" : "full";
        this.audio.play("select");
      }
      if (I.was("confirm") || I.was("pause")) {
        this.audio.play("confirm");
        this.toTitle();
      }
    } else if (this.scene === "initials") {
      const en = this.entry;
      if (en && !en.saving) {
        if (I.was("pause")) {
          if (en.from === "quit") this.toTitle(); // skip it and finish quitting
          else {
            // back to the end-of-run panel; the run can still be signed from there
            this.entry = null;
            this.setScene("play");
          }
        } else {
          if (tapped !== null) en.idx = tapped;
          // left and right work on a phone's pad; up and down work on a keyboard too
          const step = I.was("right") || I.was("up") ? 1 : I.was("left") || I.was("down") ? -1 : 0;
          if (step && en.idx < 3) {
            const i = LETTERS.indexOf(en.letters[en.idx]);
            en.letters[en.idx] = LETTERS[(i + step + LETTERS.length) % LETTERS.length];
            en.note = null;
            this.audio.play("select");
          }
          if (I.was("confirm") || tapped === 3) {
            if (en.idx === 3) this.sendEntry();
            else if (tapped === null) {
              en.idx++;
              this.audio.play("select");
            }
          }
        }
      }
    } else if (this.scene === "pause") {
      // left and right move too, since a phone's on-screen pad has no up or down
      if (I.was("up") || I.was("left")) {
        this.pauseIdx = (this.pauseIdx + 2) % 3;
        this.audio.play("select");
      }
      if (I.was("down") || I.was("right")) {
        this.pauseIdx = (this.pauseIdx + 1) % 3;
        this.audio.play("select");
      }
      if (tapped !== null) this.pauseIdx = tapped;
      const chosen = I.was("confirm") || tapped !== null;
      if (I.was("pause") || (chosen && this.pauseIdx === 0)) {
        this.setScene("play");
        if (this.world?.state !== "countdown") this.audio.startMusic();
      } else if (chosen && this.pauseIdx === 1) this.newGame(this.world!.mode);
      else if (chosen && this.pauseIdx === 2) {
        // quitting a run that's good enough still offers its spot on the board
        const w = this.world!;
        if (this.quitQualifies(w)) this.openEntry("quit", w.maxFloor, w.time);
        else this.toTitle();
      }
    } else if (this.world) {
      const w = this.world;
      const done = w.state === "finished" || w.state === "over";
      if (I.was("pause")) {
        if (done) this.toTitle();
        else {
          this.setScene("pause");
          this.pauseIdx = 0;
          this.audio.stopMusic();
          this.audio.play("pause");
        }
        I.consume();
        this.renderer.update(dt, this.world);
        return;
      }
      if (done && w.stateT > 1.6 && I.was("confirm")) {
        if (this.topTen && w.result) this.openEntry("end", w.result.floor, w.result.time);
        else this.newGame(w.mode);
        I.consume();
        return;
      }
      if (this.debug && (I.was("warp") || I.was("top"))) {
        warpTo(w, I.was("top") ? w.goal - 1 : w.floor + 5);
        this.renderer.snap(w);
      }
      const inp = { left: I.held("left"), right: I.held("right"), jumpHeld: I.held("jump"), jumpPressed: I.was("jump") };
      // every step up to the run's end is recorded; the server replays exactly these
      if (!w.result) this.rec.add(inp);
      stepWorld(w, inp, dt);
      for (const e of w.events) {
        this.renderer.onEvent(e, w, this.reduced);
        const s = SFX[e.t];
        if (s) this.audio.play(s);
        if (e.t === "go") this.audio.startMusic();
        if (e.t === "floor") this.audio.stepDur = 60 / TEMPO[zoneOf(w.floor, w.goal)] / 4;
        // saved on every new floor, so a restart, reload or closed tab never loses it
        if (e.t === "floor" && !w.warped) this.keep(recordFloor(this.saved, w.mode, w.maxFloor));
        if (e.t === "finish" && w.result && !w.warped) {
          const r = recordFinish(this.saved, w.mode, w.result.time);
          this.newBest = r.newBest;
          this.keep(recordFloor(r.saved, w.mode, w.goal));
          this.audio.stopMusic();
        }
        // a run that ends good enough for the top ten gets offered a spot
        if ((e.t === "finish" || e.t === "gameover") && w.result && !w.warped && this.ticket && this.boards) {
          this.topTen = qualifies(this.boards[w.mode], w.result.floor, w.result.time);
        }
        if (e.t === "gameover" || e.t === "tapout") this.audio.stopMusic();
        if (e.t === "respawn") this.audio.startMusic();
        if (e.t === "finish") this.audio.stopMusic();
      }
      w.events.length = 0;
    }
    this.renderer.update(dt, this.world);
    I.consume();
  }
}
