import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "../src/achievements";
import { FRESH, recordArcadeWin } from "../src/save";
import cfg from "../opengame.json";

const earned = (s: typeof FRESH) => ACHIEVEMENTS.filter((a) => a.earned(s)).map((a) => a.id);

describe("arcade progress", () => {
  it("climbs the ladder and starts over after the last fight", () => {
    let s = { ...FRESH, flags: {} };
    for (let i = 0; i < 4; i++) s = recordArcadeWin(s, i, 5);
    expect(s.beaten).toBe(4);
    expect(earned(s)).toEqual(["first-bout", "halfway"]);
    s = recordArcadeWin(s, 4, 5);
    expect(s.beaten).toBe(0);
    expect(s.best).toBe(5);
    expect(earned(s)).toEqual(["first-bout", "halfway", "last-act", "full-show"]);
  });

  it("finishing on easy does not count as the full show", () => {
    let s = { ...FRESH, flags: {}, easy: true };
    for (let i = 0; i < 5; i++) s = recordArcadeWin(s, i, 5);
    expect(earned(s)).toContain("last-act");
    expect(earned(s)).not.toContain("full-show");
  });

  it("achievement ids match opengame.json", () => {
    expect(cfg.achievements.map((a) => a.id)).toEqual(ACHIEVEMENTS.map((a) => a.id));
  });
});
