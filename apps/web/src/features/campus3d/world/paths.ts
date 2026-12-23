import type { CampusPath } from "./campusData.ts";

const ROADS = ["primary", "secondary", "tertiary", "residential", "living_street"];
export const isRoad = (path: CampusPath) => ROADS.includes(path.k);
