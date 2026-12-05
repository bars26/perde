# AI-powered workflow: how Perde was built

Perde was made by one person directing AI coding agents. The person set the
idea, the rules of the booth, the look, and what "good" meant. They played every
build and decided what stayed. The agents wrote and tested the code. This page
says plainly which tool did what, including what did not work.

## The tools

| Tool | What it did |
|------|-------------|
| **Claude Code** (Anthropic's coding agent, in the Claude desktop app) | Most of the code: the fight simulation, the AI opponents, the puppet renderer, the WebAudio music, the booth mode, the tests, and the two demo-video recorders. |
| **WebStorm** | The IDE for the project from the booth-mode stage onwards. The `.idea` folder is committed. |
| **JetBrains Air in WebStorm**, running the **Claude Code** agent | The booth's "bouts played today" counter (commit `6a61a87`), written inside the IDE and then reviewed in the diff. |
| **Junie** (JetBrains' agent) | Tried first for the counter, on the free Lite model. The model provider was overloaded and the task never started, so no Junie code is in the repository. |

## How a feature went from idea to commit

1. **A short, testable brief.** Each task names the files, the data shapes, and
   the edge cases that matter. The counter's brief, for example, said:
   - count only matches that end with a result and have a person seated;
   - do not count the attract-mode demo or a match abandoned for being idle;
   - an old saved board without the new field must read as 0;
   - add tests; run `npm test` and `npx tsc --noEmit`; do not commit.
2. **The agent works in the IDE.** In JetBrains Air the agent read
   `booth-rules.ts`, `booth.ts` and the tests, made the change, and ran the
   checks. It reported 22 passing tests. It also listed one thing it had added
   without being asked: a CSS rule.
3. **Review before commit.** The diff was read line by line against the brief:
   - `countBout` is pure and does not change its input;
   - the count is taken before `afterMatch` empties the loser's seat, so a person
     who just lost still counts;
   - the demo and the idle-abandon path go through `startAttract()` and never
     reach the counter.
4. **Check in the browser, not just in tests.** A match was driven in the booth
   page:
   - The first try sent single button presses. The booth treated the match as
     abandoned after 20 seconds and did not count it, which is the intended
     behaviour.
   - With keys held down, the match finished and the board showed "1 bout today".
5. **Commit with an honest message**, then re-record the demo video so the new
   line shows on the board.

## Where the agents saved the most time

- **Rules as pure, tested functions.** The fight runs at a fixed 60 Hz step with
  seeded randomness, and the booth rules live in `booth-rules.ts` with no DOM:
  `afterMatch`, `cpuLevel`, `qualifies`, `addRun`, `freshBoard`, `countBout`.
  The agents could change gameplay and prove it with tests in seconds. One test
  plays every opponent against the hero bot, and another checks that the hero
  beats the first opponent, the Watchman, more often than the last, the Dragon.
- **Self-checking video.** The demo video is not a screen recording.
  `scripts/booth-video.mjs` drives `booth.html?capture` frame by frame in
  headless Chromium, with the game's own AI playing the two people, and renders
  the sound offline. A video can be re-made in three minutes after any change.
  The agents used contact sheets of the frames to check the cut: two problems
  were found this way and fixed before upload (a caption covering the board,
  and a 40-second stretch with no captions).
- **Bugs caught by the loop of build, play, measure.** Some examples:
  - Puppets that were far too small on screen: every distance was rescaled by one constant.
  - A frame loop frozen by audio that had not started yet.
  - Endless draws when both sides stood still: a damage tiebreak and an idle timer.
  - The daily board resetting at UTC midnight instead of local midnight.

## A bug only a long test could find

Reading the event brief again ("remaining responsive during sustained use"), the
agent wrote a soak test (`scripts/booth-soak.mjs`). It plays hours of booth
time with real key presses and samples memory every 15 minutes. Its first run
showed GPU textures growing from 17 to 188 in 30 minutes. The agent then traced
the growth to `Renderer.setCast`: it removed the old puppets from the scene, but
never freed them. The fix was `Puppet.dispose()`. To confirm it, the test was run
once with the fix turned off (the leak came back) and then for 4 hours with the
fix on: 115 bouts, a flat heap, and 18 textures from start to end. The test
also checks that the new second-screen board page shows exactly what the booth
saved.

## What did not work

- **Junie on the free tier** could not run during our session: the provider was
  overloaded for more than five minutes on two tries. We switched agents inside
  the same IDE (JetBrains Air lets you choose Junie, Codex or Claude) and carried on.
- **Driving the browser preview in real time** was unreliable for testing,
  because a background tab pauses `requestAnimationFrame`. A development-only
  `__booth.run(seconds)` hook that steps the simulation directly fixed this, and
  it later became the base of the video recorder.
