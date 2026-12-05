# Perde

A duel of shadow puppets on a lit cloth screen, playable in the browser.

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

## Running it

```bash
npm ci
npm run dev    # http://localhost:5180
npm test       # fight rules, opponents, progress
npm run build  # static build in dist/
```

All art is drawn on canvases at start-up and all sound is synthesised with WebAudio, so the game ships no image or audio files. Built with three.js and Vite.

## License

MIT
