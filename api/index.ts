// Preview only. Serve a frozen public directory without connecting to any database.
import { buildingAliasCodes } from "../apps/api/src/lib/buildingAliases.js";
import express from "express";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { boundsQuerySchema, RANK_LETTERS, type BuildingSummary, type WashroomDetail } from "@ubc-access-map/shared";

const { buildings, rooms }: { buildings: BuildingSummary[]; rooms: WashroomDetail[] } =
  JSON.parse(readFileSync(join(process.cwd(), "preview/directory.json"), "utf8"));
const app = express();

app.get("/api/auth/me", (_req, res) => res.json({ user: null }));
app.get("/api/health", (_req, res) => res.json({ status: "ok", service: "read-only-preview" }));
app.get("/api/washrooms/:id", (req, res) => {
  const room = rooms.find(w => w.id === req.params.id);
  if (!room) return res.status(404).json({ error: "Washroom not found." });
  return res.json(room);
});

app.get("/api/map", (req, res) => {
  const parsed = boundsQuerySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "Invalid map filters." });
  const q = parsed.data;
  const text = q.q?.toLowerCase() ?? "";
  const aliases = buildingAliasCodes(text);
  const candidates = buildings.filter(b =>
    b.centroidLat >= q.south && b.centroidLat <= q.north &&
    b.centroidLng >= q.west && b.centroidLng <= q.east &&
    (b.name.toLowerCase().includes(text) || b.code?.toLowerCase().includes(text) || aliases.includes(b.code ?? "")) &&
    (!q.stepFreeBuildingAccess || q.stepFreeBuildingAccess === b.stepFreeAccess)
  );
  const ids = new Set(candidates.map(b => b.id));
  const facts = (["accessibleStall", "grabBars", "automaticDoor", "elevatorAccess", "changingTable"] as const)
    .filter(key => q[key]);
  const filtered = q.rank || q.genderType || q.stepFreeBuildingAccess || facts.length;
  const washrooms = rooms.filter(w =>
    ids.has(w.buildingId) && (!q.rank || q.rank === w.rankLetter) &&
    (!q.genderType || q.genderType === w.genderType) &&
    facts.every(key => w.attributes.some(a => a.key === key && a.value === q[key]))
  );
  const visible = candidates.flatMap(b => {
    const matching = washrooms.filter(w => w.buildingId === b.id);
    if (filtered && !matching.length) return [];
    const bestRank = RANK_LETTERS.find(rank => matching.some(w => w.rankLetter === rank)) ?? null;
    return [{ ...b, bestRank }];
  });
  return res.json({ buildings: visible, washrooms });
});

app.use((_req, res) => res.status(403).json({ error: "This preview is read-only. Sign-in and changes are disabled." }));
export default app;
