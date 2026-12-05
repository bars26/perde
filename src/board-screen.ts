// The second-screen board: open board.html on a monitor facing the queue, in
// the same browser as the booth (Shift+B in the booth opens it). It reads the
// day's board from localStorage and redraws the moment the booth saves a run
// or a bout, through the browser's `storage` event. No network is involved.
import { type Board, BOARD_KEY, freshBoard, today } from "./booth-rules";

const el = document.getElementById("board") as HTMLElement;
const NEW_FOR_MS = 60_000; // a fresh entry glows for a minute

function read(): Board {
  try {
    return freshBoard(JSON.parse(localStorage.getItem(BOARD_KEY) ?? "null") as Board | null, today());
  } catch {
    return freshBoard(null, today());
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function render() {
  const b = read();
  const now = Date.now();
  const rows = b.entries.length
    ? b.entries
        .map(
          (e, i) =>
            `<li class="${now - e.at < NEW_FOR_MS ? "new" : ""}"><span class="rank">${i + 1}</span><b>${esc(e.initials)}</b><em>${e.streak} ${e.streak === 1 ? "win" : "wins"} in a row</em></li>`,
        )
        .join("")
    : `<li class="empty">No runs yet today. Be the first.</li>`;
  const date = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  el.innerHTML = `<h1>Perde</h1><h2>Today's longest runs</h2><p class="meta">${date}${b.bouts ? ` · ${b.bouts} ${b.bouts === 1 ? "bout" : "bouts"} played` : ""}</p><ol>${rows}</ol><p class="foot">Winner stays. Beat the top run at the booth.</p>`;
}

addEventListener("storage", (e) => {
  if (e.key === BOARD_KEY || e.key === null) render();
});
// Also every 15 s: the day can change, and fresh entries stop glowing.
setInterval(render, 15_000);
render();
