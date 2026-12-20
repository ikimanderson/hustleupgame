// Keyboard, gamepad and on-screen buttons merged into one set of actions.

export type Action = "left" | "right" | "up" | "down" | "jump" | "confirm" | "pause" | "mute" | "warp" | "top";

const KEYS: Record<string, Action[]> = {
  ArrowLeft: ["left"],
  KeyA: ["left"],
  ArrowRight: ["right"],
  KeyD: ["right"],
  ArrowUp: ["up", "jump"],
  KeyW: ["up", "jump"],
  ArrowDown: ["down"],
  KeyS: ["down"],
  Space: ["jump", "confirm"],
  KeyZ: ["jump", "confirm"],
  KeyK: ["jump", "confirm"],
  Enter: ["confirm"],
  KeyP: ["pause"],
  Escape: ["pause"],
  KeyM: ["mute"],
  BracketRight: ["warp"],
  Backslash: ["top"],
};

const PAD: [number, Action[]][] = [
  [14, ["left"]],
  [15, ["right"]],
  [12, ["up"]],
  [13, ["down"]],
  [0, ["jump", "confirm"]],
  [1, ["jump", "confirm"]],
  [9, ["pause"]],
];

export class Input {
  private keys = new Set<Action>();
  private pad = new Set<Action>();
  private touch = new Set<Action>();
  private pressed = new Set<Action>();
  private onGesture: () => void;
  private target: Window | null = null;

  constructor(onGesture: () => void) {
    this.onGesture = onGesture;
  }

  private down = (e: KeyboardEvent) => {
    const acts = KEYS[e.code];
    if (!acts) return;
    const el = e.target as HTMLElement | null;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    if (el && el.tagName === "BUTTON" && (e.code === "Space" || e.code === "Enter")) return;
    e.preventDefault();
    this.onGesture();
    for (const a of acts) {
      if (!e.repeat) this.pressed.add(a);
      this.keys.add(a);
    }
  };
  private up = (e: KeyboardEvent) => {
    const acts = KEYS[e.code];
    if (acts) for (const a of acts) this.keys.delete(a);
  };
  private blur = () => {
    this.keys.clear();
    this.touch.clear();
  };

  attach(w: Window) {
    this.target = w;
    w.addEventListener("keydown", this.down);
    w.addEventListener("keyup", this.up);
    w.addEventListener("blur", this.blur);
  }

  detach() {
    const w = this.target;
    if (!w) return;
    w.removeEventListener("keydown", this.down);
    w.removeEventListener("keyup", this.up);
    w.removeEventListener("blur", this.blur);
  }

  /** On-screen buttons call this on pointer down/up. */
  setVirtual(a: Action, on: boolean) {
    if (on) {
      this.onGesture();
      if (!this.touch.has(a)) this.pressed.add(a);
      this.touch.add(a);
      if (a === "jump") this.pressed.add("confirm");
      if (a === "pause") this.touch.delete(a);
    } else this.touch.delete(a);
  }

  pollPad() {
    const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
    const now = new Set<Action>();
    for (const gp of pads) {
      if (!gp) continue;
      for (const [b, acts] of PAD) if (gp.buttons[b]?.pressed) acts.forEach((a) => now.add(a));
      const ax = gp.axes[0] ?? 0;
      const ay = gp.axes[1] ?? 0;
      if (ax < -0.4) now.add("left");
      if (ax > 0.4) now.add("right");
      if (ay < -0.6) now.add("up");
      if (ay > 0.6) now.add("down");
    }
    for (const a of now) if (!this.pad.has(a)) this.pressed.add(a);
    if (now.size && !this.pad.size) this.onGesture();
    this.pad = now;
  }

  held(a: Action) {
    return this.keys.has(a) || this.pad.has(a) || this.touch.has(a);
  }

  was(a: Action) {
    return this.pressed.has(a);
  }

  /** Call after a fixed update has read the edge-triggered presses. */
  consume() {
    this.pressed.clear();
  }

  clear() {
    this.keys.clear();
    this.touch.clear();
    this.pad.clear();
    this.pressed.clear();
  }
}
