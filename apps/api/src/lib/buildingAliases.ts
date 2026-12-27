// The campus footprint still uses the former Gateway name and code.
const aliases = ["gateway health building", "gwhb", "school of kinesiology", "macisac", "mac isaac"];

export function buildingAliasCodes(query: string): string[] {
  const term = query.trim().toLowerCase();
  return term && aliases.some(alias => alias.includes(term)) ? ["MIHB"] : [];
}
