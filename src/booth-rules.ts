// Rules of the event-booth mode, kept free of drawing and input so they can be tested.
//
// "Winner stays": whoever wins a match keeps the controller and their run of
// wins (streak) goes up; the loser hands over to the next person in the
// queue. Against the computer, each win brings a stronger opponent. When a
// run ends, its length can go on the day's board under three initials.

export type Entry = { initials: string; streak: number; at: number };
export type Board = { day: string; entries: Entry[]; bouts: number };

export const BOARD_SIZE = 5;
/** Where the booth keeps the day's board (localStorage), shared with the second-screen board page. */
export const BOARD_KEY = "perde.booth.v1";

/** The local calendar day (the booth's own day, not UTC). */
export function today(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** The board for `day`: yesterday's board is cleared at the first read of a new day. A board saved before bouts were counted starts at 0. */
export function freshBoard(b: Board | null, day: string): Board {
  return b && b.day === day ? { ...b, bouts: b.bouts ?? 0 } : { day, entries: [], bouts: 0 };
}

/** One more bout played today. */
export function countBout(b: Board): Board {
  return { ...b, bouts: b.bouts + 1 };
}

/** True if a run of `streak` wins would make the board. */
export function qualifies(b: Board, streak: number): boolean {
  if (streak < 1) return false;
  return b.entries.length < BOARD_SIZE || streak > b.entries[b.entries.length - 1].streak;
}

/** Adds a finished run; longest first, earlier runs win ties, at most BOARD_SIZE kept. */
export function addRun(b: Board, initials: string, streak: number, at: number): Board {
  const entries = [...b.entries, { initials: cleanInitials(initials), streak, at }]
    .sort((x, y) => y.streak - x.streak || x.at - y.at)
    .slice(0, BOARD_SIZE);
  return { ...b, entries };
}

export function cleanInitials(s: string): string {
  return (s.toUpperCase().replace(/[^A-Z0-9]/g, "") + "AAA").slice(0, 3);
}

export type Seat = { human: boolean; streak: number; character: number };

/**
 * After a match: the winner keeps the seat and adds a win (a human only);
 * the loser's seat empties for the next challenger. Returns the new seats and
 * the run that just ended, if a human lost one worth recording.
 */
export function afterMatch(seats: [Seat, Seat], winner: 0 | 1): { seats: [Seat, Seat]; endedRun: { side: 0 | 1; streak: number } | null } {
  const loser = (1 - winner) as 0 | 1;
  const next: [Seat, Seat] = [{ ...seats[0] }, { ...seats[1] }];
  if (next[winner].human) next[winner].streak++;
  const endedRun = seats[loser].human && seats[loser].streak > 0 ? { side: loser, streak: seats[loser].streak } : null;
  next[loser] = { human: false, streak: 0, character: seats[loser].character };
  return { seats: next, endedRun };
}

/** The computer's level when it is the challenger: one step up the ladder per win in the champion's run. */
export function cpuLevel(championStreak: number, ladder: number): number {
  return Math.min(ladder - 1, championStreak);
}

/** Letter cycling for initials entry with a stick or arrow keys. */
export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
export function cycle(ch: string, by: number): string {
  const i = LETTERS.indexOf(ch);
  return LETTERS[(((i < 0 ? 0 : i) + by) % LETTERS.length + LETTERS.length) % LETTERS.length];
}
