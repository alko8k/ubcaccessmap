/** Everything a player can change about their character. Saved in this browser only. */
export const SKINS = ["#ffe0c7", "#f1c19b", "#d99a6c", "#b87645", "#8a5230", "#573220"] as const;
export const HAIR_COLORS = ["#1c1512", "#4a2c1a", "#8a5a2b", "#d8a848", "#b5472a", "#9aa0a8", "#e06aa8", "#3f6fe0"] as const;
export const CLOTH_COLORS = ["#1d4ed8", "#e2452f", "#ffc82e", "#2f9e63", "#2fa39b", "#8b4fd0", "#f28ab2", "#f4f1ea", "#7b8494", "#23304d"] as const;

export const HAIR_STYLES = ["short", "long", "bun", "curly", "none"] as const;
export const HEADWEAR = ["none", "cap", "toque", "hijab"] as const;
export const BOTTOMS = ["pants", "shorts", "skirt"] as const;
export const MOVES = ["walking", "wheelchair", "cane"] as const;

export type Avatar = {
  skin: string;
  hair: (typeof HAIR_STYLES)[number];
  hairColor: string;
  headwear: (typeof HEADWEAR)[number];
  headwearColor: string;
  top: string;
  bottoms: (typeof BOTTOMS)[number];
  bottomsColor: string;
  backpack: boolean;
  backpackColor: string;
  glasses: boolean;
  umbrella: boolean;
  moves: (typeof MOVES)[number];
};

export const DEFAULT_AVATAR: Avatar = {
  skin: "#b87645",
  hair: "short",
  hairColor: "#1c1512",
  headwear: "cap",
  headwearColor: "#e2452f",
  top: "#1d4ed8",
  bottoms: "pants",
  bottomsColor: "#23304d",
  backpack: true,
  backpackColor: "#ffc82e",
  glasses: false,
  umbrella: true,
  moves: "walking",
};

const choices: { [K in keyof Avatar]: readonly Avatar[K][] } = {
  skin: SKINS,
  hair: HAIR_STYLES,
  hairColor: HAIR_COLORS,
  headwear: HEADWEAR,
  headwearColor: CLOTH_COLORS,
  top: CLOTH_COLORS,
  bottoms: BOTTOMS,
  bottomsColor: CLOTH_COLORS,
  backpack: [true, false],
  backpackColor: CLOTH_COLORS,
  glasses: [true, false],
  umbrella: [true, false],
  moves: MOVES,
};

/** Keeps the choices that are still on offer and fills the rest with defaults. */
export function cleanAvatar(value: unknown): Avatar {
  const saved = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const entries = Object.entries(choices).map(([key, options]) => [
    key,
    (options as readonly unknown[]).includes(saved[key])
      ? saved[key]
      : DEFAULT_AVATAR[key as keyof Avatar],
  ]);
  return Object.fromEntries(entries) as Avatar;
}

/** A random look. How someone gets around is theirs to choose, so it stays as it is. */
export function randomAvatar(current: Avatar, random: () => number = Math.random): Avatar {
  const entries = Object.entries(choices).map(([key, options]) => [
    key,
    options[Math.floor(random() * options.length)],
  ]);
  return { ...(Object.fromEntries(entries) as Avatar), umbrella: current.umbrella, moves: current.moves };
}
