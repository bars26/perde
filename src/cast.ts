// The puppets. Names are plain English words for the characters of a
// travelling shadow theatre; colours are their leather.
import type { Profile } from "./ai";

export type Look = {
  coat: string;
  trim: string;
  sash: string;
  legs: string;
  hat: "cap" | "turban" | "helmet" | "horns" | "crest" | "hood";
  hatColor: string;
  beard: boolean;
  weapon: "lantern" | "staff" | "clubs" | "jug" | "claw" | "fire";
};

export type Character = { id: string; name: string; title: string; look: Look; ai: Profile; line: string };

export const HERO: Character = {
  id: "wanderer",
  name: "The Wanderer",
  title: "a lantern-bearer on the road",
  look: { coat: "#2f6f8f", trim: "#d8a24a", sash: "#b3302a", legs: "#4f7a3a", hat: "cap", hatColor: "#b3302a", beard: false, weapon: "lantern" },
  ai: { reaction: 10, aggression: 0.55, guard: 0.5, jump: 0.3, heavy: 0.35, lamp: "swing", mistakes: 0.08 },
  line: "",
};

/** The arcade ladder, easiest first. */
export const LADDER: Character[] = [
  {
    id: "watchman",
    name: "The Watchman",
    title: "keeps the gate, and his staff",
    look: { coat: "#6b5a3a", trim: "#c9b27a", sash: "#3d4f6b", legs: "#3d4f6b", hat: "helmet", hatColor: "#8a8f96", beard: true, weapon: "staff" },
    ai: { reaction: 26, aggression: 0.3, guard: 0.25, jump: 0.05, heavy: 0.3, lamp: "small", mistakes: 0.25 },
    line: "Nobody passes the gate after dark.",
  },
  {
    id: "juggler",
    name: "The Juggler",
    title: "never still for a moment",
    look: { coat: "#c0482c", trim: "#f0c64a", sash: "#2c7a5a", legs: "#f0c64a", hat: "crest", hatColor: "#2c7a5a", beard: false, weapon: "clubs" },
    ai: { reaction: 18, aggression: 0.6, guard: 0.3, jump: 0.55, heavy: 0.15, lamp: "small", mistakes: 0.15 },
    line: "Catch!",
  },
  {
    id: "carrier",
    name: "The Water-Carrier",
    title: "slow, patient and very strong",
    look: { coat: "#3a6f78", trim: "#a8d0d0", sash: "#8a5a2c", legs: "#5a4a3a", hat: "turban", hatColor: "#e8dcc0", beard: true, weapon: "jug" },
    ai: { reaction: 15, aggression: 0.4, guard: 0.6, jump: 0.1, heavy: 0.6, lamp: "big", mistakes: 0.1 },
    line: "One jug at a time.",
  },
  {
    id: "djinn",
    name: "The Djinn",
    title: "out of the bottle, out of patience",
    look: { coat: "#5a3a8f", trim: "#7fd0e0", sash: "#d04a8a", legs: "#3a2a6f", hat: "horns", hatColor: "#7fd0e0", beard: false, weapon: "claw" },
    ai: { reaction: 11, aggression: 0.7, guard: 0.55, jump: 0.35, heavy: 0.4, lamp: "swing", mistakes: 0.06 },
    line: "Three wishes? I grant none.",
  },
  {
    id: "dragon",
    name: "The Dragon",
    title: "the last act, and the biggest shadow",
    look: { coat: "#2c6a3a", trim: "#e0a030", sash: "#a02a20", legs: "#1f4a2a", hat: "hood", hatColor: "#2c6a3a", beard: false, weapon: "fire" },
    ai: { reaction: 8, aggression: 0.75, guard: 0.7, jump: 0.3, heavy: 0.45, lamp: "swing", mistakes: 0.03 },
    line: "The lamp is mine.",
  },
];

export const byId = (id: string) => [HERO, ...LADDER].find((c) => c.id === id) ?? HERO;
