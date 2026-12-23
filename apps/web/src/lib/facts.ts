import type { ACCESSIBILITY_KEYS, WashroomSummary } from "@ubc-access-map/shared";
import { verificationLabel } from "./provenance.ts";

export type FactKey = (typeof ACCESSIBILITY_KEYS)[number];

export const factNames: Record<FactKey, string> = {
  stepFreeBuildingAccess: "Step-free building access",
  accessibleStall: "Accessible stall",
  grabBars: "Grab bars",
  transferSpace: "Transfer space",
  accessibleSink: "Accessible sink",
  automaticDoor: "Automatic / power door",
  changingTable: "Changing table",
  elevatorAccess: "Elevator to this floor",
};

type Attribute = WashroomSummary["attributes"][number];

/**
 * Facts grouped by where they came from, biggest group last. One washroom can
 * mix a checked fact with reported ones, and each must keep its own source.
 */
export function factSources(attributes: Attribute[]) {
  const groups = new Map<string, FactKey[]>();
  for (const attribute of attributes) {
    const label = `${attribute.source} · ${verificationLabel(attribute)}`;
    groups.set(label, [...(groups.get(label) ?? []), attribute.key]);
  }
  return [...groups]
    .map(([label, keys]) => ({ label, names: keys.map((key) => factNames[key] ?? key) }))
    .sort((left, right) => left.names.length - right.names.length);
}
