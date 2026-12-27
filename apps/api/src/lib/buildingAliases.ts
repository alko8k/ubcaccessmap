// The campus footprint still uses the former Gateway name and code.
const aliases = ["gateway health building", "gwhb", "school of kinesiology", "macisac", "mac isaac"];

export function buildingAliasCodes(query: string): string[] {
  const term = query.trim().toLowerCase();
  // From the start of a word, so "log" doesn't find "kinesiology".
  return term.length > 2 && aliases.some(alias => ` ${alias}`.includes(` ${term}`)) ? ["MIHB"] : [];
}
