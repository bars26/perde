// Progress kept in the browser: how far up the ladder the player has come, and settings.

const KEY = "perde.v1";

export type Save = {
  beaten: number; // opponents beaten in the current arcade run (0..5)
  best: number; // most opponents ever beaten in one run
  finishedNormal: boolean;
  flags: Record<string, boolean>; // one-off feats for achievements
  music: boolean;
  sfx: boolean;
  easy: boolean;
};

export const FRESH: Save = { beaten: 0, best: 0, finishedNormal: false, flags: {}, music: true, sfx: true, easy: false };

export function loadSave(): Save {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<Save>;
      return {
        beaten: Math.max(0, Math.min(5, Number(s.beaten) || 0)),
        best: Math.max(0, Math.min(5, Number(s.best) || 0)),
        finishedNormal: !!s.finishedNormal,
        flags: typeof s.flags === "object" && s.flags ? s.flags : {},
        music: s.music !== false,
        sfx: s.sfx !== false,
        easy: !!s.easy,
      };
    }
  } catch {
    // Storage can be unavailable (private mode, blocked); play on without it.
  }
  return { ...FRESH, flags: {} };
}

export function writeSave(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // ignore: progress just won't persist
  }
}

/** Records an arcade win over the opponent at `index` of a ladder of `total`. */
export function recordArcadeWin(s: Save, index: number, total: number): Save {
  const beaten = Math.max(s.beaten, index + 1);
  const finished = beaten >= total;
  return {
    ...s,
    beaten: finished ? 0 : beaten, // a finished run starts over from the bottom
    best: Math.max(s.best, beaten),
    finishedNormal: s.finishedNormal || (finished && !s.easy),
    flags: { ...s.flags, ...(finished ? { finished: true } : {}) },
  };
}
