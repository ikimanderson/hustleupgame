// Chiptune sound, synthesised with WebAudio. No audio files.
// The context is created on the first key press or tap (browsers require it).

export type Sfx =
  | "jump" | "coin" | "water" | "boost" | "life" | "hit" | "bump" | "slip" | "floor"
  | "checkpoint" | "tapout" | "respawn" | "finish" | "gameover" | "splash" | "door"
  | "count" | "go" | "select" | "confirm" | "pause";

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

// Original 8-bar loop in A minor: Am F C G, then a rising second half.
// Numbers are MIDI notes, 0 holds the previous note, -1 is a rest. 16 steps a bar.
const LEAD: number[][] = [
  [69, -1, 72, -1, 76, -1, 81, 0, 0, -1, 79, -1, 76, -1, 72, -1],
  [77, 0, 0, -1, 76, -1, 72, -1, 69, 0, 0, -1, 72, -1, 74, -1],
  [76, 0, 79, 0, 84, 0, 0, -1, 83, -1, 79, -1, 76, -1, 79, -1],
  [74, 0, 0, -1, 71, -1, 74, -1, 79, 0, 0, -1, 79, -1, 77, -1],
  [69, 72, 76, 81, -1, 81, 79, 76, 72, -1, 76, -1, 81, 0, 0, -1],
  [77, -1, 81, -1, 84, 0, 0, -1, 81, -1, 77, -1, 72, 0, 0, -1],
  [76, -1, 79, -1, 84, -1, 88, 0, 0, -1, 86, -1, 84, -1, 79, -1],
  [83, 0, 0, -1, 86, 0, 0, -1, 79, -1, 81, -1, 83, -1, 86, -1],
];
const ROOTS = [45, 41, 48, 43, 45, 41, 48, 43];
const BASS_PAT = [0, 0, 12, 0, 0, 12, 0, 7];

export class Audio {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private pulse: PeriodicWave | null = null;
  muted = false;
  private musicOn = false;
  private step = 0;
  private nextTime = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  stepDur = 60 / 140 / 4;

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.32;
        this.musicGain.connect(this.master);
        const len = this.ctx.sampleRate;
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        // 25% duty pulse: the classic chiptune lead
        const n = 32;
        const re = new Float32Array(n);
        const im = new Float32Array(n);
        for (let k = 1; k < n; k++) im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.25);
        this.pulse = this.ctx.createPeriodicWave(re, im);
      }
      if (this.ctx.state === "suspended") void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  private tone(type: OscillatorType | "pulse", f0: number, f1: number, t: number, dur: number, vol: number, dest?: AudioNode) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    if (type === "pulse" && this.pulse) o.setPeriodicWave(this.pulse);
    else o.type = type === "pulse" ? "square" : type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest ?? this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(t: number, dur: number, vol: number, hp = 800, dest?: AudioNode) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = hp;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest ?? this.master!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private seq(notes: number[], gap: number, type: OscillatorType | "pulse" = "square", vol = 0.12, len = gap * 1.2) {
    const t = this.ctx!.currentTime;
    notes.forEach((n, i) => {
      if (n > 0) this.tone(type, midi(n), midi(n), t + i * gap, len, vol);
    });
  }

  play(s: Sfx) {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    switch (s) {
      case "jump": this.tone("pulse", 260, 560, t, 0.11, 0.12); break;
      case "coin": this.tone("square", midi(83), midi(83), t, 0.05, 0.08); this.tone("square", midi(88), midi(88), t + 0.05, 0.14, 0.08); break;
      case "water": this.tone("sine", 380, 920, t, 0.16, 0.2); this.tone("sine", 600, 1200, t + 0.08, 0.1, 0.12); break;
      case "boost": this.seq([72, 76, 79, 84, 88], 0.045, "pulse", 0.1); break;
      case "life": this.seq([76, 79, 88, 84, 86, 91], 0.07, "square", 0.09); break;
      case "hit": this.hiss(t, 0.18, 0.3, 300); this.tone("square", 220, 70, t, 0.22, 0.12); break;
      case "bump": this.tone("triangle", 180, 110, t, 0.1, 0.25); break;
      case "slip": this.tone("sine", 900, 220, t, 0.3, 0.16); break;
      case "floor": this.tone("triangle", midi(96), midi(96), t, 0.07, 0.05); break;
      case "checkpoint": this.seq([72, 76, 79, 84, 79, 84], 0.08, "pulse", 0.11); break;
      case "tapout": this.seq([69, 67, 65, 64, 57], 0.13, "square", 0.1, 0.16); break;
      case "respawn": this.seq([60, 64, 67, 72], 0.06, "triangle", 0.25); break;
      case "finish": this.seq([72, 72, 72, 76, 79, 0, 76, 79, 84], 0.11, "pulse", 0.12, 0.14); break;
      case "gameover": this.seq([64, 60, 57, 52, 45], 0.22, "triangle", 0.3, 0.3); break;
      case "splash": this.hiss(t, 0.12, 0.18, 2500); break;
      case "door": this.hiss(t, 0.1, 0.22, 120); this.tone("square", 90, 60, t, 0.12, 0.1); break;
      case "count": this.tone("square", midi(69), midi(69), t, 0.14, 0.1); break;
      case "go": this.tone("square", midi(81), midi(81), t, 0.35, 0.12); break;
      case "select": this.tone("square", midi(79), midi(79), t, 0.04, 0.07); break;
      case "confirm": this.tone("square", midi(84), midi(84), t, 0.08, 0.08); break;
      case "pause": this.tone("triangle", midi(72), midi(64), t, 0.12, 0.2); break;
    }
  }

  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.08;
    this.timer = setInterval(() => this.schedule(), 25);
  }

  stopMusic() {
    this.musicOn = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    while (this.nextTime < ctx.currentTime + 0.12) {
      const bar = Math.floor(this.step / 16) % LEAD.length;
      const s = this.step % 16;
      const t = this.nextTime;
      const n = LEAD[bar][s];
      if (n > 0) {
        let len = 1;
        while (s + len < 16 && LEAD[bar][s + len] === 0) len++;
        this.tone("pulse", midi(n), midi(n), t, len * this.stepDur * 0.95, 0.09, this.musicGain);
      }
      if (s % 2 === 0) {
        const b = ROOTS[bar] + BASS_PAT[(s / 2) % 8];
        this.tone("triangle", midi(b), midi(b), t, this.stepDur * 1.8, 0.28, this.musicGain);
      }
      if (s % 4 === 0) this.tone("sine", 150, 45, t, 0.1, s % 8 === 0 ? 0.5 : 0.3, this.musicGain);
      if (s % 4 === 2 && this.noise) this.hiss(t, 0.04, 0.08, 6000, this.musicGain);
      this.nextTime += this.stepDur;
      this.step++;
    }
  }

  destroy() {
    this.stopMusic();
    try {
      void this.ctx?.close();
    } catch {
      /* already closed */
    }
    this.ctx = null;
  }
}
