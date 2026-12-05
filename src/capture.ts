// Demo-video recorder (development only; open /capture.html on the dev
// server). Each clip is a window of a real fight between two computer
// puppets, simulated from the first frame with fixed seeds, so the video
// shows exactly what the game does. Frames are drawn by the game's own
// renderer with the HUD and captions on top, saved as JPEGs, and the
// soundtrack is rendered offline; ffmpeg joins them afterwards.
import { Brain, type Profile, rng } from "./ai";
import { Sound } from "./audio";
import { type Character, HERO, LADDER } from "./cast";
import { type Buttons, DT, Fight, type FightEvent, NO_BUTTONS, ROUNDS_TO_WIN, scaleOf, WORLD } from "./fight";
import { Renderer } from "./render";

const W = 1920, H = 1080, FPS = 30, STEPS = 2; // 60 Hz fight, 30 fps video
const CREAM = "#f3e2c2", GOLD = "#ffcf8a";
const URL_TEXT = "opengame.io/g/cmjvttv53y";

/** A sharper player than the default hero bot, standing in for a skilled human. */
const SKILLED: Profile = { reaction: 7, aggression: 0.65, guard: 0.7, jump: 0.25, heavy: 0.4, lamp: "swing", mistakes: 0.02 };

type Caption = { at: number; until: number; text: string };
type Clip = {
  file: string;
  left: Character;
  right: Character;
  card?: "title" | "end";
  label?: string;
  versus?: boolean;
  /** Scripted left-puppet buttons by time (seconds into the clip), instead of a bot. */
  script?: (t: number, f: Fight) => Buttons;
  seed?: number;
  pick?: "busiest" | "finish"; // which window of the fight to show
  seconds: number;
  captions: Caption[];
};

const CLIPS: Clip[] = [
  { file: "01-title", left: HERO, right: LADDER[0], card: "title", seconds: 4, captions: [] },
  {
    file: "02-grow", left: HERO, right: LADDER[0], label: "The lamp", seconds: 7.5,
    script: (t, f) => {
      const me = f.fighters[0], o = f.fighters[1];
      const dist = Math.abs(o.x - me.x);
      const b = { ...NO_BUTTONS };
      if (t > 0.6 && t < 2.2) b.grow = true; // grow in place, so the change in size is clear
      if (t >= 2.2 && t < 3.0) b.grow = false; // shrink back
      if (t >= 3.0) {
        b.grow = true;
        if (dist > 1.55 * 1.84 * scaleOf(me) + 0.9 * scaleOf(me) && t < 6.4) b.right = true;
        else if (t > 4 && t < 6.6 && Math.floor(t * 10) % 12 === 0) b.heavy = true;
      }
      return b;
    },
    captions: [
      { at: 0.4, until: 3.0, text: "Lean back toward the lamp and your shadow grows." },
      { at: 3.2, until: 7.3, text: "Longer reach, heavier blows. But slower, and easier to hit." },
    ],
  },
  { file: "03-juggler", left: HERO, right: LADDER[1], label: "2 of 5 · The Juggler", seed: 11, pick: "busiest", seconds: 8, captions: [{ at: 0.3, until: 7.7, text: "Stay small and quick, or grow to strike." }] },
  { file: "04-djinn", left: HERO, right: LADDER[3], label: "4 of 5 · The Djinn", seed: 23, pick: "busiest", seconds: 8, captions: [{ at: 0.3, until: 7.7, text: "Five opponents, each with their own way of fighting." }] },
  { file: "05-dragon", left: HERO, right: LADDER[4], label: "5 of 5 · The Dragon", seed: 0, pick: "finish", seconds: 9, captions: [{ at: 0.3, until: 5, text: "Up to the biggest shadow of all." }] },
  { file: "06-versus", left: LADDER[2], right: LADDER[1], label: "Versus", versus: true, seed: 5, pick: "busiest", seconds: 7, captions: [{ at: 0.3, until: 6.7, text: "Or two players on one keyboard." }] },
  { file: "07-end", left: HERO, right: LADDER[4], card: "end", seconds: 6, captions: [] },
];

// ---------------------------------------------------------------- planning

type Plan = { seedA: number; seedB: number; from: number; to: number; total: number };

function brains(c: Clip, seedA: number, seedB: number): [Brain | null, Brain] {
  return [c.script ? null : new Brain(c.versus ? c.left.ai : SKILLED, rng(seedA)), new Brain(c.right.ai, rng(seedB))];
}

/** Simulates a whole fight and returns its hit times and how it ended. */
function simulate(c: Clip, seedA: number, seedB: number) {
  const f = new Fight();
  const [a, b] = brains(c, seedA, seedB);
  const hits: number[] = [];
  let step = 0;
  while (f.winner === null && step < 60 * 60 * 6) {
    f.step([a ? a.think(f, 0) : NO_BUTTONS, b.think(f, 1)]);
    for (const e of f.events) if (e.type === "hit" || e.type === "block") hits.push(step);
    step++;
  }
  return { hits, end: step, winner: f.winner };
}

function planClip(c: Clip): Plan {
  const steps = Math.round(c.seconds * 60);
  if (c.card || c.script) return { seedA: 1, seedB: 1, from: 0, to: steps, total: steps };
  for (let s = c.seed ?? 1; s < (c.seed ?? 1) + 400; s++) {
    const r = simulate(c, s * 31 + 7, s * 97 + 3);
    if (r.winner !== 0) continue; // the left puppet (the player) should win
    if (c.pick === "finish") {
      // The last seconds of the match, ending a little after the final knock-down.
      const to = r.end + 50;
      return { seedA: s * 31 + 7, seedB: s * 97 + 3, from: to - steps, to, total: to };
    }
    // The busiest window that does not cross a round break.
    let best = -1, from = 0;
    for (let start = 150; start + steps < r.end - 30; start += 15) {
      const n = r.hits.filter((h) => h >= start && h < start + steps).length;
      if (n > best) {
        best = n;
        from = start;
      }
    }
    if (best >= 4) return { seedA: s * 31 + 7, seedB: s * 97 + 3, from, to: from + steps, total: from + steps };
  }
  throw new Error(`${c.file}: no good fight found`);
}

// ---------------------------------------------------------------- drawing

const out = document.getElementById("out") as HTMLCanvasElement;
const g = out.getContext("2d")!;
const glCanvas = document.createElement("canvas");
const renderer = new Renderer(glCanvas);
renderer.renderer.setPixelRatio(1);
renderer.resize(W, H);
const sound = new Sound();
const logBox = document.getElementById("log")!;
const log = (s: string) => (logBox.textContent = `${s}\n${logBox.textContent}`.slice(0, 2000));

function text(s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "center", alpha = 1) {
  g.save();
  g.globalAlpha = Math.max(0, Math.min(1, alpha));
  g.font = `${size}px Georgia, "Times New Roman", serif`;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.shadowColor = "rgba(0,0,0,0.85)";
  g.shadowBlur = size * 0.35;
  g.fillStyle = color;
  g.fillText(s, x, y);
  g.restore();
}

function hud(f: Fight, c: Clip) {
  const bw = 640, top = 40;
  f.fighters.forEach((p, i) => {
    const x = i === 0 ? 60 : W - 60 - bw;
    text(i === 0 ? c.left.name : c.right.name, i === 0 ? x : x + bw, top + 16, 34, CREAM, i === 0 ? "left" : "right");
    g.fillStyle = "rgba(26,20,38,0.85)";
    g.fillRect(x, top + 44, bw, 26);
    const w = (bw * p.hp) / 100;
    const grad = g.createLinearGradient(0, top + 44, 0, top + 70);
    grad.addColorStop(0, "#f0c070");
    grad.addColorStop(1, "#c8742a");
    g.fillStyle = grad;
    g.fillRect(i === 0 ? x : x + bw - w, top + 44, w, 26);
    g.strokeStyle = "#d8a24a";
    g.lineWidth = 3;
    g.strokeRect(x, top + 44, bw, 26);
    for (let k = 0; k < ROUNDS_TO_WIN; k++) {
      const px = i === 0 ? x + 14 + k * 30 : x + bw - 14 - k * 30;
      g.beginPath();
      g.arc(px, top + 94, 10, 0, Math.PI * 2);
      g.fillStyle = k < p.wins ? GOLD : "transparent";
      g.fill();
      g.strokeStyle = "#d8a24a";
      g.stroke();
    }
  });
  text(String(Math.ceil(f.timer)), W / 2, top + 50, 64, CREAM);
}

let banner = { text: "", sub: "", at: -99 };

function compose(c: Clip, f: Fight, t: number) {
  g.drawImage(glCanvas, 0, 0, W, H);
  const fade = (d: number, len = 0.7) => Math.min(1, Math.max(0, (t - d) / len));
  if (c.card) {
    g.fillStyle = `rgba(12,10,18,${c.card === "end" ? 0.66 : 0.42})`;
    g.fillRect(0, 0, W, H);
  }
  if (c.card === "title") {
    text("Perde", W / 2, H / 2 - 80, 190, CREAM, "center", fade(0.3, 0.8));
    text("A duel of shadow puppets", W / 2, H / 2 + 70, 54, CREAM, "center", fade(1.1, 0.8));
  } else if (c.card === "end") {
    text("Perde", W / 2, H / 2 - 200, 130, CREAM, "center", fade(0.2));
    text("5 opponents · two-player versus · Easy mode · 7 achievements", W / 2, H / 2 - 70, 40, CREAM, "center", fade(0.8));
    text("Plays in your browser. Free, no install.", W / 2, H / 2 - 10, 40, CREAM, "center", fade(1.2));
    text(URL_TEXT, W / 2, H / 2 + 95, 58, GOLD, "center", fade(1.8));
    text("#opengamejam", W / 2, H / 2 + 175, 40, CREAM, "center", fade(2.2));
  } else {
    hud(f, c);
    if (c.label) text(c.label, 60, H - 60, 34, CREAM, "left", 0.85);
    for (const cap of c.captions) {
      if (t < cap.at || t > cap.until) continue;
      text(cap.text, W / 2, 250, 58, CREAM, "center", Math.min(1, (t - cap.at) / 0.35, (cap.until - t) / 0.35));
    }
    const since = t - banner.at;
    if (since >= 0 && since < 2) {
      const a = Math.min(1, since / 0.15, (2 - since) / 0.3);
      text(banner.text, W / 2, H / 2 - 40, 96, "#fff4dc", "center", a);
      if (banner.sub) text(banner.sub, W / 2, H / 2 + 40, 40, CREAM, "center", a);
    }
  }
  const total = c.seconds;
  const edge = Math.min(1, t / 0.3, (total - t) / 0.3);
  if (edge < 1) {
    g.fillStyle = `rgba(0,0,0,${1 - Math.max(0, edge)})`;
    g.fillRect(0, 0, W, H);
  }
}

function react(events: FightEvent[], c: Clip, f: Fight, t: number, audible: boolean) {
  for (const e of events) {
    if (e.type === "hit") {
      if (audible) sound.hit(e.power);
      renderer.burst(e.x, e.y, e.power, false);
      renderer.hurt(1 - e.by);
      if (e.ko && audible) sound.ko();
    } else if (e.type === "block") {
      if (audible) sound.block();
      renderer.burst(e.x, e.y, 4, true);
    } else if (e.type === "whiff" && audible) sound.whiff();
    else if (e.type === "jump" && audible) sound.jump();
    else if (e.type === "round") {
      const who = e.winner === null ? "" : e.winner === 0 ? c.left.name : c.right.name;
      const ko = f.fighters.some((p) => p.hp <= 0);
      banner = { text: e.winner === null ? "Draw" : ko ? "Knocked down!" : "Time!", sub: who ? `${who} takes the round` : "", at: t };
    } else if (e.type === "match" && audible) sound.win();
  }
}

// ---------------------------------------------------------------- offline render

const post = (name: string, body: Blob) => fetch(`/__capture?name=${name}`, { method: "POST", body });
const jpeg = () => new Promise<Blob>((r) => out.toBlob((b) => r(b!), "image/jpeg", 0.93));

function wav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels, n = buf.length, bytes = 44 + n * ch * 2;
  const v = new DataView(new ArrayBuffer(bytes));
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, bytes - 8, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * ch * 2, true);
  v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) {
    const x = Math.max(-1, Math.min(1, data[c][i]));
    v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([v.buffer], { type: "audio/wav" });
}

const lampAt = (t: number) => ({ x: WORLD.w / 2 + Math.sin(t * 0.55) * 3.2, y: 12.8 + Math.cos(t * 1.1) * 0.25, z: 13 });

async function renderAll(only?: string[]) {
  const clips = CLIPS.filter((c) => !only || only.includes(c.file));
  const plans = clips.map(planClip);
  const seconds = clips.reduce((a, c) => a + c.seconds, 0);
  log(`rendering ${clips.length} clips, ${seconds.toFixed(1)} s`);
  const actx = new OfflineAudioContext(2, Math.ceil((seconds + 1) * 48000), 48000);
  let clock = 0;
  sound.clock = () => clock;
  sound.start(actx);
  let index = 0, start = 0;
  for (let k = 0; k < clips.length; k++) {
    const c = clips[k], p = plans[k];
    renderer.setCast(c.left, c.right);
    const f = new Fight();
    const [a, b] = brains(c, p.seedA, p.seedB);
    banner = { text: "", sub: "", at: -99 };
    if (c.card || c.script) f.intro = c.card ? 1e9 : 0;
    // Fast-forward to the start of the window (no drawing, no sound).
    for (let s = 0; s < p.from; s++) {
      f.step([a ? a.think(f, 0) : NO_BUTTONS, b.think(f, 1)]);
      react(f.events, c, f, -99, false);
    }
    const frames = Math.round(c.seconds * FPS);
    for (let fr = 0; fr < frames; fr++) {
      const t = fr / FPS;
      for (let s = 0; s < STEPS; s++) {
        clock = start + t + s * DT;
        const left = c.script ? c.script(t + s * DT, f) : a!.think(f, 0);
        const right = c.script ? NO_BUTTONS : b.think(f, 1);
        f.step([left, right]);
        react(f.events, c, f, t + s * DT, true);
      }
      clock = start + t;
      const low = Math.min(f.fighters[0].hp, f.fighters[1].hp);
      sound.intensity = c.card ? 0 : 0.3 + 0.7 * (1 - low / 100);
      sound.tick();
      renderer.draw(f, lampAt(start + t), start + t, 1 / FPS);
      compose(c, f, t);
      await post(`frame-${String(index).padStart(5, "0")}.jpg`, await jpeg());
      index++;
    }
    start += c.seconds;
    log(`${c.file}: ${frames} frames (fight steps ${p.from}..${p.to})`);
  }
  const audio = await actx.startRendering();
  await post("sound.wav", wav(audio));
  log(`done: ${index} frames + sound.wav`);
  document.title = "capture done";
}

function dryRun(): string[] {
  return CLIPS.map((c) => {
    const p = planClip(c);
    return `${c.file}: seeds ${p.seedA}/${p.seedB}, steps ${p.from}..${p.to}`;
  });
}

(window as unknown as { __cap: unknown }).__cap = { dryRun, renderAll };
document.getElementById("go")!.addEventListener("click", () => void renderAll());

// Idle preview: the title card.
const idle = new Fight();
idle.intro = 1e9;
renderer.setCast(HERO, LADDER[0]);
renderer.draw(idle, lampAt(0), 0, 0);
compose(CLIPS[0], idle, 3);
