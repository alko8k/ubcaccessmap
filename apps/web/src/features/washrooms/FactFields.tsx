import { ACCESSIBILITY_KEYS } from "@ubc-access-map/shared";
import { factNames, type FactKey } from "../../lib/facts.ts";

export type FactValues = Partial<Record<FactKey, "yes" | "no" | "unknown">>;

type Props = {
  values: FactValues;
  onChange: (values: FactValues) => void;
  /** What leaving a fact alone means, e.g. "Keep: Yes". */
  emptyLabel: (key: FactKey) => string;
  /** Offer "Unknown" as a choice, for forms where leaving a fact alone isn't the same thing. */
  allowUnknown?: boolean;
};

/** One select per accessibility fact. Untouched facts are left out of `values`. */
export function FactFields({ values, onChange, emptyLabel, allowUnknown = false }: Props) {
  function choose(key: FactKey, value: string) {
    const next = { ...values };
    if (value) {
      next[key] = value as FactValues[FactKey];
    } else {
      delete next[key];
    }
    onChange(next);
  }

  return (
    <div className="field-grid">
      {ACCESSIBILITY_KEYS.map((key) => (
        <label className="field" key={key}>
          <span>{factNames[key]}</span>
          <select value={values[key] ?? ""} onChange={(event) => choose(key, event.target.value)}>
            <option value="">{emptyLabel(key)}</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
            {allowUnknown && <option value="unknown">Unknown</option>}
          </select>
        </label>
      ))}
    </div>
  );
}
