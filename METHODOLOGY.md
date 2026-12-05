# Methodology: building a fighting game for a fan booth

## The problem

A game at a fan booth has an unusual player. They walk up in passing, may never
have played a fighting game, and have about a minute before the next person in
the queue wants a turn. A crowd behind them is watching. So the booth needs:

- **No teaching.** One idea the player gets at a glance, and two or three buttons.
- **Short turns.** Every visit ends quickly, and the controls change hands with no staff help.
- **Something to watch.** The screen draws people in even when nobody is playing.
- **A reason to come back.** Players need a visible result to beat.
- **No setup.** It runs in a browser, works with a keyboard or gamepads, and needs no account or network.

## The idea: shadow puppets and one lamp

Perde is a duel of shadow puppets on a lit cloth screen. The one idea is the
lamp: hold a button and your puppet leans back toward it, so its shadow grows.

| Shadow | Reach | Damage dealt | Speed | Damage taken |
|--------|-------|--------------|-------|--------------|
| Big    | longer | more         | slower | more        |
| Small  | shorter | less        | quicker | less       |

A first-time player sees it at once: big shadow, big hits. Good players fight
over when to grow and when to stay small. The puppets, the scenery and the
sound are all made in code (canvas drawings and WebAudio synthesis), so the
game ships no image or audio files and every asset is original.

## Booth mode (`booth.html`)

The booth is a small state machine: **attract → join → fight → result →
initials → back to join or attract.**

- **Attract loop.** When nobody plays, two computer puppets fight under the
  title, "press any button" and today's board.
- **Drop-in.** Any button on the left or right half of the keyboard (or gamepad
  1 or 2) seats a player, who then picks a puppet. A side nobody takes is played
  by the computer, so a lone visitor can still play at once.
- **Winner stays.** The winner keeps the controls and builds a run. The loser's
  seat opens for the next person in the queue. If nobody is waiting, a computer
  challenger steps in, one step up the five-opponent ladder for each win in the
  run. Long runs therefore end on their own, and the queue keeps moving.
- **Short matches.** Two 40-second rounds by default. A time-out goes to more
  health, then to more damage dealt, so a match never stalls in a draw. If
  everyone seated stops pressing for 20 seconds, the cabinet goes back to the
  demo.
- **Today's board.** A run that ends is entered under three initials, using the
  same controls as the game. The board keeps the five longest runs and a count
  of today's bouts. It resets at local midnight and is stored only in the
  browser (no network, no personal data).
- **A second screen.** `board.html` shows today's board in large type on a
  monitor facing the queue (Shift+B opens it from the booth). It updates
  instantly through the browser's `storage` event and needs no network or
  server: a local live leaderboard that works with no Wi-Fi.
- **Settings in the address**, so staff can tune the booth with no build:
  `?seconds=`, `?rounds=`, and `?cpu=0` (with `cpu=0` the champion waits for a
  person). Shift+Esc clears the board.

## Architecture

- **A deterministic simulation.** `src/fight.ts` runs at a fixed 60 Hz step and
  takes only button states as input. Rendering (`render.ts`, `puppet.ts`, three.js
  with a lamp-lit wall shader) and sound (`audio.ts`) only read its state and
  events. The computer opponents (`ai.ts`) use a seeded random source, so any
  fight can be replayed exactly.
- **Pure booth rules.** Seats, streaks, the computer's level, board
  qualification, initials and the bout count are pure functions in
  `src/booth-rules.ts`. They are tested without a browser.
- **Input.** Two keyboard halves and the standard gamepad mapping are merged per
  side (`pad.ts`). Button presses are queued as menu presses for the join and
  initials screens.

## Testing

- **Unit tests:** 22 vitest tests cover hits, guarding and chip damage, reach
  and the effect of shadow size, time-outs and the tiebreak, Easy mode,
  opponent difficulty along the ladder, arcade progress, achievement ids, the
  winner-stays rules, the board and the bout counter.
- **CI:** GitHub Actions runs a typecheck, the tests and a production build on
  every push.
- **Booth flow:** checked in the browser through a development-only hook
  (`window.__booth`). It steps the simulation and simulates presses: attract to
  join, character pick, a full match, winner stays, a computer challenger,
  initials and the saved board.
- **Soak test:** `scripts/booth-soak.mjs` plays the booth for hours of
  fast-forwarded booth time in headless Chromium, with the second screen open.
  Real key presses seat people on both sides; their form varies so that runs
  start and end, initials are entered, and people walk away so the attract loop
  runs too. Every 15 minutes of booth time it records the heap, GPU objects,
  DOM size and frame cost. Results of a 4-hour run (115 bouts):

  | | Start | After 4 h |
  |---|---|---|
  | JS heap | 6.6 MB | 8.7 MB (between 8.5 and 9.5 MB from 15 min on) |
  | GPU geometries / textures | 30 / 17 | 30 / 18 |
  | DOM elements | 45 | 38 |
  | Time per booth second (simulate + draw) | | 3–4 ms |

  The second screen matched the booth's saved board at the end. The first run
  of this test found a real leak: when the cast changed, the old puppets were
  removed from the scene, but their textures and geometries were never freed.
  It went from 17 to 188 textures in 30 minutes, which over an event day would
  run into the thousands. `Puppet.dispose()` fixed it.
- **Video as a test:** the demo video is recorded by driving the real booth frame
  by frame in headless Chromium (`scripts/booth-video.mjs`). Checking the frames
  doubles as a visual check of every screen.

## Tools

Built in WebStorm with TypeScript, three.js and Vite, with AI coding agents:
Claude Code, and Claude Code inside JetBrains Air. Junie was tried and was not
available on the free tier at the time. [AI_SHOWCASE.md](AI_SHOWCASE.md) says
which tool did which part.

## Limits and next steps

- The board is per machine (one booth PC with its two screens). Several booths
  sharing one board would need a small server.
- There is no online play. That is deliberate for a booth: two people, one screen.
- Possible next steps: a "staff" overlay to set the match length live, and
  stronger visual hit cues for a noisy hall (bigger sparks, screen flashes).
