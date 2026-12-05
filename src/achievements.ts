// OpenGame achievements, worked out from the save alone so they can be checked
// (and re-sent) at any time. Ids match opengame.json.
import type { Save } from "./save";

export type Achievement = { id: string; title: string; description: string; earned: (s: Save) => boolean };

export const ACHIEVEMENTS: Achievement[] = [
  { id: "first-bout", title: "First bout", description: "Win your first arcade fight.", earned: (s) => s.best >= 1 },
  { id: "halfway", title: "Halfway up", description: "Beat three opponents in one arcade run.", earned: (s) => s.best >= 3 },
  { id: "last-act", title: "The last act", description: "Beat the Dragon and finish the arcade.", earned: (s) => s.best >= 5 || !!s.flags.finished },
  { id: "full-show", title: "The full show", description: "Finish the arcade on Normal.", earned: (s) => s.finishedNormal },
  { id: "untouched", title: "Untouched", description: "Win a round without being hit.", earned: (s) => !!s.flags.untouched },
  { id: "lamp-giant", title: "Giant in the lamp", description: "Knock out an opponent with a heavy blow from right beside the lamp.", earned: (s) => !!s.flags.giant },
  { id: "small-and-quick", title: "Small and quick", description: "Win a match without ever leaning far from the screen.", earned: (s) => !!s.flags.small },
];
