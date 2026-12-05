// All sound is synthesised with WebAudio: no audio files, so every note is ours.
// The music is a low drone, a hand-drum rhythm that quickens while the
// puppets fight, and sparse plucked notes from the Hicaz scale.

// D Hicaz: D Eb F# G A Bb C D (as frequencies, two octaves)
const HICAZ = [293.66, 311.13, 369.99, 392.0, 440.0, 466.16, 523.25, 587.33, 622.25, 739.99, 783.99];

const MUSIC_LEVEL = 0.35;

export class Sound {
  private ctx: BaseAudioContext | null = null;
  /** Overrides the audio clock (the demo recorder renders sound offline). */
  clock: (() => number) | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private sfx: GainNode | null = null;
  private nextNote = 0;
  private nextBeat = 0;
  private beat = 0;
  /** 0: menu (no drum) .. 1: a close, hard fight (faster, fuller drum). */
  intensity = 0;
  /** The player's two switches: the music (drone and melody) and the sound effects. */
  musicOn = true;
  sfxOn = true;
  /** Muted by the OpenGame page's own sound button. */
  private hostMuted = false;

  /** Audio can only start after a user gesture; call this from one. */
  start(offline?: BaseAudioContext) {
    if (this.ctx) {
      if (this.ctx instanceof AudioContext && this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const ctx = offline ?? new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.hostMuted ? 0 : 0.8;
    this.master.connect(ctx.destination);
    this.music = ctx.createGain();
    this.music.gain.value = this.musicOn ? MUSIC_LEVEL : 0;
    this.music.connect(this.master);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.sfxOn ? 1 : 0;
    this.sfx.connect(this.master);
    this.startDrone();
  }

  private now(): number {
    return this.clock ? this.clock() : this.ctx!.currentTime;
  }

  setMusic(on: boolean) {
    this.musicOn = on;
    this.applyGain();
  }

  setSfx(on: boolean) {
    this.sfxOn = on;
    this.applyGain();
  }

  setHostMuted(m: boolean) {
    this.hostMuted = m;
    this.applyGain();
  }

  /** Stops all sound while the game is paused (tab hidden or page asked). */
  setPaused(p: boolean) {
    if (!(this.ctx instanceof AudioContext)) return;
    void (p ? this.ctx.suspend() : this.ctx.resume());
  }

  private applyGain() {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.music || !this.sfx) return;
    this.master.gain.setTargetAtTime(this.hostMuted ? 0 : 0.8, this.now(), 0.05);
    this.music.gain.setTargetAtTime(this.musicOn ? MUSIC_LEVEL : 0, this.now(), 0.08);
    this.sfx.gain.setTargetAtTime(this.sfxOn ? 1 : 0, this.now(), 0.03);
  }

  /** Call every frame: schedules the drum and the sparse melody. */
  tick() {
    const ctx = this.ctx;
    if (!ctx || !this.music) return;
    const now = this.now();
    if (this.intensity > 0 && now >= this.nextBeat - 0.05) {
      // An eight-step hand-drum cycle: D = deep centre stroke, t = rim, . = rest.
      const cycle = "D.tDt.t.";
      const step = cycle[this.beat % 8];
      const at = Math.max(now, this.nextBeat);
      if (step === "D") this.drum(at, 92, 0.5);
      else if (step === "t") this.rim(at, 0.16 + 0.1 * this.intensity);
      else if (this.intensity > 0.6 && this.beat % 2) this.rim(at, 0.07);
      this.beat++;
      const bpm = 150 + 60 * this.intensity;
      this.nextBeat = at + 60 / bpm / 2;
    } else if (this.intensity === 0) this.nextBeat = now;
    if (now < this.nextNote) return;
    const f = HICAZ[Math.floor(Math.random() * HICAZ.length)];
    this.pluck(f, 0.22, this.music);
    if (Math.random() < 0.35) this.pluck(f / 2, 0.12, this.music, 0.18);
    this.nextNote = now + (this.intensity > 0 ? 0.6 + Math.random() * 1.2 : 1.2 + Math.random() * 2.4);
  }

  jump() { this.blip(420, 760, 0.09, "triangle", 0.1); }
  land() { this.noise(0.06, 900, 0.08); }
  /** A leather puppet striking: a slap and a low thump, heavier for big hits. */
  hit(power: number) {
    const p = Math.min(1, power / 18);
    this.noise(0.08 + 0.1 * p, 1800 + 2500 * p, 0.22 + 0.2 * p);
    this.blip(180 - 60 * p, 50, 0.18 + 0.12 * p, "sine", 0.35 + 0.25 * p);
  }
  /** A strike on a guard: a dry wooden clack. */
  block() {
    this.blip(900, 600, 0.05, "square", 0.06);
    this.noise(0.05, 3500, 0.12);
  }
  whiff() { this.noise(0.12, 1400, 0.05); }
  /** A gong for a knock-out. */
  ko() {
    if (!this.ctx) return;
    for (const [f, v] of [[98, 0.35], [147, 0.18], [233, 0.1]] as const) this.bell(f, v, 2.6);
  }
  /** A small bell at the start of each round. */
  round() {
    this.bell(1046.5, 0.12, 1.2);
    this.bell(1568, 0.06, 0.9);
  }
  win() {
    if (!this.ctx || !this.master) return;
    [0, 2, 4, 7].forEach((n, i) => this.pluck(HICAZ[n] * 2, 0.25, this.sfx!, i * 0.11));
  }
  lose() {
    if (!this.ctx || !this.master) return;
    [7, 5, 2, 1].forEach((n, i) => this.pluck(HICAZ[n], 0.22, this.sfx!, i * 0.18));
  }
  /** Heavy cloth sliding on its rail. */
  curtain() { this.noise(0.55, 700, 0.12); }

  private drum(t: number, freq: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(freq * 1.6, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(this.music!);
    o.start(t);
    o.stop(t + 0.4);
  }

  private rim(t: number, vol: number) {
    const ctx = this.ctx!;
    const len = Math.ceil(ctx.sampleRate * 0.06);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 2600;
    f.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.value = vol * 2.2;
    src.connect(f).connect(g).connect(this.music!);
    src.start(t);
  }

  private bell(freq: number, vol: number, dur: number) {
    const ctx = this.ctx;
    if (!ctx || !this.sfx) return;
    const t = this.now();
    for (const [mult, v] of [[1, 1], [2.76, 0.4], [5.4, 0.2]]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * v, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur / mult ** 0.3);
      o.connect(g).connect(this.sfx!);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  private startDrone() {
    const ctx = this.ctx!;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 520;
    filter.connect(this.music!);
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
    for (const [f, type, g] of [[73.42, "triangle", 0.16], [110.0, "sine", 0.08], [146.83, "sine", 0.05]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = (Math.random() - 0.5) * 8;
      const gain = ctx.createGain();
      gain.gain.value = g;
      o.connect(gain).connect(filter);
      o.start();
    }
  }

  /** A plucked-string note: bright attack, fast decay. */
  private pluck(freq: number, vol: number, out: AudioNode, delay = 0) {
    const ctx = this.ctx!;
    const t = this.now() + delay;
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(freq * 6, t);
    f.frequency.exponentialRampToValueAtTime(freq * 1.2, t + 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o.connect(f).connect(g).connect(out);
    o.start(t);
    o.stop(t + 1.7);
  }

  private blip(from: number, to: number, dur: number, type: OscillatorType, vol: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = this.now();
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfx!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, cutoff: number, vol: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = this.now();
    const len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.sfx!);
    src.start(t);
  }
}
