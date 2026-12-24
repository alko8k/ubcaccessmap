import type { CampusBuilding } from "./campusData.ts";
import { hash } from "./math.ts";

export const SURFACES = ["concrete", "panel", "brick", "stone", "wood", "metal"] as const;
const GROUNDS = ["same", "glazed", "open", "wall"] as const;
const PATTERNS = ["grid", "stagger", "slots", "fins", "louvres", "diamonds", "pairs"] as const;

/**
 * How a building's walls look. Lengths are metres; `win` is the share of each
 * bay and storey that is window, then how far up the storey the window starts.
 * Matched by eye to photos, so window counts are close, not surveyed.
 */
export type Style = {
  wall: string;
  surface: (typeof SURFACES)[number];
  /** Panels above and below each window. */
  accent?: string;
  frame: string;
  glass: string;
  bay: number;
  storey: number;
  win: [width: number, height: number, sill: number];
  panes: [across: number, up: number];
  depth?: number;
  pattern?: (typeof PATTERNS)[number];
  ground?: [kind: (typeof GROUNDS)[number], height: number];
  /** Walls shorter than this have no windows. */
  blankUnder?: number;
  roof?: string;
  /** A roof slab standing out past the walls: how far, and how thick. */
  eave?: [out: number, thick: number];
  /** Notched stone parapet. */
  battlements?: true;
};

const DARK = "#2b2f33";
const WHITE = "#e8e8e4";
const CLEAR = "#5f7f8c";
const style = (wall: string, surface: Style["surface"], bay: number, storey: number, win: Style["win"], panes: Style["panes"], more: Partial<Style> = {}): Style => ({
  wall, surface, bay, storey, win, panes, frame: DARK, glass: CLEAR, ...more,
});

const curtain = (glass: string, more: Partial<Style> = {}) => style("#9aa3a6", "metal", 3, 4, [0.97, 0.9, 0.02], [2, 2], { glass, frame: "#a9b1b4", accent: "#6f7f85", depth: 0.06, ...more });
const gothic = style("#a19e97", "stone", 3.9, 4.3, [0.52, 0.62, 0.2], [4, 3], { frame: "#3a3d3a", depth: 0.4, roof: "#5b6264", battlements: true });
const stucco = style("#d9d0bd", "concrete", 3.3, 3.9, [0.46, 0.56, 0.24], [3, 3], { frame: "#6d5a43", depth: 0.2 });
const siding = style("#b9b6aa", "wood", 3.4, 3.1, [0.4, 0.42, 0.34], [2, 1], { frame: WHITE, depth: 0.1, roof: "#5d5a55" });
const parkade = style("#b5a27c", "concrete", 8, 3.1, [0.95, 0.52, 0.42], [1, 1], { frame: "#b5a27c", glass: "#15171a", depth: 0.9 });
const tower = style("#c9c7c0", "panel", 3.2, 2.85, [0.6, 0.62, 0.22], [2, 1], { depth: 0.16 });

const BY_CODE: Record<string, Style> = {
  KLIB: curtain("#2f7f92", { bay: 2.6, storey: 4.1, win: [0.985, 0.96, 0.01], panes: [2, 1], frame: "#54797f", accent: "#3b5d64", ground: ["wall", 5.2], wall: "#8f9190", surface: "stone", eave: [2, 0.45] }),
  IBLC: style("#d6d2c6", "panel", 3.4, 4.6, [0.17, 0.74, 0.13], [1, 2], { glass: "#3f6f8c", depth: 0.25 }),
  CLCK: style("#8d877b", "concrete", 40, 40, [0, 0, 0], [1, 1]),
  BUCH: style("#d5d4cc", "brick", 1.7, 3.6, [0.94, 0.5, 0.42], [1, 2], { accent: "#6b7478", frame: "#dfe1de", glass: "#58707a", blankUnder: 20, depth: 0.1, eave: [0.7, 0.35] }),
  BUTO: style("#aaa295", "concrete", 2.75, 3.55, [0.62, 0.52, 0.28], [2, 1], { depth: 0.55, ground: ["open", 4.5] }),
  ANGU: curtain("#6d97a3", { bay: 1.5, storey: 4.1, panes: [1, 2], pattern: "fins", accent: "#a8b7b2", frame: "#dfe5e4", wall: "#dcdcd4", surface: "concrete", ground: ["open", 4.3] }),
  DLAM: style("#90867a", "panel", 4, 4, [0.62, 0.42, 0.3], [3, 1], { glass: "#4b6572" }),
  CHEM: style("#d9d8d2", "panel", 5.2, 4.3, [0.8, 0.56, 0.2], [4, 1], { pattern: "slots", depth: 0.22, glass: "#3b4448" }),
  CHPH: style("#a5a399", "panel", 6, 4.2, [0.96, 0.36, 0.44], [6, 1], { depth: 0.5 }),
  HENN: { ...stucco, wall: "#d6ccb2", bay: 4.6, win: [0.66, 0.5, 0.26], panes: [4, 3], frame: DARK },
  HEBB: style("#b9b4a6", "concrete", 3.6, 3.9, [0.7, 0.46, 0.32], [3, 1], { depth: 0.35 }),
  LSK: style("#b4aa96", "concrete", 3.3, 4.4, [0.86, 0.64, 0.24], [3, 2], { accent: "#8d8574", frame: "#d3d0c6", depth: 0.4 }),
  MATH: { ...stucco, wall: "#d8cfba", win: [0.5, 0.58, 0.22] },
  MATX: { ...stucco, wall: "#c5c1b7", frame: WHITE },
  GEOG: { ...stucco, wall: "#e3ddcb", bay: 3.8, win: [0.6, 0.54, 0.24], frame: "#8a6d45" },
  AUDI: { ...stucco, wall: "#ddd5c3" },
  AUDX: { ...stucco, wall: "#ddd5c3" },
  OAB: { ...stucco, wall: "#c7c6c0", frame: WHITE, win: [0.36, 0.54, 0.24] },
  LASR: style("#dddcd5", "panel", 3.4, 5.6, [0.55, 0.92, 0.04], [3, 3], { frame: WHITE, glass: "#476b80", ground: ["open", 3.4], depth: 0.3, eave: [2.2, 0.45] }),
  MUSC: style("#b3a08a", "panel", 5.4, 5.2, [0.14, 0.94, 0.03], [1, 3], { glass: "#3d6590", frame: "#b9b9b4", ground: ["glazed", 4.6] }),
  STAO: style("#e4e2da", "brick", 4.8, 3.9, [0.5, 0.48, 0.3], [2, 1], { frame: "#84898c", accent: "#9aa0a3" }),
  SRC: style("#965440", "brick", 5, 6.4, [0.92, 0.4, 0.56], [5, 2], { glass: "#5b7b80", ground: ["glazed", 5] }),
  MGYM: style("#e3e2dd", "concrete", 5.4, 7.2, [0.95, 0.62, 0.3], [6, 4], { frame: "#c9ccd0", glass: "#8b93a3", ground: ["same", 3.6], eave: [2.6, 0.5] }),
  NEST: style("#77706d", "metal", 2.1, 4.3, [0.36, 0.6, 0.24], [1, 2], { glass: "#3f7391", frame: "#aeb2b4", ground: ["glazed", 5.6] }),
  LIFE: style("#cfcac0", "concrete", 4.2, 4.6, [0.88, 0.66, 0.2], [3, 2], { glass: "#4b6b78", ground: ["glazed", 4.8] }),
  ALUM: curtain("#86a1ac", { bay: 0.5, storey: 5, win: [0.72, 0.98, 0.01], panes: [1, 1], frame: "#f0f2f2", wall: "#eceeee", ground: ["glazed", 4.2] }),
  AQUA: style("#e6e8e8", "metal", 1.6, 6, [0.93, 0.7, 0.16], [1, 2], { glass: "#8fb1ba", frame: WHITE, ground: ["glazed", 4], roof: "#e9eaea" }),
  BOOK: curtain("#55727c", { bay: 2.4, storey: 5, ground: ["glazed", 4.4], frame: "#c9ced0" }),
  ESB: curtain("#6fa9bf", { bay: 1.5, storey: 4.2, win: [0.96, 0.62, 0.2], panes: [1, 2], wall: "#e4e8e8", accent: "#c8d9de", frame: "#e9eeee", ground: ["glazed", 4.6] }),
  EOS: style("#cdbfa6", "concrete", 3.8, 3.9, [0.72, 0.44, 0.34], [3, 1]),
  BIOL: style("#cbc6b8", "concrete", 4.2, 4, [0.96, 0.44, 0.38], [3, 1], { frame: "#5b5148", glass: "#6d8a98", depth: 0.3 }),
  WESB: style("#e0dfd9", "panel", 1.6, 4, [0.66, 0.9, 0.05], [1, 2], { frame: WHITE, glass: "#3d5668", depth: 0.5 }),
  FSC: style("#a08468", "panel", 4.4, 3.95, [0.62, 0.46, 0.3], [3, 1], { glass: "#4d6b72", depth: 0.25 }),
  MCML: style("#c9c7bd", "concrete", 3, 3.8, [0.84, 0.5, 0.34], [2, 1], { accent: "#a3a49d", depth: 0.35 }),
  ICCS: curtain("#3c77ab", { bay: 3, storey: 4, win: [0.98, 0.56, 0.24], panes: [2, 1], wall: "#5788ad", accent: "#6f93ae", frame: "#8fa9bb" }),
  KAIS: curtain("#5d8a8f", { bay: 2.2, storey: 4, wall: "#b7b9b4", accent: "#8ba3a3", win: [0.95, 0.72, 0.16] }),
  MCLD: style("#b0a593", "brick", 3.4, 4, [0.72, 0.5, 0.3], [2, 1], { glass: "#4f6e78", ground: ["glazed", 4] }),
  CEME: style("#c6c4bb", "concrete", 3.6, 3.9, [0.86, 0.46, 0.34], [3, 1], { depth: 0.3 }),
  DMP: curtain("#6d959b", { bay: 2.6, wall: "#bcbdb7", win: [0.9, 0.66, 0.2] }),
  FORW: style("#6f4a3a", "brick", 4.3, 4, [0.6, 0.42, 0.34], [3, 1], { accent: "#b9ada0", depth: 0.25 }),
  FNH: style("#a89c8a", "concrete", 4.6, 4.1, [0.97, 0.36, 0.44], [3, 1], { depth: 0.45 }),
  CIRS: style("#c9ccca", "panel", 2.4, 3.9, [0.88, 0.6, 0.2], [2, 1], { accent: "#a8593b", frame: WHITE, glass: "#4f7480" }),
  SWNG: style("#d8ccb2", "panel", 4.2, 4, [0.36, 0.36, 0.36], [1, 1], { glass: "#23406a", ground: ["glazed", 4] }),
  BRIM: curtain("#7ba3a3", { bay: 2.6, storey: 4.4, wall: "#8e897e", surface: "concrete", win: [0.94, 0.68, 0.18], accent: "#b9c6c4" }),
  AERL: style("#83827e", "metal", 5.4, 4, [0.95, 0.36, 0.42], [3, 1], { frame: "#b98463", pattern: "louvres", ground: ["open", 4.2], glass: "#5b7788" }),
  BETY: style("#cfd0cc", "panel", 4.4, 4.1, [0.98, 0.42, 0.38], [4, 1], { accent: "#c4c6c3", glass: "#54758c", ground: ["open", 4.2] }),
  LSC: style("#8d5b43", "brick", 4, 4.3, [0.74, 0.5, 0.28], [3, 1], { glass: "#4f6c78", ground: ["glazed", 4.6] }),
  PHRM: curtain("#46565e", { bay: 3.2, storey: 4.2, wall: "#cfd5d8", surface: "metal", win: [0.94, 0.9, 0.04], pattern: "stagger", panes: [2, 2], frame: "#737d82", ground: ["open", 5] }),
  ALRD: style("#dedbd2", "panel", 2.6, 4.1, [0.97, 0.56, 0.3], [2, 1], { glass: "#4f8088", frame: "#6d7f80", ground: ["glazed", 4.2] }),
  SCRF: style("#dcdbd5", "brick", 3.2, 3.8, [0.92, 0.5, 0.36], [2, 2], { accent: "#c9cac6", frame: WHITE, blankUnder: 14 }),
  KENN: style("#a39e92", "concrete", 5, 4, [0.62, 0.34, 0.42], [3, 1], { accent: "#7d5241", depth: 0.4 }),
  CHOI: style("#8a5a49", "brick", 3.6, 3.9, [0.68, 0.72, 0.14], [2, 3], { frame: "#dfe2df", glass: "#6b97a5" }),
  IRC: style("#a9a498", "concrete", 5, 4.2, [0.8, 0.34, 0.44], [4, 1], { depth: 0.6 }),
  WLIB: style("#aaa599", "concrete", 4.6, 4.2, [0.7, 0.42, 0.36], [3, 1], { depth: 0.6 }),
  MEDC: style("#b8b1a1", "concrete", 3.4, 3.9, [0.8, 0.48, 0.34], [3, 1]),
  FRDM: style("#b8b1a1", "concrete", 3.4, 3.9, [0.8, 0.48, 0.34], [3, 1]),
  CUNN: style("#d3d0c5", "panel", 3, 3.9, [0.86, 0.46, 0.36], [2, 1], { accent: "#7e939b" }),
  MCDN: style("#c9c2b2", "concrete", 3.6, 3.9, [0.7, 0.44, 0.36], [3, 1]),
  STRG: style("#b9b8b2", "stone", 3.4, 4, [0.7, 0.6, 0.22], [2, 2], { glass: "#52707c", ground: ["glazed", 4.4] }),
  MSL: style("#c1c3bf", "panel", 3, 4.3, [0.88, 0.56, 0.26], [2, 1], { accent: "#7d9396", glass: "#4d7680" }),
  BRC: style("#b5a990", "concrete", 3.8, 4, [0.7, 0.44, 0.34], [3, 1]),
  SPPH: style("#b7ae9d", "brick", 3.4, 3.8, [0.66, 0.46, 0.32], [2, 1]),
  BART: style("#d9d8d1", "brick", 9, 8, [0, 0, 0], [1, 1], { blankUnder: 999 }),
  TFPB: style("#a7a296", "concrete", 7, 6, [0.4, 0.3, 0.5], [3, 1]),
  FRWO: style("#b1aca0", "concrete", 7, 7, [0.6, 0.3, 0.4], [4, 1], { ground: ["glazed", 4] }),
  CHAN: style("#83898b", "metal", 3, 4.6, [0, 0, 0], [1, 1], { pattern: "diamonds", eave: [0.9, 0.5] }),
  CHBE: curtain("#5f8892", { bay: 2.8, storey: 4.4, wall: "#a7674b", surface: "brick", win: [0.9, 0.6, 0.24] }),
  MINL: style("#5d6a76", "metal", 4.6, 4, [0.6, 0.3, 0.42], [3, 1], { frame: WHITE }),
  PAPC: style("#a77f62", "brick", 3.8, 4.1, [0.7, 0.44, 0.34], [3, 1]),
  DSOM: style("#4b6f5b", "concrete", 3.4, 4, [0.56, 0.5, 0.3], [3, 3], { frame: WHITE, roof: "#5b5a56" }),
  HORT: style("#cdbdb2", "concrete", 3.4, 4, [0.76, 0.46, 0.34], [5, 3], { frame: WHITE }),
  BRCK: style("#a65f45", "brick", 3.4, 3.9, [0.56, 0.52, 0.28], [3, 2], { frame: WHITE, roof: "#6b4a3f" }),
  THEA: style("#cfcdc6", "concrete", 1.6, 3.8, [0.8, 0.66, 0.2], [1, 2], { accent: "#5a4438" }),
  UCEN: style("#cfcabd", "concrete", 3.6, 4, [0.7, 0.6, 0.2], [3, 2], { roof: "#5d5a55" }),
  EDC: curtain("#5f8a99", { bay: 2.4, wall: "#8a4e3a", surface: "brick", win: [0.9, 0.72, 0.16] }),
  ESC: curtain("#6f95a0", { bay: 2.4, wall: "#7b2f2a", surface: "metal", win: [0.9, 0.7, 0.16] }),
  SOWK: style("#a78d77", "brick", 3.4, 3.9, [0.6, 0.5, 0.28], [2, 1]),
  FNLH: style("#6d5138", "wood", 4, 5, [0.5, 0.5, 0.2], [3, 1], { roof: "#6d7f7b" }),
  RCN: style("#d2d4d1", "metal", 2.6, 6, [0.92, 0.6, 0.2], [2, 2], { glass: "#5b8492", ground: ["glazed", 5], accent: "#9c6b45" }),
  ARTC: style("#dcd9d0", "panel", 3, 4.3, [0.8, 0.76, 0.12], [2, 1], { ground: ["glazed", 4.4] }),
  IRSC: style("#4b4642", "wood", 3, 4.2, [0.8, 0.7, 0.14], [2, 1], { roof: "#6f7a78" }),
  SHRM: curtain("#5f8fa3", { bay: 1.6, storey: 4.5, wall: "#d9dcda", win: [0.8, 0.82, 0.08], ground: ["glazed", 5.4] }),
  GWHB: curtain("#5a8696", { bay: 1.5, storey: 4.4, wall: "#a9714a", surface: "wood", win: [0.7, 0.78, 0.1], ground: ["glazed", 5.4], frame: "#d9ddda" }),
  FBIC: siding,
  PART: parkade,
  PARW: parkade,
  PARN: { ...parkade, wall: "#a9a69c", frame: "#a9a69c" },
  PARF: { ...parkade, wall: "#a9a69c", frame: "#a9a69c" },
  PARH: { ...parkade, wall: "#a9a69c", frame: "#a9a69c" },
  PARR: style("#b9b6ae", "concrete", 3.4, 3, [0.7, 0.7, 0.12], [2, 1]),
  WGR1: style("#a79f90", "concrete", 4.2, 4, [0.8, 0.56, 0.24], [3, 1], { ground: ["glazed", 4] }),
};

const BY_NAME: [RegExp, Style][] = [
  [/^(North|South|East) Tower$/, { ...tower, wall: "#a39a8a", surface: "concrete", bay: 3.1, win: [0.7, 0.56, 0.3], depth: 0.35 }],
  [/Tallwood/, { ...tower, wall: "#d9b174", surface: "wood", bay: 2.35, storey: 2.85, win: [0.42, 0.94, 0.03], panes: [2, 1], accent: "#2e3338", glass: "#6f8791" }],
  [/Brock Commons|Braeburn|Bartlett/, { ...tower, wall: "#dfe0dc", bay: 2.5, win: [0.44, 0.96, 0.02], panes: [1, 1], pattern: "stagger", accent: "#3f474c", glass: "#4a5c66" }],
  [/Octopus|Sea Otter|Herring|Sturgeon|Orca|Maple|Oak|Cedar|Arbutus|Spruce/, { ...tower, wall: "#e2dfd6", bay: 2.8, win: [0.52, 0.72, 0.16], accent: "#8a6b4c" }],
  [/Marine Drive|Somerville|Focal|Axis|Westpoint|Corus|Central/, { ...tower, wall: "#cfd0ca", bay: 3, win: [0.66, 0.72, 0.16], accent: "#7f9aa0" }],
  [/Audain/, curtain("#4b7f9c", { bay: 1.5, storey: 5, pattern: "fins", ground: ["glazed", 4.4] })],
  [/Djavad|Detwiller|Purdy|Koerner Pavilion|Donald Rix|McGavin|Technology/, style("#b6a58e", "brick", 3.6, 4, [0.72, 0.48, 0.32], [3, 1], { glass: "#4e6b77" })],
  [/Chemical and Biological/, BY_CODE.CHBE],
  [/Biological Sciences/, BY_CODE.BIOL],
  [/MacMillan/, BY_CODE.MCML],
  [/Food, Nutrition/, BY_CODE.FNH],
  [/House$|Hall$|Cassiar|Monashee/, style("#b5ada0", "brick", 3.2, 2.9, [0.54, 0.46, 0.34], [2, 1])],
];

const whiteBrick = style("#e6e4de", "brick", 2.65, 3, [0.5, 0.6, 0.2], [2, 1], { accent: "#66594f", frame: "#463830", glass: "#5d7885", pattern: "pairs", depth: 0.14 });
/** Exchange Residence, named by `m` in the campus data. */
const PARTS = {
  base: style("#605e5d", "brick", 5.6, 3.6, [0.44, 0.66, 0.14], [2, 1], { accent: "#66594f", frame: "#3d332d", glass: "#5d7885" }),
  white: whiteBrick,
  crown: style("#dcdad4", "panel", 2.65, 3, [0.86, 0.86, 0.06], [2, 1], { frame: "#3d3a38", glass: "#4e6a78", eave: [1.7, 0.32], roof: "#a9a8a2" }),
  dark: { ...whiteBrick, wall: "#605e5d", bay: 3.1, win: [0.34, 0.62, 0.2] as Style["win"], panes: [1, 1] as Style["panes"] },
  corner: style("#66594f", "panel", 2.7, 2.95, [0.96, 0.62, 0.2], [2, 1], { frame: "#d8d6d0", glass: "#7597a4", depth: 0.05 }),
  brown: style("#64574d", "panel", 3.6, 3, [0.5, 0.5, 0.26], [2, 2], { frame: "#cfccc4", glass: "#6d8b98" }),
  link: style("#e4e4e0", "metal", 3, 3, [0.99, 0.9, 0.05], [2, 1], { frame: "#dfe1df", glass: "#6f97a8", depth: 0.05 }),
  core: style("#a9a69e", "panel", 4, 4, [0, 0, 0], [1, 1]),
};
export type PartName = keyof typeof PARTS;

const OTHERS: Style[] = [
  style("#c3beb0", "concrete", 3.6, 3.8, [0.66, 0.46, 0.32], [3, 1]),
  style("#a4745a", "brick", 3.4, 3.7, [0.56, 0.46, 0.32], [2, 1]),
  style("#cfcdc5", "panel", 3.2, 3.8, [0.72, 0.48, 0.32], [2, 1]),
  style("#9b9a94", "metal", 4, 3.9, [0.6, 0.42, 0.36], [2, 1]),
];
const SMALL: Style[] = ["#c4bfb1", "#8f9a93", "#b09a80", "#d5d2c8", "#7f8a92"].map((wall) => ({ ...siding, wall }));

const isOldLibrary = (building: CampusBuilding) => building.c === "IBLC" && /Archives/.test(building.n ?? "");

/** Every distinct style, in the order the wall shader looks them up. */
export const STYLES: Style[] = [];
const seen = new Map<Style, number>();
function index(one: Style) {
  const known = seen.get(one);
  if (known !== undefined) return known;
  seen.set(one, STYLES.length);
  return STYLES.push(one) - 1;
}
for (const one of [gothic, ...Object.values(BY_CODE), ...BY_NAME.map(([, value]) => value), ...Object.values(PARTS), ...OTHERS, ...SMALL]) index(one);

export const partStyle = (name: PartName) => index(PARTS[name]);

export function styleOf(building: CampusBuilding, order: number): number {
  const name = building.n ?? "";
  if (building.c === "CHEM" && name === "Chemistry Building") return index(gothic);
  if (isOldLibrary(building)) return index(BY_CODE.IBLC);
  const named = BY_NAME.find(([test]) => test.test(name));
  if (building.c && BY_CODE[building.c]) return index(BY_CODE[building.c]);
  if (named) return index(named[1]);
  const pick = hash(building.c ?? building.n ?? String(order));
  return index(building.h < 9.5 ? SMALL[pick % SMALL.length] : OTHERS[pick % OTHERS.length]);
}

const IONA = index(gothic);

/** Barber's 1925 stone core stands between two new wings, so it's picked out by position. */
export function wallStyle(building: CampusBuilding, order: number, x: number, z: number): number {
  if (building.c !== "IBLC") return styleOf(building, order);
  const along = (x + 138.2) * 0.483 + (z + 132) * 0.876;
  const back = (x + 138.2) * 0.876 - (z + 132) * 0.483;
  return Math.abs(along) < 19 && back < 34 ? IONA : styleOf(building, order);
}

/** Packs styles into rows of a small float texture. Colours are stored linear. */
export function styleRows(toLinear: (hex: string) => [number, number, number]) {
  const ROWS = 7;
  const data = new Float32Array(STYLES.length * ROWS * 4);
  STYLES.forEach((one, i) => {
    const row = (n: number, values: number[]) => data.set(values, (n * STYLES.length + i) * 4);
    const [kind, height] = one.ground ?? ["same", 0];
    row(0, [...toLinear(one.wall), SURFACES.indexOf(one.surface)]);
    row(1, [...toLinear(one.accent ?? one.wall), one.accent ? 1 : 0]);
    row(2, [...toLinear(one.frame), one.depth ?? 0.18]);
    row(3, [...toLinear(one.glass), PATTERNS.indexOf(one.pattern ?? "grid")]);
    row(4, [one.bay, one.storey, one.win[0], one.win[1]]);
    row(5, [one.win[2], one.panes[0], one.panes[1], one.blankUnder ?? 0]);
    row(6, [GROUNDS.indexOf(kind), height, 0, 0]);
  });
  return { data, width: STYLES.length, height: ROWS };
}
