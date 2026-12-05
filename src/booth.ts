// Event-booth mode: a self-running cabinet for a stand at an esports event.
//
// - Attract: while nobody plays, two computer puppets fight, with the day's
//   board and "press any button" on top, so the screen draws a crowd.
// - Join: anyone presses a button on the left or right controls (keyboard
//   halves or gamepads 1 and 2); each side picks a puppet. An empty side is
//   taken by the computer.
// - Winner stays: the winner keeps the seat and builds a run; the next person
//   in the queue takes the loser's controls. A run that ends goes on the
//   day's board under three initials.
// - Matches are short (two quick rounds by default) to keep the queue moving.
//
// Settings in the address: ?seconds=40&rounds=2&cpu=1 (cpu=0: no computer
// challengers, the champion waits for a person).
import { Brain, type Profile, rng } from "./ai";
import { Sound } from "./audio";
import { addRun, afterMatch, type Board, BOARD_KEY, countBout, cpuLevel, cycle, freshBoard, qualifies, type Seat, today } from "./booth-rules";
import { type Character, HERO, LADDER } from "./cast";
import { type Buttons, DT, Fight, NO_BUTTONS, WORLD } from "./fight";
import { merge, PadEdges, readPad } from "./pad";
import { Renderer } from "./render";
import { wav } from "./wav";

const params = new URLSearchParams(location.search);
const ROUND_S = Math.max(15, Math.min(99, Number(params.get("seconds")) || 40));
const ROUNDS = Math.max(1, Math.min(3, Number(params.get("rounds")) || 2));
const CPU_CHALLENGERS = params.get("cpu") !== "0";
/** Development only: the demo-video recorder drives the booth frame by frame (scripts/booth-video.mjs). */
const CAPTURE = import.meta.env.DEV && params.has("capture");
const JOIN_S = 7; // seconds to join before a match starts
const IDLE_S = 12; // seconds with nobody seated before attract mode returns
const INITIALS_S = 20;
const ABANDON_S = 20; // seconds without a press before a match counts as abandoned

const CAST: Character[] = [HERO, ...LADDER];
const canvas = document.getElementById("game") as HTMLCanvasElement;
const hud = document.getElementById("hud") as HTMLDivElement;
const bannerEl = document.getElementById("banner") as HTMLDivElement;
const panel = document.getElementById("panel") as HTMLDivElement;
const renderer = new Renderer(canvas);
const sound = new Sound();
let quiet = false; // the recorder is skipping ahead: no sound
const sfx = () => (quiet ? null : sound);

// ---------------------------------------------------------------- board

function loadBoard(): Board {
  try {
    return freshBoard(JSON.parse(localStorage.getItem(BOARD_KEY) ?? "null") as Board | null, today());
  } catch {
    return freshBoard(null, today());
  }
}
let board = loadBoard();
function saveBoard() {
  try {
    localStorage.setItem(BOARD_KEY, JSON.stringify(board));
  } catch {
    // the board just won't survive a reload
  }
}

// ---------------------------------------------------------------- input

const keys = new Set<string>();
const SIDE_KEYS = [
  { left: ["KeyA"], right: ["KeyD"], jump: ["KeyW"], guard: ["KeyS"], light: ["KeyJ"], heavy: ["KeyK"], grow: ["KeyL", "Space"] },
  { left: ["ArrowLeft"], right: ["ArrowRight"], jump: ["ArrowUp"], guard: ["ArrowDown"], light: ["Comma", "Numpad1"], heavy: ["Period", "Numpad2"], grow: ["Slash", "Numpad3"] },
];
const sideOfKey = (code: string) => SIDE_KEYS.findIndex((m) => Object.values(m).some((l) => l.includes(code)));
function held(side: number): Buttons {
  const b = { ...NO_BUTTONS };
  const m = SIDE_KEYS[side];
  for (const k of Object.keys(m) as (keyof Buttons)[]) b[k] = m[k].some((c) => keys.has(c));
  return merge(b, readPad(side));
}

/** A press on one side: which side, and what it means for menus. */
type Press = { side: number; dir: -1 | 0 | 1; vert: -1 | 0 | 1; ok: boolean };
const presses: Press[] = [];
addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Slash"].includes(e.code)) e.preventDefault();
  sound.start();
  if (e.code === "Escape" && e.shiftKey) return resetBoard();
  if (e.code === "KeyB" && e.shiftKey) return void window.open("./board.html", "perde-board", "popup");
  keys.add(e.code);
  if (e.repeat) return;
  const side = sideOfKey(e.code);
  if (side < 0) return;
  const m = SIDE_KEYS[side];
  presses.push({
    side,
    dir: m.left.includes(e.code) ? -1 : m.right.includes(e.code) ? 1 : 0,
    vert: m.jump.includes(e.code) ? -1 : m.guard.includes(e.code) ? 1 : 0,
    ok: m.light.includes(e.code) || m.heavy.includes(e.code) || m.grow.includes(e.code),
  });
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());
const padEdges = new PadEdges();
function pollPads() {
  padEdges.poll().forEach((down, side) => {
    if (side > 1) return;
    for (const i of down) {
      sound.start();
      presses.push({ side, dir: i === 14 ? -1 : i === 15 ? 1 : 0, vert: i === 12 ? -1 : i === 13 ? 1 : 0, ok: [0, 1, 2, 3, 9].includes(i) });
    }
  });
}

// ---------------------------------------------------------------- state

type Mode = "attract" | "join" | "fight" | "result" | "initials";
let mode: Mode = "attract";
let modeT = 0; // seconds in the current mode
let seats: [Seat, Seat] = [{ human: false, streak: 0, character: 0 }, { human: false, streak: 0, character: 1 }];
let fight = new Fight();
let brains: [Brain | null, Brain | null] = [null, null];
let cast: [Character, Character] = [CAST[0], CAST[1]];
let seed = 1;
let pendingRun: { side: 0 | 1; streak: number } | null = null;
let initials = ["A", "A", "A"];
let initialsAt = 0;
let idleFor: [number, number] = [0, 0]; // seconds each seated person has pressed nothing
let demoOver = 0; // seconds since the attract-mode match ended
let clock = 0; // seconds of game time since the page opened
let pilotSkill: [Profile, Profile] = [HERO.ai, HERO.ai];
let pilots: [Brain | null, Brain | null] = [null, null]; // recorder only: bots standing in for the people seated

function setMode(m: Mode) {
  mode = m;
  modeT = 0;
  presses.length = 0;
}

function startAttract() {
  seats = [{ human: false, streak: 0, character: 0 }, { human: false, streak: 0, character: 1 }];
  newFight(true);
  setMode("attract");
}

/** A fight between the current seats; computer seats get a brain. */
function newFight(demo = false) {
  seed++;
  if (demo) {
    const a = Math.floor(Math.random() * CAST.length);
    seats[0].character = a;
    seats[1].character = (a + 1 + Math.floor(Math.random() * (CAST.length - 1))) % CAST.length;
  }
  cast = [CAST[seats[0].character], CAST[seats[1].character]];
  renderer.setCast(cast[0], cast[1]);
  fight = new Fight({ roundSeconds: ROUND_S, roundsToWin: ROUNDS });
  brains = [0, 1].map((i) => (seats[i].human ? null : new Brain(cast[i].ai, rng(seed * 7919 + i)))) as [Brain | null, Brain | null];
}

function startJoin() {
  newFight();
  fight.intro = 1e9; // the puppets stand and wait while people join
  setMode("join");
}

function startMatch() {
  // An empty side: the computer steps in, stronger the longer the champion's run.
  for (const i of [0, 1] as const) {
    const other = seats[1 - i];
    if (!seats[i].human) seats[i] = { human: false, streak: 0, character: 1 + cpuLevel(other.streak, LADDER.length) };
  }
  newFight();
  if (CAPTURE) pilots = [0, 1].map((i) => (seats[i].human ? new Brain(pilotSkill[i], rng(seed * 131 + i)) : null)) as [Brain | null, Brain | null];
  idleFor = [0, 0];
  setMode("fight");
  banner(`${cast[0].name} <small>vs</small> ${cast[1].name}`, 1400);
}

function resetBoard() {
  board = freshBoard(null, today());
  saveBoard();
  banner("Board cleared", 1200);
}

// ---------------------------------------------------------------- per-mode logic

function update(dt: number) {
  clock += dt;
  modeT += dt;
  pollPads();
  const ps = presses.splice(0);
  switch (mode) {
    case "attract": {
      stepFight([brains[0]!.think(fight, 0), brains[1]!.think(fight, 1)]);
      demoOver = fight.winner === null ? 0 : demoOver + dt;
      if (demoOver > 3) newFight(true);
      if (ps.length) {
        seats = [{ human: false, streak: 0, character: 0 }, { human: false, streak: 0, character: 1 }];
        for (const p of ps) seats[p.side].human = true;
        startJoin();
      }
      break;
    }
    case "join": {
      for (const p of ps) {
        const s = seats[p.side];
        if (!s.human) {
          s.human = true;
          s.streak = 0;
          sfx()?.round();
          modeT = Math.min(modeT, JOIN_S - 3); // someone new: give them a moment
        } else if (p.dir && s.streak === 0) {
          // A champion keeps their puppet; newcomers choose.
          s.character = (s.character + p.dir + CAST.length) % CAST.length;
          if (s.character === seats[1 - p.side].character && seats[1 - p.side].human)
            s.character = (s.character + p.dir + CAST.length) % CAST.length;
        } else if (p.ok && seats[0].human && seats[1].human) modeT = Math.max(modeT, JOIN_S - 0.8);
      }
      const humans = seats.filter((s) => s.human).length;
      const champion = seats.some((s) => s.human && s.streak > 0);
      if (humans === 0 && modeT > IDLE_S) startAttract();
      else if (humans === 2 && modeT >= JOIN_S) startMatch();
      else if (humans === 1 && modeT >= JOIN_S * (champion ? 1.4 : 1)) {
        if (CPU_CHALLENGERS || !champion) startMatch();
        else if (modeT > IDLE_S * 2) startAttract();
      }
      // While waiting, the puppets on screen show who is seated.
      cast = [CAST[seats[0].character], CAST[seats[1].character]];
      renderer.setCast(cast[0], cast[1]);
      fight.step([NO_BUTTONS, NO_BUTTONS]);
      break;
    }
    case "fight": {
      const input = [0, 1].map((i) => (seats[i].human ? (pilots[i]?.think(fight, i) ?? held(i)) : brains[i]!.think(fight, i))) as [Buttons, Buttons];
      for (const i of [0, 1]) idleFor[i] = Object.values(input[i]).some(Boolean) ? 0 : idleFor[i] + dt;
      // Everyone seated has walked away: back to the demo.
      if (seats.every((s, i) => !s.human || idleFor[i] > ABANDON_S)) return startAttract();
      stepFight(input);
      break;
    }
    case "result": {
      stepFight([NO_BUTTONS, NO_BUTTONS]);
      if (modeT > 3.2 || (modeT > 1.2 && ps.some((p) => p.ok))) {
        if (pendingRun && qualifies(board, pendingRun.streak)) {
          initials = ["A", "A", "A"];
          initialsAt = 0;
          setMode("initials");
        } else afterResult();
      }
      break;
    }
    case "initials": {
      for (const p of ps) {
        if (p.side !== pendingRun!.side) continue;
        if (p.vert) initials[initialsAt] = cycle(initials[initialsAt], p.vert === -1 ? 1 : -1);
        if (p.dir === 1 || p.ok) initialsAt++;
        if (p.dir === -1) initialsAt = Math.max(0, initialsAt - 1);
      }
      if (initialsAt >= 3 || modeT > INITIALS_S) {
        board = addRun(board, initials.join(""), pendingRun!.streak, Date.now());
        saveBoard();
        banner(`${initials.join("")} · ${pendingRun!.streak} ${pendingRun!.streak === 1 ? "win" : "wins"}`, 1600);
        afterResult();
      }
      stepFight([NO_BUTTONS, NO_BUTTONS]);
      break;
    }
  }
}

function stepFight(input: [Buttons, Buttons]) {
  fight.step(input);
  for (const e of fight.events) {
    if (e.type === "hit") {
      sfx()?.hit(e.power);
      renderer.burst(e.x, e.y, e.power, false);
      renderer.hurt(1 - e.by);
      if (e.ko) sfx()?.ko();
    } else if (e.type === "block") {
      sfx()?.block();
      renderer.burst(e.x, e.y, 4, true);
    } else if (e.type === "whiff") sfx()?.whiff();
    else if (e.type === "jump") sfx()?.jump();
    else if (e.type === "round" && mode !== "attract") {
      const ko = fight.fighters.some((f) => f.hp <= 0);
      banner(e.winner === null ? "Draw" : `${ko ? "Knocked down!" : "Time!"}<small>${cast[e.winner].name} takes the round</small>`, 1800);
    } else if (e.type === "match" && mode === "fight") matchOver(e.winner as 0 | 1);
  }
}

function matchOver(winner: 0 | 1) {
  if (seats.some((s) => s.human)) {
    board = countBout(board);
    saveBoard();
  }
  const r = afterMatch(seats, winner);
  pendingRun = r.endedRun;
  seats = r.seats;
  sfx()?.win();
  const w = seats[winner];
  const who = seats[winner].human ? `${cast[winner].name} (${winner === 0 ? "left" : "right"})` : cast[winner].name;
  banner(w.human ? `${who} wins!<small>${w.streak} in a row · winner stays</small>` : `${who} wins<small>the computer holds the stage</small>`, 3000);
  setMode("result");
}

function afterResult() {
  pendingRun = null;
  if (seats.some((s) => s.human)) startJoin();
  else startAttract();
}

// ---------------------------------------------------------------- drawing

let bannerUntil = 0;
function banner(html: string, ms: number) {
  bannerEl.innerHTML = `<div>${html}</div>`;
  bannerUntil = clock + ms / 1000;
}

function boardHtml() {
  const rows = board.entries.length
    ? board.entries.map((e, i) => `<li><span>${i + 1}</span><b>${e.initials}</b><em>${e.streak} ${e.streak === 1 ? "win" : "wins"} in a row</em></li>`).join("")
    : `<li class="empty">No runs yet today. Be the first.</li>`;
  const bouts = board.bouts > 0 ? `<p class="bouts">${board.bouts} ${board.bouts === 1 ? "bout" : "bouts"} today</p>` : "";
  return `<div class="board"><h3>Today's longest runs</h3>${bouts}<ol>${rows}</ol></div>`;
}

function seatHtml(i: 0 | 1) {
  const s = seats[i];
  const c = CAST[s.character];
  const keysText = i === 0 ? "keys A D W S · J K L &nbsp;or&nbsp; gamepad 1" : "arrows · , . / &nbsp;or&nbsp; gamepad 2";
  if (!s.human)
    return `<div class="seat s${i} open"><div class="who">Press any button to join</div><small>${keysText}</small><div class="cpu">${CPU_CHALLENGERS || !seats[1 - i].human ? "or the computer steps in" : "waiting for a challenger"}</div></div>`;
  return `<div class="seat s${i} ready"><div class="who">${s.streak > 0 ? "◀ ▶ fixed: " : "◀ ▶ "}${c.name}</div><small>${c.title}</small>${s.streak > 0 ? `<div class="streak">Champion · ${s.streak} in a row</div>` : ""}</div>`;
}

function hudBar(i: 0 | 1) {
  const f = fight.fighters[i];
  const pips = Array.from({ length: ROUNDS }, (_, k) => `<i class="${k < f.wins ? "won" : ""}"></i>`).join("");
  const tag = seats[i].human ? (seats[i].streak > 0 ? `champion · ${seats[i].streak}` : "challenger") : "computer";
  return `<div class="side s${i}"><div class="who">${cast[i].name} <small>${tag}</small></div><div class="hp"><div style="width:${f.hp.toFixed(1)}%"></div></div><div class="pips">${pips}<span class="lamp" style="--d:${f.depth.toFixed(2)}"></span></div></div>`;
}

function draw() {
  bannerEl.className = clock < bannerUntil ? "show" : "";
  const showHud = mode === "fight" || mode === "result" || mode === "attract";
  hud.innerHTML = showHud ? `${hudBar(0)}<div class="clock">${Math.ceil(fight.timer)}<small>${mode === "attract" ? "demo" : `round ${fight.round}`}</small></div>${hudBar(1)}` : "";
  let html = "";
  if (mode === "attract") {
    const pulse = Math.floor(modeT * 1.6) % 2 ? "dim" : "";
    html = `<div class="attract"><h1>Perde</h1><p class="tag">A duel of shadow puppets. Lean toward the lamp to grow.</p><p class="press ${pulse}">Press any button to play</p>${boardHtml()}</div>`;
  } else if (mode === "join") {
    const left = Math.max(0, Math.ceil(JOIN_S * (seats.some((s) => s.human && s.streak > 0) && !seats.every((s) => s.human) ? 1.4 : 1) - modeT));
    html = `<div class="join">${seatHtml(0)}<div class="mid"><div class="count">${left}</div><p>Winner stays.<br>Loser hands over the controls.</p><p class="how">Move ◀ ▶ · jump ▲ · guard ▼<br>light · heavy · lean to the lamp</p></div>${seatHtml(1)}</div>${boardHtml()}`;
  } else if (mode === "initials" && pendingRun) {
    const letters = initials.map((c, i) => `<b class="${i === initialsAt ? "on" : ""}">${c}</b>`).join("");
    html = `<div class="initials s${pendingRun.side}"><h2>${pendingRun.streak} ${pendingRun.streak === 1 ? "win" : "wins"} in a row!</h2><p>Your initials for today's board</p><div class="letters">${letters}</div><p class="how">▲ ▼ change · ▶ or attack: next</p></div>`;
  }
  if (panel.dataset.html !== html) {
    panel.innerHTML = html;
    panel.dataset.html = html;
  }
}

// ---------------------------------------------------------------- loop

function resize() {
  renderer.resize(innerWidth, innerHeight);
}
addEventListener("resize", resize);
resize();

const lampAt = (t: number) => ({ x: WORLD.w / 2 + Math.sin(t * 0.55) * 3.2, y: 12.8 + Math.cos(t * 1.1) * 0.25, z: 13 });
let last = performance.now();
let stepAcc = 0;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  stepAcc += dt;
  while (stepAcc >= DT) {
    update(DT);
    stepAcc -= DT;
  }
  const low = Math.min(fight.fighters[0].hp, fight.fighters[1].hp);
  sound.intensity = mode === "fight" ? 0.3 + 0.7 * (1 - low / 100) : mode === "attract" ? 0 : 0.15;
  sound.tick();
  renderer.draw(fight, lampAt(now / 1000), now / 1000, dt);
  draw();
  requestAnimationFrame(frame);
}

if (import.meta.env.DEV) {
  (window as unknown as { __booth: unknown }).__booth = {
    get mode() { return mode; },
    get seats() { return seats; },
    get fight() { return fight; },
    get board() { return board; },
    /** GPU objects alive and draw calls, for the soak test. */
    get gpu() { return { ...renderer.renderer.info.memory, calls: renderer.renderer.info.render.calls }; },
    press: (side: number, ok = true, dir: -1 | 0 | 1 = 0, vert: -1 | 0 | 1 = 0) => presses.push({ side, dir, vert, ok }),
    /** Runs the booth for `s` seconds of game time, then draws one frame. */
    run: (s: number) => {
      for (let i = 0; i < Math.round(s * 60); i++) update(DT);
      const t = performance.now() / 1000;
      renderer.draw(fight, lampAt(t), t, 1 / 60);
      draw();
      return mode;
    },
  };
}

if (CAPTURE) {
  // The recorder steps the booth itself: 30 video frames a second, two
  // fight steps each, sound rendered offline on the video's own clock.
  document.body.classList.add("capture");
  const caption = document.createElement("div");
  caption.id = "cap";
  const card = document.createElement("div");
  card.id = "card";
  const dip = document.createElement("div");
  dip.id = "dip";
  document.body.append(caption, card, dip);
  let videoT = 0;
  let actx: OfflineAudioContext | null = null;
  (window as unknown as { __cap: unknown }).__cap = {
    begin(seconds: number) {
      actx = new OfflineAudioContext(2, Math.ceil((seconds + 1) * 48000), 48000);
      sound.clock = () => videoT;
      sound.start(actx);
    },
    press: (side: number, ok = true, dir: -1 | 0 | 1 = 0, vert: -1 | 0 | 1 = 0) => presses.push({ side, dir, vert, ok }),
    skill(side: 0 | 1, p: Partial<Profile>) {
      pilotSkill[side] = { ...HERO.ai, ...p };
    },
    caption(text: string) {
      caption.innerHTML = text;
      caption.className = text ? "show" : "";
    },
    card(html: string) {
      card.innerHTML = html;
      card.className = html ? "show" : "";
    },
    dip(a: number) {
      dip.style.opacity = String(a);
    },
    /** One video frame; `skip` advances the booth without sound (a cut). */
    frame(skip = false) {
      quiet = skip;
      update(DT);
      update(DT);
      if (!skip) {
        const low = Math.min(fight.fighters[0].hp, fight.fighters[1].hp);
        sound.intensity = mode === "fight" ? 0.3 + 0.7 * (1 - low / 100) : mode === "attract" ? 0 : 0.15;
        sound.tick();
        videoT += 1 / 30;
      }
      renderer.draw(fight, lampAt(clock), clock, 1 / 30);
      draw();
      const f = fight.fighters;
      return { mode, round: fight.round, timer: fight.timer, hp: [f[0].hp, f[1].hp], wins: [f[0].wins, f[1].wins], winner: fight.winner, seats, pending: pendingRun, videoT };
    },
    async finish() {
      const audio = await actx!.startRendering();
      await fetch("/__capture?name=booth-sound.wav", { method: "POST", body: wav(audio) });
      return audio.duration;
    },
  };
  startAttract();
} else {
  startAttract();
  requestAnimationFrame(frame);
}
