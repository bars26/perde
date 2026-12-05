// Gamepads (standard mapping): stick or d-pad to move, up to jump, down to
// guard; A light, X heavy, B guard, Y jump; any shoulder button or trigger
// leans toward the lamp.
import { type Buttons, NO_BUTTONS } from "./fight";

const DEAD = 0.45;

export function padButtons(p: Gamepad | null | undefined): Buttons | null {
  if (!p || !p.connected) return null;
  const btn = (i: number) => !!p.buttons[i]?.pressed;
  const ax = p.axes[0] ?? 0, ay = p.axes[1] ?? 0;
  return {
    left: ax < -DEAD || btn(14),
    right: ax > DEAD || btn(15),
    jump: ay < -0.7 || btn(12) || btn(3),
    guard: ay > 0.7 || btn(13) || btn(1),
    light: btn(0),
    heavy: btn(2),
    grow: btn(4) || btn(5) || btn(6) || btn(7),
  };
}

/** Connected gamepads in slot order (gaps removed). */
export function pads(): Gamepad[] {
  return (navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p && p.connected);
}

/** Buttons of the n-th connected pad, or none. */
export function readPad(n: number): Buttons {
  return padButtons(pads()[n]) ?? { ...NO_BUTTONS };
}

/** Either set of buttons held. */
export function merge(a: Buttons, b: Buttons): Buttons {
  const out = { ...a };
  for (const k of Object.keys(out) as (keyof Buttons)[]) out[k] = a[k] || b[k];
  return out;
}

/** True on frames where a face or start button of pad n goes down (edge, not hold). */
export class PadEdges {
  private prev: boolean[][] = [];
  /** Returns, per connected pad, the indices of buttons pressed since the last call. */
  poll(): number[][] {
    return pads().map((p, n) => {
      const now = p.buttons.map((b) => b.pressed);
      const before = this.prev[n] ?? [];
      this.prev[n] = now;
      return now.flatMap((d, i) => (d && !before[i] ? [i] : []));
    });
  }
}
