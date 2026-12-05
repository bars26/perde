# Perde

A duel of shadow puppets on a lit cloth screen, playable in the browser.

- **Booth mode (live):** https://perde-bars26.vercel.app/booth.html · second screen: https://perde-bars26.vercel.app/board.html
- Arcade and versus: https://perde-bars26.vercel.app/ (also on OpenGame: https://opengame.io/g/cmjvttv53y)
- Booth-mode demo video: https://youtu.be/yqGirtdfE4E
- How it was designed and tested: [METHODOLOGY.md](METHODOLOGY.md) · How AI agents and JetBrains tools were used: [AI_SHOWCASE.md](AI_SHOWCASE.md)

Hold the lamp key and your puppet leans back toward the lamp, so its shadow grows. A big shadow reaches further and hits harder, but it is slower and easier to hit. Pressed against the screen, the puppet is small and quick. The whole fight is about when to grow and when to stay small.

- **Arcade**: five opponents of a travelling shadow theatre, easiest first: the Watchman, the Juggler, the Water-Carrier, the Djinn and the Dragon.
- **Versus**: two players on one keyboard.
- **Easy mode**: your puppet takes less damage and opponents react more slowly.
- Touch pads on phones and tablets.

## Controls

|              | Move | Jump | Guard | Light | Heavy | Lean to the lamp |
|--------------|------|------|-------|-------|-------|------------------|
| Left puppet  | A D  | W    | S     | J     | K     | L or Space       |
| Right puppet | ← →  | ↑    | ↓     | ,     | .     | /                |

A light attack in the air is a kick. Esc returns to the menu; M turns the music off.

Gamepads (standard mapping): stick or d-pad to move, A light, X heavy, B guard, Y jump, shoulder buttons or triggers lean to the lamp. The first pad plays the left puppet, the second the right.

## Booth mode

`booth.html` turns the game into a self-running cabinet for a stand at an event:

- **Attract loop**: while nobody plays, two computer puppets fight under the title, "press any button" and the day's board.
- **Drop-in joining**: press any button on the left or right controls (keyboard half or gamepad 1/2) and pick a puppet. A side nobody takes is played by the computer.
- **Winner stays**: the winner keeps the controls and builds a run; the next person in the queue takes the loser's place. Each win in a run brings a stronger computer challenger.
- **Today's longest runs**: when a run ends, its owner enters three initials; the board resets at the start of each day.
- **Short matches**: two 40-second rounds by default, so the queue keeps moving. If everyone seated walks away mid-match, the cabinet returns to the demo after 20 seconds.

The board also shows how many bouts were played today.

**Second screen.** Open `board.html` in the same browser on a monitor facing the queue (Shift+B in the booth opens it). It shows today's longest runs and the bout count in large type and updates the moment the booth saves a result. It needs no network: the two pages share the browser's local storage.

Settings go in the address: `booth.html?seconds=40&rounds=2&cpu=1` (`cpu=0` makes a champion wait for a person instead of a computer challenger). Shift+Esc clears today's board.

**Built to run all day.** `scripts/booth-soak.mjs` plays the booth for hours of fast-forwarded booth time with real key presses, people joining and walking away, and the second screen open. In a 4-hour run (115 bouts), the JavaScript heap stayed between 8.5 and 9.5 MB, the GPU held 30 geometries and 18 textures throughout, the DOM held about 39 elements, and a booth second took 3–4 ms to simulate and draw. The first soak run found a leak: puppet textures were never freed when the cast changed (17 to 188 textures in 30 minutes). It was fixed before release.

## Running it

```bash
npm ci
npm run dev    # http://localhost:5180
npm test       # fight rules, opponents, progress, booth rules
npm run build  # static build in dist/
```

All art is drawn on canvases at start-up and all sound is synthesised with WebAudio, so the game ships no image or audio files. Built with three.js and Vite.

## License

MIT
