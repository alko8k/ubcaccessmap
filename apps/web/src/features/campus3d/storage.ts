import { cleanAvatar, type Avatar } from "./avatar.ts";
import { cleanFilter, type FilterName } from "./filters.ts";

const AVATAR_KEY = "campus3d.avatar";
const STAMPS_KEY = "campus3d.stamps";
const FILTER_KEY = "campus3d.filter";

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing or a full store: the game still works, it just forgets.
  }
}

export const loadAvatar = () => cleanAvatar(read(AVATAR_KEY));
export const saveAvatar = (avatar: Avatar) => write(AVATAR_KEY, avatar);

export const loadFilter = () => cleanFilter(read(FILTER_KEY));
export const saveFilter = (name: FilterName) => write(FILTER_KEY, name);

export function loadStamps(): string[] {
  const saved = read(STAMPS_KEY);
  return Array.isArray(saved) ? saved.filter((code) => typeof code === "string") : [];
}
export const saveStamps = (codes: string[]) => write(STAMPS_KEY, codes);
