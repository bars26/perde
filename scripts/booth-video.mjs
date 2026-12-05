// Records the booth-mode demo video (development only).
//
//   npx vite --port 5182          (in another terminal)
//   node scripts/booth-video.mjs  [chromium executable]
//
// Opens booth.html?capture in headless Chromium at 1920x1080 and drives it
// frame by frame through one visit to the booth: the attract loop, two people
// joining, a match, winner stays, a computer challenger, the initials and the
// board. The people are stood in for by the game's own AI. Each frame is a
// screenshot of the page (the WebGL stage plus the HTML panels), saved under
// capture/booth/; the sound is rendered offline and saved as
// capture/booth-sound.wav. ffmpeg joins them (see the end of this file).
import { mkdirSync, rmSync } from "node:fs";
import { chromium } from "playwright-core";

const URL = "http://localhost:5182/booth.html?capture&seconds=30&rounds=2";
const OUT = "capture/booth";
const MAX_SECONDS = 150; // the offline sound buffer; trimmed to the video later

const exe = process.argv[2] ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1217/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: exe, args: ["--use-angle=metal", "--enable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
// Same video every run: a seeded Math.random and an empty board.
await page.addInitScript(() => {
  let a = 20261206;
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  localStorage.removeItem("perde.booth.v1");
});
page.on("pageerror", (e) => console.error("page error:", e.message));
await page.goto(URL);
await page.waitForFunction(() => "__cap" in window);
await page.evaluate((s) => window.__cap.begin(s), MAX_SECONDS);

let n = 0;
let state = null;
const cap = (fn, ...args) => page.evaluate(([fn, args]) => window.__cap[fn](...args), [fn, args]);

/** Records `seconds` of video, stopping early when `until(state)` is true. */
async function shoot(seconds, until = () => false) {
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    state = await page.evaluate(() => window.__cap.frame());
    await page.screenshot({ path: `${OUT}/f-${String(n++).padStart(5, "0")}.jpg`, type: "jpeg", quality: 90 });
    if (until(state)) return true;
  }
  return false;
}
/** Advances the booth without recording (a cut), up to `seconds` of game time. */
async function skip(seconds, until = () => false) {
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    state = await page.evaluate(() => window.__cap.frame(true));
    if (until(state)) return true;
  }
  return false;
}
/** A cut: a short dip to black, the skip, and back up. */
async function cut(seconds, until) {
  for (const a of [0.35, 0.7, 1]) {
    await cap("dip", a);
    await shoot(1 / 30);
  }
  await skip(seconds, until);
  for (const a of [0.7, 0.35, 0]) {
    await cap("dip", a);
    await shoot(1 / 30);
  }
}
const say = (text) => cap("caption", text);
const matchPoint = (s) => s.mode === "fight" && Math.max(...s.wins) >= 1 && (Math.min(...s.hp) < 35 || s.timer < 6);

// ---------------------------------------------------------------- the visit

// The two people: the left one plays well, the right one is new to it.
await cap("skill", 0, { reaction: 7, aggression: 0.65, guard: 0.7, jump: 0.2, heavy: 0.4, lamp: "swing", mistakes: 0.02 });
await cap("skill", 1, { reaction: 13, aggression: 0.5, guard: 0.35, jump: 0.3, heavy: 0.3, lamp: "big", mistakes: 0.1 });

await skip(2); // let the demo fight get going
await cap("card", `<h1>Perde</h1><div>A shadow-puppet fighting game for an event booth</div><div class="small">two players · one screen · winner stays</div>`);
await shoot(4.5);
await cap("card", "");
await say("Nobody playing? The cabinet runs a demo fight<br>and shows today's longest runs.");
await shoot(6);

await say("Walk up and press any button: the left or right half<br>of the keyboard, or one of two gamepads.");
await cap("press", 0, true);
await shoot(1.4);
await cap("press", 1, true);
await shoot(1.2);
await say("Each side picks a puppet. Empty seat? The computer takes it.");
for (let k = 0; k < 3; k++) {
  await cap("press", 1, false, 1);
  await shoot(0.45);
}
await shoot(10, (s) => s.mode === "fight");

await say("Hold the lamp button and your puppet leans back:<br>its shadow grows. Longer reach and heavier blows, but slower.");
await shoot(7);
await say("Let go and it is small and quick again.");
await shoot(4);
await say("");
await cut(120, (s) => matchPoint(s) || s.mode !== "fight");
await shoot(25, (s) => s.mode === "result");
await say("Winner stays. The loser hands over the controls.");
await shoot(3.3, (s) => s.mode !== "result");

// The champion now meets the computer; let them play a little worse, so the run ends.
await cap("skill", 0, { reaction: 14, aggression: 0.5, guard: 0.3, jump: 0.2, heavy: 0.5, lamp: "big", mistakes: 0.14 });
await say("No one in the queue? The computer steps in,<br>one step up its ladder for every win in the run.");
await shoot(3.5);
await cut(15, (s) => s.mode === "fight");
await shoot(1.5);
await say("");
const between = [
  "Rounds are short, so the queue keeps moving.",
  "The champion's run goes on: each win brings a tougher puppet.",
  "Sooner or later the run ends.",
];
for (let round = 0; round < 5 && state.mode !== "initials"; round++) {
  await say(between[Math.min(round, between.length - 1)]);
  await shoot(3.5);
  await say("");
  await cut(120, (s) => matchPoint(s) || s.mode !== "fight");
  await shoot(25, (s) => s.mode === "result");
  await shoot(4, (s) => s.mode !== "result");
  if (state.mode === "join") {
    // The champion won again: straight on to the next, tougher challenger.
    await cut(15, (s) => s.mode === "fight");
    await shoot(1.5);
  }
}

if (state.mode === "initials") {
  await say("A run that ends goes on the day's board.");
  const side = state.pending.side;
  const word = ["B", "A", "R"]; // from "A": up 1, stay, up 17
  for (const ch of word) {
    for (let k = 0; k < ch.charCodeAt(0) - 65; k++) {
      await cap("press", side, false, 0, -1);
      await shoot(0.12);
    }
    await shoot(0.35);
    await cap("press", side, true);
    await shoot(0.5);
  }
  await shoot(2, (s) => s.mode === "attract");
} else console.warn("the champion never lost; no initials in this take");

await say("Then back to the demo, with the board on show, until the next player walks up.");
await shoot(6);
await say("");
await cap("card", `<h1>Perde</h1><div>Booth mode · drop-in · winner stays · daily board</div><div class="small">Keyboard halves or two gamepads · short rounds · settings in the address</div><div class="gold">Built in WebStorm · TypeScript + three.js</div><div class="small">github.com/bars26/perde · play it at opengame.io/g/cmjvttv53y</div>`);
await shoot(6);

const audio = await page.evaluate(() => window.__cap.finish());
console.log(`${n} frames (${(n / 30).toFixed(1)} s), sound ${audio.toFixed(1)} s`);
await browser.close();

// ffmpeg -framerate 30 -i capture/booth/f-%05d.jpg -i capture/booth-sound.wav -shortest \
//   -c:v libx264 -pix_fmt yuv420p -crf 18 -c:a aac -b:a 192k perde-booth.mp4
