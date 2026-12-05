import { describe, expect, it } from "vitest";
import { Brain, rng } from "../src/ai";
import { HERO, LADDER } from "../src/cast";
import { type Buttons, Fight, K, NO_BUTTONS } from "../src/fight";

const press = (b: Partial<Buttons>): Buttons => ({ ...NO_BUTTONS, ...b });

/** Skips the round intro. */
function ready(f: Fight) {
  while (!f.fighting) f.step([NO_BUTTONS, NO_BUTTONS]);
}

/** Puts the two puppets within light-attack reach, facing each other. */
function close(f: Fight) {
  ready(f);
  f.fighters[0].x = 15;
  f.fighters[1].x = 15 + 1.3 * K;
}

/** Presses light for player 0 once, then waits until the move ends. */
function jab(f: Fight, defender: Buttons = NO_BUTTONS) {
  const hp = f.fighters[1].hp;
  f.step([press({ light: true }), defender]);
  for (let i = 0; i < 40; i++) f.step([NO_BUTTONS, defender]);
  return hp - f.fighters[1].hp;
}

describe("fight", () => {
  it("a light attack in reach hits", () => {
    const f = new Fight();
    close(f);
    expect(jab(f)).toBeGreaterThan(3);
  });

  it("guarding takes only chip damage", () => {
    const open = new Fight();
    close(open);
    const guarded = new Fight();
    close(guarded);
    const clean = jab(open);
    const chip = jab(guarded, press({ guard: true }));
    expect(chip).toBeGreaterThan(0);
    expect(chip).toBeLessThan(clean * 0.2);
  });

  it("out of reach, an attack whiffs", () => {
    const f = new Fight();
    ready(f);
    expect(jab(f)).toBe(0);
  });

  it("a bigger shadow hits harder and reaches further", () => {
    const small = new Fight();
    close(small);
    small.fighters[0].depth = 0;
    const big = new Fight();
    close(big);
    big.fighters[0].depth = 1;
    big.fighters[1].depth = 0;
    small.fighters[1].depth = 0;
    expect(jab(big)).toBeGreaterThan(jab(small) * 1.5);
    const far = new Fight();
    ready(far);
    far.fighters[0].x = 15;
    far.fighters[1].x = 15 + 2.2 * K;
    far.fighters[0].depth = 1;
    expect(jab(far)).toBeGreaterThan(0);
  });

  it("holding grow moves the puppet toward the lamp, letting go brings it back", () => {
    const f = new Fight();
    ready(f);
    for (let i = 0; i < 60; i++) f.step([press({ grow: true }), NO_BUTTONS]);
    expect(f.fighters[0].depth).toBe(1);
    for (let i = 0; i < 60; i++) f.step([NO_BUTTONS, NO_BUTTONS]);
    expect(f.fighters[0].depth).toBe(0);
  });

  it("a round is decided by time when nobody fights", () => {
    const f = new Fight();
    ready(f);
    f.fighters[1].hp = 50;
    for (let i = 0; i < 60 * 61; i++) f.step([NO_BUTTONS, NO_BUTTONS]);
    expect(f.fighters[0].wins).toBe(1);
  });

  it("a time-out with equal health goes to whoever dealt more damage", () => {
    const f = new Fight({ roundSeconds: 1 });
    ready(f);
    f.fighters[0].damageDealt = 3;
    for (let i = 0; i < 70; i++) f.step([NO_BUTTONS, NO_BUTTONS]);
    expect(f.fighters[0].wins).toBe(1);
  });

  it("easy mode softens hits on the player", () => {
    const normal = new Fight();
    close(normal);
    const easy = new Fight({ easyFor: 1 });
    close(easy);
    expect(jab(easy)).toBeLessThan(jab(normal));
  });
});

describe("computer opponents", () => {
  it("every opponent finishes matches against the hero with sane numbers", () => {
    for (const [n, c] of LADDER.entries()) {
      for (let seed = 1; seed <= 4; seed++) {
        const f = new Fight();
        const a = new Brain(HERO.ai, rng(seed * 31 + n));
        const b = new Brain(c.ai, rng(seed * 97 + n));
        let frames = 0;
        while (f.winner === null && frames < 60 * 60 * 8) {
          f.step([a.think(f, 0), b.think(f, 1)]);
          frames++;
          for (const p of f.fighters) {
            expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.hp)).toBe(true);
            expect(p.x).toBeGreaterThan(2);
            expect(p.x).toBeLessThan(30);
          }
        }
        expect(f.winner, `${c.id} seed ${seed}`).not.toBeNull();
      }
    }
  });

  it("the ladder gets harder: the hero bot beats the Watchman more often than the Dragon", () => {
    const winRate = (c: (typeof LADDER)[number]) => {
      let won = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const f = new Fight();
        const a = new Brain(HERO.ai, rng(seed));
        const b = new Brain(c.ai, rng(seed + 1000));
        let frames = 0;
        while (f.winner === null && frames++ < 60 * 60 * 8) f.step([a.think(f, 0), b.think(f, 1)]);
        if (f.winner === 0) won++;
      }
      return won / 12;
    };
    const rates = LADDER.map(winRate);
    console.log("hero win rate by opponent", LADDER.map((c, i) => `${c.id} ${rates[i].toFixed(2)}`).join(", "));
    expect(rates[0]).toBeGreaterThan(rates[4]);
  });
});
