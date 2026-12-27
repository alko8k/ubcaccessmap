import { buildingAliasCodes } from "../lib/buildingAliases.js";
import { Router } from "express";
import type { FactState, Prisma, PrismaClient } from "@prisma/client";
import { boundsQuerySchema, type BuildingSummary } from "@ubc-access-map/shared";
import { badRequest } from "../errors.js";
import { toWashroomSummary } from "../lib/serialize.js";

function buildingMatch(q: string): Prisma.BuildingWhereInput {
  const aliases = buildingAliasCodes(q);
  return {
    OR: [
      { name: { contains: q, mode: "insensitive" } },
      { code: { contains: q, mode: "insensitive" } },
      ...(aliases.length ? [{ code: { in: aliases } }] : []),
    ],
  };
}

/** The building's value, or the washroom's own while the building's is unknown. */
function stepFreeMatch(value: FactState): Prisma.WashroomWhereInput {
  return {
    OR: [
      { building: { stepFreeAccess: value } },
      {
        building: { stepFreeAccess: "unknown" },
        attributes: { some: { key: "stepFreeBuildingAccess", value } },
      },
    ],
  };
}

const washroomInclude = {
  building: true,
  attributes: true,
} as const;

export function mapRouter(prisma: PrismaClient) {
  const router = Router();

  router.get("/api/map", async (request, response, next) => {
    try {
      const parsed = boundsQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        throw badRequest("Invalid map filters.", parsed.error.flatten());
      }

      const query = parsed.data;
      const attributeFilters = [
        ["accessibleStall", query.accessibleStall],
        ["grabBars", query.grabBars],
        ["automaticDoor", query.automaticDoor],
        ["elevatorAccess", query.elevatorAccess],
        ["changingTable", query.changingTable],
      ] as const;

      const washroomWhere: Prisma.WashroomWhereInput = {
        building: {
          centroidLng: { gte: query.west, lte: query.east },
          centroidLat: { gte: query.south, lte: query.north },
          ...(query.q ? buildingMatch(query.q) : {}),
        },
        ...(query.genderType ? { genderType: query.genderType } : {}),
        ...(query.rank ? { rankLetter: query.rank } : {}),
        AND: [
          ...attributeFilters
            .filter(([, value]) => value)
            .map(([key, value]) => ({
              attributes: {
                some: { key, value: value! },
              },
            })),
          ...(query.stepFreeBuildingAccess ? [stepFreeMatch(query.stepFreeBuildingAccess)] : []),
        ],
      };

      const [buildings, washrooms] = await Promise.all([
        prisma.building.findMany({
          where: {
            centroidLng: { gte: query.west, lte: query.east },
            centroidLat: { gte: query.south, lte: query.north },
            ...(query.q ? buildingMatch(query.q) : {}),
          },
          include: {
            _count: { select: { washrooms: true } },
          },
        }),
        prisma.washroom.findMany({
          where: washroomWhere,
          include: washroomInclude,
          // Without this, saving a vote moves a washroom to the end of the list.
          orderBy: [{ building: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
        }),
      ]);

      // Keep total counts for the panel, but only rank rooms matching the filters.
      const ranksByBuilding = new Map<string, Array<string | null>>();
      for (const room of washrooms) {
        const ranks = ranksByBuilding.get(room.buildingId) ?? [];
        ranks.push(room.rankLetter);
        ranksByBuilding.set(room.buildingId, ranks);
      }
      const hasWashroomFilter =
        Boolean(query.rank) ||
        Boolean(query.genderType) ||
        attributeFilters.some(([, value]) => value) ||
        Boolean(query.stepFreeBuildingAccess);

      const visibleBuildings: BuildingSummary[] = buildings
        .filter((building) => !hasWashroomFilter || ranksByBuilding.has(building.id))
        .map((building) => ({
          id: building.id,
          sourceId: building.sourceId,
          name: building.name,
          code: building.code,
          centroidLat: building.centroidLat,
          centroidLng: building.centroidLng,
          footprint: building.footprint,
          heightM: building.heightM,
          stepFreeAccess: building.stepFreeAccess,
          hours: building.hours,
          washroomCount: building._count.washrooms,
          bestRank: bestRank(ranksByBuilding.get(building.id) ?? []),
        }));

      response.status(200).json({
        buildings: visibleBuildings,
        washrooms: washrooms.map(toWashroomSummary),
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

function bestRank(letters: Array<string | null>): BuildingSummary["bestRank"] {
  const order = ["S", "A", "B", "C", "D"] as const;
  for (const letter of order) {
    if (letters.includes(letter)) {
      return letter;
    }
  }
  return null;
}
