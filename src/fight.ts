// The fight itself, with no drawing: two puppets on a shadow screen, one
// fixed step at a time. Each puppet can lean back toward the lamp ("grow"):
// its shadow gets bigger, so it reaches further and hits harder, but it is
// slower and easier to hit. Pressed against the screen it is small and quick.

export const WORLD = { w: 32, h: 18 };
export const FLOOR = 2.4; // ground line on the screen
export const LEFT = 2.2;
export const RIGHT = 29.8;
export const DT = 1 / 60;
export const ROUND_SECONDS = 60;
export const ROUNDS_TO_WIN = 2;

/** Size unit: every distance below was tuned for a 2.5-tall puppet, then scaled up to fill the screen. */
export const K = 1.84;
const GRAVITY = 40 * K;
const JUMP_V = 14 * K;
const WALK = 6.2 * K;
const HEIGHT = 2.5 * K; // standing height at depth 0
const HALF_W = 0.42 * K;
const GROW_RATE = 1.6; // depth per second while growing
const SHRINK_RATE = 1.2;

export type Buttons = { left: boolean; right: boolean; jump: boolean; guard: boolean; light: boolean; heavy: boolean; grow: boolean };
export const NO_BUTTONS: Buttons = { left: false, right: false, jump: false, guard: false, light: false, heavy: false, grow: false };

export type MoveName = "light" | "heavy" | "air";
type Move = { startup: number; active: number; recovery: number; dmg: number; reach: number; low: number; high: number; knock: number; stun: number; lift: number };
export const MOVES: Record<MoveName, Move> = {
  // Frames at 60 per second. reach is in units of a 2.5-tall puppet (times K); low and high are fractions of the height.
  light: { startup: 5, active: 3, recovery: 9, dmg: 5, reach: 1.15, low: 0.45, high: 0.8, knock: 3, stun: 15, lift: 0 },
  heavy: { startup: 13, active: 4, recovery: 20, dmg: 12, reach: 1.55, low: 0.25, high: 0.7, knock: 8, stun: 24, lift: 6 },
  air: { startup: 4, active: 8, recovery: 6, dmg: 7, reach: 1.1, low: 0.05, high: 0.55, knock: 4, stun: 17, lift: 0 },
};

export type State = "idle" | "walk" | "air" | "guard" | "attack" | "hitstun" | "blockstun" | "ko" | "win";

export type Fighter = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  depth: number; // 0: against the screen (small, quick) .. 1: by the lamp (big, strong)
  state: State;
  move: MoveName | null;
  moveT: number; // frames since the move started
  hitDone: boolean;
  stun: number; // frames of hit or block stun left
  wins: number;
  jumpHeld: boolean;
  attackHeld: boolean;
  combo: number; // hits taken in a row without recovering
  damageDealt: number;
};

export type FightEvent =
  | { type: "hit"; by: number; x: number; y: number; power: number; move: MoveName; ko: boolean }
  | { type: "block"; by: number; x: number; y: number }
  | { type: "whiff"; by: number; move: MoveName }
  | { type: "jump"; by: number }
  | { type: "land"; by: number }
  | { type: "round"; winner: number | null }
  | { type: "match"; winner: number };

export type Options = { easyFor?: number | null; damageScale?: number; roundSeconds?: number; roundsToWin?: number };

/** Size of a puppet's shadow: 1 against the screen, about 1.8 by the lamp. */
export const scaleOf = (f: Fighter) => 1 + 0.8 * f.depth;
const speedOf = (f: Fighter) => 1.2 - 0.5 * f.depth;
const dealtOf = (f: Fighter) => 0.8 + 0.7 * f.depth;
const takenOf = (f: Fighter) => 0.85 + 0.45 * f.depth;
export const heightOf = (f: Fighter) => HEIGHT * scaleOf(f) * (f.state === "guard" ? 0.78 : 1);
export const halfWidthOf = (f: Fighter) => HALF_W * scaleOf(f);

export function newFighter(x: number, facing: 1 | -1): Fighter {
  return {
    x, y: FLOOR, vx: 0, vy: 0, facing, hp: 100, depth: 0.2, state: "idle", move: null, moveT: 0,
    hitDone: false, stun: 0, wins: 0, jumpHeld: false, attackHeld: false, combo: 0, damageDealt: 0,
  };
}

/** The striking box of a move, if it is in its active frames now. */
export function hitbox(f: Fighter): { x0: number; x1: number; y0: number; y1: number } | null {
  if (f.state !== "attack" || !f.move) return null;
  const m = MOVES[f.move];
  if (f.moveT < m.startup || f.moveT >= m.startup + m.active) return null;
  const s = scaleOf(f), h = HEIGHT * s;
  const near = f.x + f.facing * HALF_W * s * 0.5;
  const far = f.x + f.facing * (HALF_W * s + m.reach * K * s);
  return { x0: Math.min(near, far), x1: Math.max(near, far), y0: f.y + m.low * h, y1: f.y + m.high * h };
}

export class Fight {
  fighters: [Fighter, Fighter];
  round = 1;
  timer: number;
  frame = 0;
  hitstop = 0; // frames the whole fight freezes after a hit, for weight
  roundOver = 0; // frames left of the pause after a KO or time-out (0 while fighting)
  intro = 90; // frames before a round starts
  winner: number | null = null; // match winner
  events: FightEvent[] = [];
  readonly opts: Options;

  constructor(opts: Options = {}) {
    this.opts = opts;
    this.timer = opts.roundSeconds ?? ROUND_SECONDS;
    this.fighters = [newFighter(10, 1), newFighter(22, -1)];
  }

  clone(): Fight {
    const c = Object.create(Fight.prototype) as Fight;
    Object.assign(c, this);
    c.fighters = [{ ...this.fighters[0] }, { ...this.fighters[1] }];
    c.events = [];
    return c;
  }

  get fighting() {
    return this.intro === 0 && this.roundOver === 0 && this.winner === null;
  }

  step(input: [Buttons, Buttons]) {
    this.events = [];
    this.frame++;
    if (this.winner !== null) {
      for (const f of this.fighters) this.physics(f);
      return;
    }
    if (this.intro > 0) {
      this.intro--;
      for (const f of this.fighters) this.physics(f);
      return;
    }
    if (this.roundOver > 0) {
      if (--this.roundOver === 0) this.nextRound();
      for (const f of this.fighters) this.physics(f);
      return;
    }
    if (this.hitstop > 0) {
      this.hitstop--;
      return;
    }
    this.timer = Math.max(0, this.timer - DT);
    for (let i = 0; i < 2; i++) this.control(i, input[i]);
    for (const f of this.fighters) this.physics(f);
    this.separate();
    for (let i = 0; i < 2; i++) this.strike(i);
    this.endIfDecided();
  }

  private control(i: number, b: Buttons) {
    const f = this.fighters[i], o = this.fighters[1 - i];
    const grounded = f.y <= FLOOR + 1e-6;
    // Depth: hold grow to lean back into the light; let go to drift back to the screen.
    if (f.state !== "ko") f.depth = clamp(f.depth + (b.grow ? GROW_RATE : -SHRINK_RATE) * DT, 0, 1);

    if (f.state === "hitstun" || f.state === "blockstun") {
      if (--f.stun <= 0) {
        f.state = grounded ? "idle" : "air";
        f.combo = 0;
      }
      return;
    }
    if (f.state === "attack" && f.move) {
      f.moveT++;
      const m = MOVES[f.move];
      if (f.moveT === m.startup + m.active && !f.hitDone) this.events.push({ type: "whiff", by: i, move: f.move });
      const done = f.moveT >= m.startup + m.active + m.recovery;
      const landed = f.move === "air" && grounded && f.moveT > 1;
      if (done || landed) {
        f.state = grounded ? "idle" : "air";
        f.move = null;
      } else if (grounded) f.vx *= 0.7;
      return;
    }
    // Face the other puppet.
    if (grounded) f.facing = o.x >= f.x ? 1 : -1;

    const attack = (b.light || b.heavy) && !f.attackHeld;
    f.attackHeld = b.light || b.heavy;
    if (attack) {
      f.move = grounded ? (b.heavy ? "heavy" : "light") : "air";
      f.state = "attack";
      f.moveT = 0;
      f.hitDone = false;
      if (grounded) f.vx = 0;
      return;
    }
    if (!grounded) {
      f.state = "air";
      f.jumpHeld = b.jump;
      return;
    }
    if (b.guard) {
      f.state = "guard";
      f.vx = 0;
      f.jumpHeld = b.jump;
      return;
    }
    if (b.jump && !f.jumpHeld) {
      f.vy = JUMP_V * (1 - 0.18 * f.depth);
      f.vx = ((b.right ? 1 : 0) - (b.left ? 1 : 0)) * WALK * speedOf(f);
      f.state = "air";
      f.jumpHeld = true;
      this.events.push({ type: "jump", by: i });
      return;
    }
    f.jumpHeld = b.jump;
    const dir = (b.right ? 1 : 0) - (b.left ? 1 : 0);
    // Walking backward is a little slower, as in most fighters.
    const back = dir !== 0 && dir !== f.facing;
    f.vx = dir * WALK * speedOf(f) * (back ? 0.8 : 1);
    f.state = dir ? "walk" : "idle";
  }

  private physics(f: Fighter) {
    const wasAir = f.y > FLOOR + 1e-6;
    if (wasAir || f.vy > 0) f.vy -= GRAVITY * DT;
    f.x += f.vx * DT;
    f.y += f.vy * DT;
    if (f.y <= FLOOR) {
      f.y = FLOOR;
      if (wasAir) {
        f.vy = 0;
        if (f.state === "air") {
          f.state = "idle";
          f.vx = 0;
        }
        this.events.push({ type: "land", by: this.fighters.indexOf(f) });
      }
      if (f.state === "hitstun" || f.state === "blockstun" || f.state === "ko") f.vx *= 0.86;
    }
    const hw = halfWidthOf(f);
    f.x = clamp(f.x, LEFT + hw, RIGHT - hw);
  }

  /** Puppets do not pass through each other on the ground. */
  private separate() {
    const [a, b] = this.fighters;
    const overlapY = Math.min(a.y + heightOf(a), b.y + heightOf(b)) - Math.max(a.y, b.y);
    if (overlapY <= 0) return;
    const min = halfWidthOf(a) + halfWidthOf(b);
    const dx = b.x - a.x;
    if (Math.abs(dx) >= min) return;
    const push = (min - Math.abs(dx)) / 2;
    const s = dx >= 0 ? 1 : -1;
    a.x -= s * push;
    b.x += s * push;
    for (const f of this.fighters) {
      const hw = halfWidthOf(f);
      f.x = clamp(f.x, LEFT + hw, RIGHT - hw);
    }
  }

  private strike(i: number) {
    const f = this.fighters[i], o = this.fighters[1 - i];
    const box = hitbox(f);
    if (!box || f.hitDone || !f.move || o.state === "ko") return;
    const hw = halfWidthOf(o), h = heightOf(o);
    if (box.x1 < o.x - hw || box.x0 > o.x + hw || box.y1 < o.y || box.y0 > o.y + h) return;
    f.hitDone = true;
    const m = MOVES[f.move];
    const blocked = o.state === "guard" && o.facing === (f.x >= o.x ? 1 : -1);
    const hx = (Math.max(box.x0, o.x - hw) + Math.min(box.x1, o.x + hw)) / 2;
    const hy = (Math.max(box.y0, o.y) + Math.min(box.y1, o.y + h)) / 2;
    if (blocked) {
      o.state = "blockstun";
      o.stun = Math.round(m.stun * 0.6);
      o.vx = f.facing * m.knock * K * 0.6;
      o.hp = Math.max(1, o.hp - m.dmg * 0.12);
      this.hitstop = 3;
      this.events.push({ type: "block", by: i, x: hx, y: hy });
      return;
    }
    let dmg = m.dmg * dealtOf(f) * takenOf(o) * (this.opts.damageScale ?? 1);
    // Easy mode: the player's puppet takes less and deals a little more.
    if (this.opts.easyFor === 1 - i) dmg *= 0.6;
    if (this.opts.easyFor === i) dmg *= 1.15;
    // Long combos lose force, so nobody is stun-locked to the end.
    dmg *= Math.max(0.4, 1 - 0.15 * o.combo);
    o.hp = Math.max(0, o.hp - dmg);
    o.combo++;
    f.damageDealt += dmg;
    o.move = null;
    o.stun = m.stun;
    o.vx = f.facing * m.knock * K * (0.7 + 0.5 * f.depth) / (0.8 + 0.4 * o.depth);
    if (m.lift) o.vy = m.lift * K;
    o.state = o.hp <= 0 ? "ko" : "hitstun";
    if (o.state === "ko") {
      o.vy = 9 * K;
      o.vx = f.facing * 9 * K;
    }
    this.hitstop = f.move === "heavy" ? 7 : 4;
    this.events.push({ type: "hit", by: i, x: hx, y: hy, power: dmg, move: f.move, ko: o.state === "ko" });
  }

  private endIfDecided() {
    const [a, b] = this.fighters;
    let winner: number | null | undefined;
    if (a.hp <= 0 && b.hp <= 0) winner = null;
    else if (b.hp <= 0) winner = 0;
    else if (a.hp <= 0) winner = 1;
    else if (this.timer <= 0) {
      // On time, more health wins; on equal health, more damage dealt; a true tie is a draw.
      if (a.hp !== b.hp) winner = a.hp > b.hp ? 0 : 1;
      else winner = a.damageDealt === b.damageDealt ? null : a.damageDealt > b.damageDealt ? 0 : 1;
    }
    if (winner === undefined) return;
    if (winner !== null) {
      this.fighters[winner].wins++;
      this.fighters[winner].state = "win";
      this.fighters[winner].move = null;
    }
    this.events.push({ type: "round", winner });
    const champ = this.fighters.findIndex((f) => f.wins >= (this.opts.roundsToWin ?? ROUNDS_TO_WIN));
    if (champ >= 0) {
      this.winner = champ;
      this.events.push({ type: "match", winner: champ });
    } else this.roundOver = 150;
  }

  private nextRound() {
    this.round++;
    this.timer = this.opts.roundSeconds ?? ROUND_SECONDS;
    this.intro = 90;
    const wins = this.fighters.map((f) => f.wins);
    this.fighters = [newFighter(10, 1), newFighter(22, -1)];
    this.fighters[0].wins = wins[0];
    this.fighters[1].wins = wins[1];
  }
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
