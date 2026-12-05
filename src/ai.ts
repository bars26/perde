// Computer opponents. Each looks at the fight only every few frames (its
// reaction time), picks a plan, and holds the buttons for that plan until it
// looks again. Personalities differ in how close they like to be, how often
// they guard, jump or swing heavy, and how they use the lamp.
import { type Buttons, type Fight, heightOf, halfWidthOf, K, MOVES, NO_BUTTONS, scaleOf } from "./fight";

export type Profile = {
  reaction: number; // frames between looks
  aggression: number; // 0..1: how readily it closes in and attacks
  guard: number; // 0..1: chance to guard an attack it sees coming
  jump: number; // 0..1: how often it jumps in
  heavy: number; // 0..1: share of heavy attacks
  lamp: "big" | "small" | "swing"; // big: stays by the lamp; small: stays at the screen; swing: grows to strike
  mistakes: number; // 0..1: chance to do something careless on a look
};

/** A small deterministic random source, so fights can be replayed in tests. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Brain {
  private wait = 0;
  private held: Buttons = { ...NO_BUTTONS };
  private tap = false; // the current plan presses an attack once, then lets go

  constructor(private readonly p: Profile, private readonly rand: () => number) {}

  think(fight: Fight, me: number): Buttons {
    const f = fight.fighters[me], o = fight.fighters[1 - me];
    if (this.tap) {
      // Release the attack button the frame after pressing it, so the next press counts.
      this.tap = false;
      this.held = { ...this.held, light: false, heavy: false };
    }
    if (--this.wait > 0) return this.held;
    this.wait = Math.max(1, Math.round(this.p.reaction * (0.7 + 0.6 * this.rand())));
    const r = this.rand;
    const dx = o.x - f.x, dist = Math.abs(dx), toward = Math.sign(dx) || 1;
    const reachL = halfWidthOf(f) + MOVES.light.reach * K * scaleOf(f) + halfWidthOf(o) * 0.8;
    const reachH = halfWidthOf(f) + MOVES.heavy.reach * K * scaleOf(f) + halfWidthOf(o) * 0.8;
    const theirReach = halfWidthOf(o) + MOVES.heavy.reach * K * scaleOf(o) + halfWidthOf(f);
    const threatened = o.state === "attack" && dist < theirReach + 0.6 * K;
    const b: Buttons = { ...NO_BUTTONS };

    // The lamp.
    if (this.p.lamp === "big") b.grow = r() < 0.9;
    else if (this.p.lamp === "small") b.grow = r() < 0.08;
    else b.grow = dist < reachH + 1.5 * K && r() < 0.7;

    if (f.state === "ko" || f.state === "win" || !fight.fighting) {
      this.held = b;
      return b;
    }
    if (r() < this.p.mistakes) {
      // A careless moment: wander or swing at nothing.
      b.left = r() < 0.5;
      b.right = !b.left;
      if (r() < 0.3) {
        b.light = true;
        this.tap = true;
      }
      this.held = b;
      return b;
    }
    if (threatened && r() < this.p.guard) {
      b.guard = true;
      this.wait = Math.max(this.wait, 10);
    } else if (dist <= reachL && r() < 0.35 + 0.6 * this.p.aggression) {
      if (r() < this.p.heavy) b.heavy = true;
      else b.light = true;
      this.tap = true;
    } else if (dist <= reachH && r() < this.p.heavy * (0.5 + this.p.aggression)) {
      b.heavy = true;
      this.tap = true;
    } else if (f.y <= o.y + 0.01 && dist < reachH + 3 * K && dist > reachL && r() < this.p.jump * 0.5) {
      // Jump in and kick on the way down.
      b.jump = true;
      if (toward > 0) b.right = true;
      else b.left = true;
      this.wait = 14;
    } else if (f.y > o.y + 0.5 * K && dist < reachH + K) {
      b.light = true; // an air attack while coming down
      this.tap = true;
    } else {
      // Footsies: close in, or step back out of their reach.
      const want = this.p.aggression > r() ? reachL * 0.9 : theirReach + 0.8 * K;
      if (dist > want + 0.3 * K) toward > 0 ? (b.right = true) : (b.left = true);
      else if (dist < want - 0.3 * K && r() < 0.6) toward > 0 ? (b.left = true) : (b.right = true);
      else if (o.state === "attack" || r() < this.p.guard * 0.3) b.guard = true;
    }
    // Never stand inside the other puppet's head height while it jumps on us: guard instead.
    if (o.y > f.y + heightOf(f) * 0.3 && dist < theirReach && r() < this.p.guard) {
      b.guard = true;
      b.light = b.heavy = false;
    }
    this.held = b;
    return b;
  }
}
