import { useEffect, useRef, type ReactNode } from "react";
import { Check, Shuffle, X } from "lucide-react";
import {
  BODIES,
  BOTTOMS,
  CLOTH_COLORS,
  FACES,
  HAIR_COLORS,
  HAIR_STYLES,
  HEADWEAR,
  MOVES,
  randomAvatar,
  SKINS,
  TOP_STYLES,
  type Avatar,
} from "./avatar.ts";

const COLOR_NAMES: Record<string, string> = {
  "#ffe0c7": "Lightest", "#f1c19b": "Light", "#d99a6c": "Medium light", "#b87645": "Medium", "#8a5230": "Medium dark", "#573220": "Dark",
  "#1c1512": "Black", "#4a2c1a": "Dark brown", "#8a5a2b": "Light brown", "#d8a848": "Blond", "#b5472a": "Red", "#9aa0a8": "Grey", "#e06aa8": "Pink", "#3f6fe0": "Blue",
  "#1d4ed8": "Blue", "#e2452f": "Red", "#ffc82e": "Yellow", "#2f9e63": "Green", "#2fa39b": "Teal", "#8b4fd0": "Purple", "#f28ab2": "Pink", "#f4f1ea": "White", "#7b8494": "Grey", "#23304d": "Navy",
};

const LABELS: Record<string, string> = {
  a: "Body A", b: "Body B",
  "1": "Face 1", "2": "Face 2", "3": "Face 3", "4": "Face 4",
  tee: "T-shirt", sweater: "Sweater", jacket: "Jacket",
  short: "Short", long: "Long", bun: "Bun", curly: "Curly", none: "None",
  cap: "Cap", toque: "Toque", hijab: "Hijab",
  pants: "Pants", shorts: "Shorts", skirt: "Skirt",
  walking: "Walking", wheelchair: "Wheelchair", cane: "White cane",
};

type Props = { avatar: Avatar; onChange: (avatar: Avatar) => void; onClose: () => void };

/** The character stands in the scene behind this panel, so every change shows at once. */
export function CharacterCreator({ avatar, onChange, onClose }: Props) {
  const panelRef = useRef<HTMLElement | null>(null);
  useEffect(() => panelRef.current?.focus({ preventScroll: true }), []);

  const set = (change: Partial<Avatar>) => onChange({ ...avatar, ...change });

  function choice<K extends "body" | "face" | "hair" | "headwear" | "topStyle" | "bottoms" | "moves">(key: K, title: string, options: readonly Avatar[K][]) {
    return (
      <fieldset className="c3-field">
        <legend>{title}</legend>
        <div className="c3-choices">
          {options.map((option) => (
            <label key={option} className={avatar[key] === option ? "chip is-on" : "chip"}>
              <input
                type="radio"
                className="sr-only"
                name={`c3-${key}`}
                checked={avatar[key] === option}
                onChange={() => set({ [key]: option } as Partial<Avatar>)}
              />
              {LABELS[option]}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  function swatches<K extends "skin" | "hairColor" | "headwearColor" | "top" | "bottomsColor" | "backpackColor">(key: K, title: string, colors: readonly string[]) {
    return (
      <fieldset className="c3-field">
        <legend>{title}</legend>
        <div className="c3-swatches">
          {colors.map((color) => (
            <label key={color} className="c3-swatch" style={{ background: color }} title={COLOR_NAMES[color]}>
              <input
                type="radio"
                className="sr-only"
                name={`c3-${key}`}
                checked={avatar[key] === color}
                onChange={() => set({ [key]: color } as Partial<Avatar>)}
              />
              <span className="sr-only">{COLOR_NAMES[color]}</span>
              {avatar[key] === color && (
                <span className="c3-tick" aria-hidden="true">
                  <Check size={14} strokeWidth={3} />
                </span>
              )}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  const toggle = (key: "backpack" | "glasses" | "umbrella", title: string) => (
    <label className="c3-toggle">
      <input type="checkbox" checked={avatar[key]} onChange={(event) => set({ [key]: event.target.checked })} />
      {title}
    </label>
  );

  const group = (title: string, children: ReactNode) => (
    <section className="c3-group">
      <h3>{title}</h3>
      {children}
    </section>
  );

  return (
    <section
      className="detail-card creator"
      aria-labelledby="creator-heading"
      tabIndex={-1}
      ref={panelRef}
      onKeyDown={(event) => event.key === "Escape" && onClose()}
    >
      <header className="creator-head">
        <h2 id="creator-heading">Your character</h2>
        <button type="button" className="btn btn--sm" onClick={() => onChange(randomAvatar(avatar))}>
          <Shuffle aria-hidden="true" size={15} />
          Surprise me
        </button>
        <button type="button" className="icon-btn" aria-label="Close character creator" onClick={onClose}>
          <X aria-hidden="true" size={18} />
        </button>
      </header>
      <div className="creator-body">
        {group("Getting around", choice("moves", "I use", MOVES))}
        {group(
          "Person",
          <>
            {choice("body", "Body", BODIES)}
            {choice("face", "Face", FACES)}
            {swatches("skin", "Skin", SKINS)}
          </>,
        )}
        {group(
          "Head",
          <>
            {choice("headwear", "Headwear", HEADWEAR)}
            {avatar.headwear !== "none" && swatches("headwearColor", "Headwear colour", CLOTH_COLORS)}
            {avatar.headwear !== "hijab" && choice("hair", "Hair", HAIR_STYLES)}
            {avatar.headwear !== "hijab" && avatar.hair !== "none" && swatches("hairColor", "Hair colour", HAIR_COLORS)}
            {toggle("glasses", "Glasses")}
          </>,
        )}
        {group(
          "Clothes",
          <>
            {choice("topStyle", "Top", TOP_STYLES)}
            {swatches("top", "Top colour", CLOTH_COLORS)}
            {choice("bottoms", "Bottoms", BOTTOMS)}
            {swatches("bottomsColor", "Bottoms colour", CLOTH_COLORS)}
          </>,
        )}
        {group(
          "Gear",
          <>
            {toggle("umbrella", "Open an umbrella when it rains or snows")}
            {toggle("backpack", "Backpack")}
            {avatar.backpack && swatches("backpackColor", "Backpack colour", CLOTH_COLORS)}
          </>,
        )}
        <p className="hint">Drag the scene to turn around. Your character is saved in this browser.</p>
      </div>
      <footer className="creator-foot">
        <button type="button" className="btn btn--primary btn--block" onClick={onClose}>
          Done
        </button>
      </footer>
    </section>
  );
}
