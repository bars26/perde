// Soak test for the booth (development only):
//
//   npx vite --port 5182          (in another terminal)
//   node scripts/booth-soak.mjs [hours of booth time, default 4]
//
// Opens booth.html and the second-screen board.html side by side in one
// headless Chromium, then plays the booth for hours of game time, fast-forwarded:
// people join from both sides with real key presses, fight, win and lose, enter
// initials (or let them time out) and walk away. Every 15 minutes of booth
// time it records the JavaScript heap, the GPU objects alive, the page's DOM
// size and how long a booth second takes to simulate and draw. At the end it
// checks that the board page shows what the booth saved.
import { chromium } from "playwright-core";

const HOURS = Number(process.argv[2] ?? 4);
const exe = process.argv[3] ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1217/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const browser = await chromium.launch({ executablePath: exe, args: ["--use-angle=metal", "--enable-gpu", "--enable-precise-memory-info", "--js-flags=--expose-gc"] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await context.addInitScript(() => localStorage.removeItem("perde.booth.v1"));
const booth = await context.newPage();
const board = await context.newPage();
booth.on("pageerror", (e) => console.error("booth error:", e.message));
board.on("pageerror", (e) => console.error("board error:", e.message));
await booth.goto("http://localhost:5182/booth.html?seconds=30&rounds=2");
await board.goto("http://localhost:5182/board.html");
await booth.waitForFunction(() => "__booth" in window);

const sample = () =>
  booth.evaluate(() => {
    globalThis.gc?.();
    return { heapMB: performance.memory.usedJSHeapSize / 2 ** 20, gpu: window.__booth.gpu, dom: document.getElementsByTagName("*").length, mode: window.__booth.mode, bouts: window.__booth.board.bouts };
  });

// One booth second, with both seated people mashing their keys now and then.
async function second(play) {
  if (play) {
    // Each side's person is better or worse at different times, so runs start and end.
    const keys = [
      ...(Math.random() < form[0] ? ["KeyD", "KeyJ"] : ["KeyA"]),
      ...(Math.random() < form[1] ? ["ArrowLeft", "Comma"] : ["ArrowRight"]),
    ];
    for (const k of keys) await booth.keyboard.down(k);
    await booth.evaluate(() => window.__booth.run(0.5));
    for (const k of keys) await booth.keyboard.up(k);
    if (Math.random() < 0.3) await booth.keyboard.down("KeyL");
    await booth.evaluate(() => window.__booth.run(0.5));
    await booth.keyboard.up("KeyL");
  } else await booth.evaluate(() => window.__booth.run(1));
}

const form = [0.7, 0.7];
const rows = [];
const first = await sample();
rows.push({ t: "0:00", ...first });
let busy = 0; // seconds spent simulating and drawing
const total = HOURS * 3600;
let walkAway = 0;
for (let s = 1; s <= total; s++) {
  const t0 = performance.now();
  const mode = (s % 30 === 0) ? (await sample()).mode : null;
  // Every few minutes the people leave for a while, so the attract loop runs too.
  if (s % 600 === 0) walkAway = 90;
  if (s % 120 === 0) form[Math.floor(Math.random() * 2)] = 0.3 + Math.random() * 0.7;
  const playing = walkAway-- <= 0;
  if (playing && mode === "attract") await booth.keyboard.press("KeyJ"), await booth.keyboard.press("Comma");
  await second(playing);
  busy += (performance.now() - t0) / 1000;
  if (s % 900 === 0) {
    const r = await sample();
    rows.push({ t: `${Math.floor(s / 3600)}:${String((s / 60) % 60).padStart(2, "0")}`, ...r, msPerBoothSecond: Math.round((busy * 1000) / 900) });
    busy = 0;
  }
}
const boardText = await board.locator("#board").innerText();
const saved = await booth.evaluate(() => window.__booth.board);
console.table(rows.map((r) => ({ time: r.t, heapMB: r.heapMB.toFixed(1), geometries: r.gpu.geometries, textures: r.gpu.textures, dom: r.dom, bouts: r.bouts, msPerBoothSecond: r.msPerBoothSecond ?? "" })));
console.log("board page:", boardText.replace(/\n+/g, " | "));
console.log("booth board:", JSON.stringify(saved));
const boardShowsTop = saved.entries.length ? boardText.includes(saved.entries[0].initials) : boardText.includes("No runs yet");
const boardShowsBouts = boardText.includes(`${saved.bouts} bout`);
console.log(boardShowsTop && boardShowsBouts ? "OK: the board page matches the booth" : "MISMATCH between the board page and the booth");
await browser.close();
