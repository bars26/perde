import { og } from "@opengamehq/sdk";
import { ACHIEVEMENTS } from "./achievements";
import { Brain, rng } from "./ai";
import { type Character, HERO, LADDER } from "./cast";
import { type Buttons, DT, Fight, NO_BUTTONS, ROUNDS_TO_WIN, WORLD } from "./fight";
import { Renderer } from "./render";
import { Sound } from "./audio";
import { merge, PadEdges, readPad } from "./pad";
import { loadSave, recordArcadeWin, type Save, writeSave } from "./save";

export const TITLE = "Perde";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const hud = document.getElementById("hud") as HTMLDivElement;
const banner = document.getElementById("banner") as HTMLDivElement;
const menu = document.getElementById("menu") as HTMLDivElement;
const curtains = document.getElementById("curtains") as HTMLDivElement;
const audioBox = document.getElementById("audio") as HTMLDivElement;
const renderer = new Renderer(canvas);
const sound = new Sound();

let save: Save = loadSave();
sound.musicOn = save.music;
sound.sfxOn = save.sfx;

type Mode = "menu" | "fight" | "result";
type Kind = "arcade" | "versus";
let mode: Mode = "menu";
let kind: Kind = "arcade";
let opponent = 0; // ladder index in arcade
let cast: [Character, Character] = [HERO, LADDER[0]];
let fight = new Fight();
let brain: Brain | null = null;
let seed = 1;
// Per-match notes for achievements.
let maxDepth = 0;
let hitsTakenThisRound = 0;

// ---------------------------------------------------------------- input

const keys = new Set<string>();
const P1 = { left: ["KeyA"], right: ["KeyD"], jump: ["KeyW"], guard: ["KeyS"], light: ["KeyJ"], heavy: ["KeyK"], grow: ["KeyL", "Space"] };
const P2 = { left: ["ArrowLeft"], right: ["ArrowRight"], jump: ["ArrowUp"], guard: ["ArrowDown"], light: ["Comma", "Numpad1"], heavy: ["Period", "Numpad2"], grow: ["Slash", "Numpad3"] };
// In arcade the player may also use the arrow keys to move.
const SOLO = {
  left: [...P1.left, ...P2.left], right: [...P1.right, ...P2.right], jump: [...P1.jump, ...P2.jump], guard: [...P1.guard, ...P2.guard],
  light: P1.light, heavy: P1.heavy, grow: P1.grow,
};
function read(map: typeof P1): Buttons {
  const b = { ...NO_BUTTONS };
  for (const k of Object.keys(map) as (keyof Buttons)[]) b[k] = map[k].some((c) => keys.has(c));
  return b;
}
addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Slash"].includes(e.code)) e.preventDefault();
  sound.start();
  if (e.code === "KeyM" && !e.repeat) setAudio({ music: !save.music });
  if (mode === "menu") {
    if (e.code === "KeyE") toggleEasy();
    if (e.code === "Enter") startArcade();
    return;
  }
  if (e.code === "Escape") return openMenu();
  if (mode === "result" && (e.code === "Enter" || e.code === "Space") && !e.repeat) return afterResult();
  keys.add(e.code);
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());

// Touch: on-screen pads that press the same keys as the left puppet.
const touch = document.getElementById("touch") as HTMLDivElement;
if (matchMedia("(pointer: coarse)").matches) {
  touch.hidden = false;
  touch.innerHTML = `
    <div class="pad">${[["KeyA", "◀"], ["KeyW", "▲"], ["KeyS", "▼"], ["KeyD", "▶"]].map(([c, t]) => `<button data-k="${c}">${t}</button>`).join("")}</div>
    <div class="pad">${[["KeyL", "Lamp"], ["KeyJ", "Light"], ["KeyK", "Heavy"]].map(([c, t]) => `<button data-k="${c}">${t}</button>`).join("")}</div>`;
  touch.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
    const k = b.dataset.k!;
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      sound.start();
      if (mode === "result") return afterResult();
      keys.add(k);
      b.classList.add("on");
    });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(ev, () => {
      keys.delete(k);
      b.classList.remove("on");
    });
  });
}

// ---------------------------------------------------------------- OpenGame
// Everything here is optional: outside OpenGame the SDK answers with no
// services and the game plays on. init never blocks the first frame.
let hostPaused = false;
const sdkReady = og.init().catch(() => null);
og.onPause((p) => {
  hostPaused = p;
  sound.setPaused(p);
  if (p) keys.clear();
});
og.audio.onHostMute((m) => sound.setHostMuted(m));

let hostHeld: Set<string> | null = null;
const sending = new Set<string>();
function checkAchievements() {
  for (const a of ACHIEVEMENTS) {
    if (sending.has(a.id) || hostHeld?.has(a.id) || !a.earned(save)) continue;
    sending.add(a.id);
    void sdkReady
      .then(() => og.achievements.unlock(a.id))
      .then((r) => {
        if (r.ok) (hostHeld ??= new Set()).add(a.id);
      })
      .catch(() => undefined)
      .finally(() => sending.delete(a.id));
  }
}
void sdkReady
  .then(() => og.achievements.list())
  .then((r) => {
    if (r.ok) hostHeld = new Set(r.value.filter((a) => a.unlocked).map((a) => a.achievementId));
  })
  .catch(() => undefined)
  .finally(checkAchievements);

function flag(name: string) {
  if (save.flags[name]) return;
  save = { ...save, flags: { ...save.flags, [name]: true } };
  writeSave(save);
  checkAchievements();
}

// ---------------------------------------------------------------- flow

function behindCurtain(change: () => void) {
  curtains.classList.remove("open");
  sound.curtain();
  setTimeout(() => {
    change();
    curtains.classList.add("open");
  }, 520);
}

function begin(a: Character, b: Character) {
  cast = [a, b];
  renderer.setCast(a, b);
  fight = new Fight({ easyFor: kind === "arcade" && save.easy ? 0 : null });
  seed++;
  brain = kind === "arcade" ? new Brain(save.easy ? { ...b.ai, reaction: b.ai.reaction * 1.4, guard: b.ai.guard * 0.7 } : b.ai, rng(seed * 7919)) : null;
  maxDepth = 0;
  hitsTakenThisRound = 0;
  mode = "fight";
  menu.hidden = true;
  document.body.classList.add("playing");
  announce(kind === "arcade" ? `<small>${opponent + 1} of ${LADDER.length}</small>${b.name}<small class="line">${b.line ? `“${b.line}”` : ""}</small>` : "Round 1", 1500);
}

function startArcade() {
  kind = "arcade";
  opponent = Math.min(save.beaten, LADDER.length - 1);
  behindCurtain(() => begin(HERO, LADDER[opponent]));
}

function startVersus() {
  kind = "versus";
  // Second player takes a random member of the company.
  const other = LADDER[Math.floor(Math.random() * LADDER.length)];
  behindCurtain(() => begin(HERO, other));
}

function afterResult() {
  if (kind === "versus") return behindCurtain(() => begin(cast[0], cast[1]));
  const won = fight.winner === 0;
  if (won && opponent === LADDER.length - 1) return openMenu(); // the run is over; the ladder starts again
  if (won) opponent++;
  behindCurtain(() => begin(HERO, LADDER[opponent]));
}

function openMenu() {
  mode = "menu";
  document.body.classList.remove("playing");
  keys.clear();
  renderMenu();
  menu.hidden = false;
  checkAchievements();
}

function toggleEasy() {
  save = { ...save, easy: !save.easy };
  writeSave(save);
  renderMenu();
}

let bannerTimer = 0;
function announce(html: string, ms: number) {
  banner.innerHTML = `<div>${html}</div>`;
  banner.className = "show";
  clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => (banner.className = ""), ms);
}

// ---------------------------------------------------------------- fight events

function onEvents() {
  for (const e of fight.events) {
    switch (e.type) {
      case "hit": {
        const victim = 1 - e.by;
        sound.hit(e.power);
        renderer.burst(e.x, e.y, e.power, false);
        renderer.hurt(victim);
        if (victim === 0) hitsTakenThisRound++;
        if (e.ko) {
          sound.ko();
          const f = fight.fighters[e.by];
          if (kind === "arcade" && e.by === 0 && e.move === "heavy" && f.depth >= 0.9) flag("giant");
        }
        break;
      }
      case "block":
        sound.block();
        renderer.burst(e.x, e.y, 4, true);
        break;
      case "whiff":
        sound.whiff();
        break;
      case "jump":
        sound.jump();
        break;
      case "round": {
        const who = e.winner === null ? "" : cast[e.winner].name;
        const ko = fight.fighters.some((f) => f.hp <= 0);
        announce(e.winner === null ? "Draw" : `${ko ? "Knocked down!" : "Time!"}<small>${who} takes the round</small>`, 2200);
        if (kind === "arcade" && e.winner === 0 && hitsTakenThisRound === 0) flag("untouched");
        hitsTakenThisRound = 0;
        break;
      }
      case "match":
        matchOver(e.winner);
        break;
    }
  }
}

function matchOver(winner: number) {
  mode = "result";
  const won = winner === 0;
  if (kind === "versus") {
    sound.win();
    og.track("versus_finished", { winner: winner + 1 });
    announce(`${winner === 0 ? "Left" : "Right"} puppet wins<small>Enter: again · Esc: menu</small>`, 1e9);
    return;
  }
  og.track("arcade_fight", { opponent: cast[1].id, won, easy: save.easy, round: fight.round });
  if (won) {
    sound.win();
    if (maxDepth < 0.3) flag("small");
    save = recordArcadeWin(save, opponent, LADDER.length);
    writeSave(save);
    checkAchievements();
    const last = opponent === LADDER.length - 1;
    announce(
      last
        ? `The lamp is yours.<small>You beat the whole company${save.easy ? " (easy)" : ""}. Enter: back to the menu</small>`
        : `${cast[1].name} bows out.<small>Enter: next opponent, ${LADDER[opponent + 1].name}</small>`,
      1e9,
    );
  } else {
    sound.lose();
    announce(`${cast[1].name} wins.<small>Enter: try again${save.easy ? "" : " · E in the menu: easy mode"}</small>`, 1e9);
  }
}

// ---------------------------------------------------------------- menu and audio

function renderMenu() {
  const next = LADDER[Math.min(save.beaten, LADDER.length - 1)];
  const done = (a: (typeof ACHIEVEMENTS)[number]) => a.earned(save);
  menu.innerHTML = `
    <h1>${TITLE}</h1>
    <p class="tag">A duel of shadow puppets on a lit cloth screen. Lean back toward the lamp and your shadow grows: longer reach, heavier blows, but slower and easier to hit.</p>
    <button class="primary" data-go="arcade">${save.beaten > 0 ? `Continue: ${next.name}` : "Arcade"}</button>
    <button class="secondary" data-go="versus">Two players, one keyboard</button>
    <div class="mode" role="group" aria-label="Difficulty">
      <button class="${save.easy ? "" : "on"}" data-easy="0">Normal</button>
      <button class="${save.easy ? "on" : ""}" data-easy="1">Easy</button>
    </div>
    <p class="mode-note">${save.easy ? "Easy: your puppet takes less from each hit, and opponents are slower to react." : "Normal: the company fights at full strength."}</p>
    <ol class="ladder">${LADDER.map((c, i) => `<li class="${i < save.beaten ? "beat" : i === save.beaten ? "next" : ""}"><b>${c.name}</b><span>${c.title}</span></li>`).join("")}</ol>
    <table class="keys">
      <tr><th></th><th>Move</th><th>Jump</th><th>Guard</th><th>Light</th><th>Heavy</th><th>Lean to the lamp</th></tr>
      <tr><td>Left puppet</td><td>A D</td><td>W</td><td>S</td><td>J</td><td>K</td><td>L (or Space)</td></tr>
      <tr><td>Right puppet</td><td>← →</td><td>↑</td><td>↓</td><td>,</td><td>.</td><td>/</td></tr>
    </table>
    <p class="hint">Gamepads work too: stick or d-pad, A light, X heavy, B guard, shoulder buttons lean to the lamp. Guard faces the way you are facing. A light attack in the air is a kick. Esc returns here; M turns the music off.</p>
    <ul class="achievements">${ACHIEVEMENTS.map((a) => `<li class="${done(a) ? "lit" : ""}"><b>${a.title}</b><span>${a.description}</span></li>`).join("")}</ul>
  `;
  menu.querySelector('[data-go="arcade"]')!.addEventListener("click", () => startArcade());
  menu.querySelector('[data-go="versus"]')!.addEventListener("click", () => startVersus());
  menu.querySelectorAll<HTMLButtonElement>("[data-easy]").forEach((b) =>
    b.addEventListener("click", () => {
      if (save.easy !== (b.dataset.easy === "1")) toggleEasy();
    }),
  );
}

function renderAudio() {
  const icon = (on: boolean, music: boolean) =>
    music
      ? `<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>${on ? "" : '<path d="M3 3l18 18"/>'}</svg>`
      : `<svg viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4z"/>${on ? '<path d="M15.5 8.5a5 5 0 010 7"/><path d="M19 5a10 10 0 010 14"/>' : '<path d="M22 9l-6 6M16 9l6 6"/>'}</svg>`;
  audioBox.innerHTML = `<button data-a="music" class="${save.music ? "" : "off"}">${icon(save.music, true)}<span>Music</span></button><button data-a="sfx" class="${save.sfx ? "" : "off"}">${icon(save.sfx, false)}<span>Sound</span></button>`;
}
audioBox.addEventListener("pointerdown", (e) => e.preventDefault());
audioBox.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button");
  if (!b) return;
  sound.start();
  if (b.dataset.a === "music") setAudio({ music: !save.music });
  else setAudio({ sfx: !save.sfx });
});
function setAudio(change: Partial<Pick<Save, "music" | "sfx">>) {
  save = { ...save, ...change };
  writeSave(save);
  sound.setMusic(save.music);
  sound.setSfx(save.sfx);
  renderAudio();
}
renderAudio();

// ---------------------------------------------------------------- HUD

function bar(i: number) {
  const f = fight.fighters[i], c = cast[i];
  const pips = Array.from({ length: ROUNDS_TO_WIN }, (_, k) => `<i class="${k < f.wins ? "won" : ""}"></i>`).join("");
  const lamp = `<span class="lamp" style="--d:${f.depth.toFixed(2)}"></span>`;
  return `<div class="side s${i}"><div class="who">${c.name}${kind === "versus" ? ` <small>${i === 0 ? "WASD JKL" : "arrows , . /"}</small>` : ""}</div><div class="hp"><div style="width:${f.hp.toFixed(1)}%"></div></div><div class="pips">${pips}${lamp}</div></div>`;
}

function drawHud() {
  if (mode === "menu") {
    hud.innerHTML = "";
    return;
  }
  const t = Math.ceil(fight.timer);
  hud.innerHTML = `${bar(0)}<div class="clock">${t}<small>round ${fight.round}</small></div>${bar(1)}${save.easy && kind === "arcade" ? '<div class="easy">easy</div>' : ""}`;
}

// ---------------------------------------------------------------- loop

function resize() {
  renderer.resize(innerWidth, innerHeight);
}
addEventListener("resize", resize);
resize();

let acc = 0;
let last = performance.now();
let firstFrame = true;
let wasFighting = false;

function lampAt(t: number) {
  // The lamp hangs behind the middle of the screen and swings slowly on its cord.
  return { x: WORLD.w / 2 + Math.sin(t * 0.55) * 3.2, y: 12.8 + Math.cos(t * 1.1) * 0.25, z: 13 };
}

// Gamepad start/A in the menu begins the arcade; on the result screen it continues.
const padEdges = new PadEdges();
function padNavigation() {
  const down = padEdges.poll().flat();
  if (!down.length) return;
  sound.start();
  if (mode === "menu" && (down.includes(9) || down.includes(0))) startArcade();
  else if (mode === "result" && (down.includes(0) || down.includes(9))) afterResult();
  else if (mode === "fight" && down.includes(8)) openMenu(); // back/select
}

function frame(now: number) {
  padNavigation();
  const dt = hostPaused ? 0 : Math.min(0.1, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  if (mode !== "menu") {
    acc += dt;
    while (acc >= DT) {
      const p1 = merge(kind === "arcade" ? read(SOLO) : read(P1), readPad(0));
      const p2 = kind === "arcade" ? brain!.think(fight, 1) : merge(read(P2), readPad(1));
      fight.step(mode === "fight" ? [p1, p2] : [NO_BUTTONS, NO_BUTTONS]);
      if (fight.fighting) maxDepth = Math.max(maxDepth, fight.fighters[0].depth);
      onEvents();
      if (fight.fighting && !wasFighting && fight.round >= 1) {
        sound.round();
        announce(fight.round === 1 && kind === "arcade" ? "Fight!" : `Round ${fight.round}`, 800);
      }
      wasFighting = fight.fighting;
      acc -= DT;
    }
  }
  const close = fight.fighters.reduce((m, f) => Math.min(m, f.hp), 100);
  sound.intensity = mode === "fight" ? 0.3 + 0.7 * (1 - close / 100) : 0;
  sound.tick();
  renderer.draw(fight, lampAt(t), t, dt);
  drawHud();
  if (firstFrame) {
    firstFrame = false;
    og.ready();
  }
  requestAnimationFrame(frame);
}

// Test hook for automated playtests in development builds only.
if (import.meta.env.DEV) {
  (window as unknown as { __pd: unknown }).__pd = {
    get fight() { return fight; },
    get mode() { return mode; },
    keys,
    startArcade,
    startVersus,
    begin: (i: number) => { kind = "arcade"; opponent = i; begin(HERO, LADDER[i]); },
  };
}

openMenu();
renderer.setCast(HERO, LADDER[0]);
setTimeout(() => curtains.classList.add("open"), 350);
requestAnimationFrame(frame);
