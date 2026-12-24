/** Looks the player can lay over the 3D world. Panels, buttons, rank medals, and routes stay as they are. */
export const FILTERS = {
  none: { name: "None", about: "The campus as it is." },
  pixel: { name: "Pixel art", about: "Chunky pixels with outlines, like a modern indie game." },
  console: { name: "8-bit console", about: "Bright, dithered colours, like a cartridge game." },
  handheld: { name: "Handheld", about: "Four shades of green, like an old pocket console." },
  comic: { name: "Comic book", about: "Ink outlines, flat colour, and printed dots in the shade." },
  sketch: { name: "Pencil sketch", about: "Graphite lines and hatching on paper." },
  paint: { name: "Watercolour", about: "Soft brush dabs on rough paper." },
  toy: { name: "Tiny world", about: "Blurred edges and bright colour, like a model campus." },
  film: { name: "Old film", about: "Warm, faded, and grainy." },
  neon: { name: "Neon", about: "Glowing outlines in the dark." },
} as const;

export type FilterName = keyof typeof FILTERS;
export const FILTER_NAMES = Object.keys(FILTERS) as FilterName[];
export const cleanFilter = (value: unknown): FilterName => FILTER_NAMES.find((name) => name === value) ?? "none";
export const nextFilter = (name: FilterName) => FILTER_NAMES[(FILTER_NAMES.indexOf(name) + 1) % FILTER_NAMES.length];
