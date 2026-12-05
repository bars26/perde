import { describe, expect, it } from "vitest";
import { addRun, afterMatch, BOARD_SIZE, cleanInitials, countBout, cpuLevel, cycle, freshBoard, qualifies, type Seat } from "../src/booth-rules";

const human = (streak = 0, character = 0): Seat => ({ human: true, streak, character });
const cpu = (character = 0): Seat => ({ human: false, streak: 0, character });

describe("winner stays", () => {
  it("the winner keeps the seat and adds a win; the loser's seat empties", () => {
    const r = afterMatch([human(2), human(0, 3)], 0);
    expect(r.seats[0]).toEqual(human(3));
    expect(r.seats[1].human).toBe(false);
    expect(r.endedRun).toBeNull(); // the loser had no run yet
  });

  it("a champion who loses ends a run worth recording", () => {
    const r = afterMatch([human(4), human(0)], 1);
    expect(r.endedRun).toEqual({ side: 0, streak: 4 });
    expect(r.seats[1].streak).toBe(1);
  });

  it("the computer never builds a streak", () => {
    const r = afterMatch([human(1), cpu(2)], 1);
    expect(r.seats[1].streak).toBe(0);
    expect(r.endedRun).toEqual({ side: 0, streak: 1 });
  });

  it("the computer climbs the ladder with the champion's run and stops at the top", () => {
    expect(cpuLevel(0, 5)).toBe(0);
    expect(cpuLevel(3, 5)).toBe(3);
    expect(cpuLevel(9, 5)).toBe(4);
  });
});

describe("the day's board", () => {
  it("keeps the longest runs, earlier first on ties, and only five", () => {
    let b = freshBoard(null, "2027-01-10");
    for (const [i, s] of [3, 1, 5, 3, 2, 4].entries()) b = addRun(b, `p${i}`, s, i);
    expect(b.entries.map((e) => e.streak)).toEqual([5, 4, 3, 3, 2]);
    expect(b.entries[2].initials).toBe("P0A");
    expect(b.entries).toHaveLength(BOARD_SIZE);
    expect(qualifies(b, 2)).toBe(false);
    expect(qualifies(b, 3)).toBe(true);
    expect(qualifies(freshBoard(null, "x"), 0)).toBe(false);
  });

  it("starts empty on a new day", () => {
    const b = addRun(freshBoard(null, "2027-01-10"), "ABC", 2, 0);
    expect(freshBoard(b, "2027-01-10").entries).toHaveLength(1);
    expect(freshBoard(b, "2027-01-11").entries).toHaveLength(0);
  });

  it("counts bouts without changing the old board, and restarts at 0 on a new day", () => {
    const b = freshBoard(null, "2027-01-10");
    expect(b.bouts).toBe(0);
    const c = countBout(countBout(b));
    expect(c.bouts).toBe(2);
    expect(b.bouts).toBe(0);
    expect(freshBoard(c, "2027-01-10").bouts).toBe(2);
    expect(freshBoard(c, "2027-01-11").bouts).toBe(0);
  });

  it("treats a board saved before bouts were counted as 0", () => {
    const old = { day: "2027-01-10", entries: [{ initials: "ABC", streak: 2, at: 0 }] } as unknown as Parameters<typeof freshBoard>[0];
    const b = freshBoard(old, "2027-01-10");
    expect(b.bouts).toBe(0);
    expect(b.entries).toHaveLength(1);
    expect(countBout(b).bouts).toBe(1);
  });

  it("initials are three letters or digits", () => {
    expect(cleanInitials("jo!")).toBe("JOA");
    expect(cleanInitials("abcd")).toBe("ABC");
    expect(cycle("A", -1)).toBe("9");
    expect(cycle("Z", 1)).toBe("0");
  });
});
