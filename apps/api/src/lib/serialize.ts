import type { Prisma } from "@prisma/client";
import {
  ACCESSIBILITY_KEYS,
  RATING_TAGS,
  aggregateScores,
  confidenceForCount,
  rankLetterSchema,
  type WashroomDetail,
  type WashroomSummary,
} from "@ubc-access-map/shared";

type WashroomWithRelations = Prisma.WashroomGetPayload<{
  include: {
    building: true;
    attributes: true;
    ratings: true;
  };
}>;

type SummaryRow = Omit<WashroomWithRelations, "ratings">;

function attributeMap(washroom: SummaryRow) {
  // Postgres returns edited rows last, so put the facts back in a fixed order.
  const position = ({ key }: { key: string }) => (ACCESSIBILITY_KEYS as readonly string[]).indexOf(key);
  const ordered = washroom.attributes.slice().sort((left, right) => position(left) - position(right));
  const { stepFreeAccess } = washroom.building;
  return ordered.map((attribute) => {
    // This fact is about the building, and the filter reads the building's
    // value. Where a washroom's copy disagrees, its source doesn't apply either.
    if (
      attribute.key === "stepFreeBuildingAccess" &&
      stepFreeAccess &&
      stepFreeAccess !== "unknown" &&
      stepFreeAccess !== attribute.value
    ) {
      return {
        ...attribute,
        value: stepFreeAccess,
        source: "Building record",
        confidence: "low" as const,
        lastVerifiedAt: null,
        reportedAt: null,
      };
    }
    return attribute;
  }).map((attribute) => ({
    key: attribute.key as (typeof ACCESSIBILITY_KEYS)[number],
    value: attribute.value,
    source: attribute.source,
    confidence: attribute.confidence,
    lastVerifiedAt: attribute.lastVerifiedAt?.toISOString() ?? null,
    reportedAt: attribute.reportedAt?.toISOString() ?? null,
  }));
}

export function toWashroomSummary(washroom: SummaryRow): WashroomSummary {
  return {
    id: washroom.id,
    buildingId: washroom.buildingId,
    buildingName: washroom.building.name,
    buildingCode: washroom.building.code,
    name: washroom.name,
    floor: washroom.floor,
    directions: washroom.directions,
    genderType: washroom.genderType,
    hours: washroom.hours,
    latitude: washroom.building.centroidLat,
    longitude: washroom.building.centroidLng,
    voteCount: washroom.voteCount,
    bayesianScore: washroom.bayesianScore,
    rankLetter: rankLetterSchema.safeParse(washroom.rankLetter).data ?? null,
    confidence: confidenceForCount(washroom.voteCount),
    attributes: attributeMap(washroom),
  };
}

/**
 * The one source and date that stand for the whole washroom.
 *
 * Unverified facts win over verified ones, so a washroom is only described as
 * verified when every fact is. Otherwise one checked fact would vouch for the
 * rest. Each attribute still carries its own dates.
 */
function summaryProvenance(attributes: WashroomWithRelations["attributes"]) {
  const time = (date: Date | null) => date?.getTime() ?? 0;
  return attributes
    .slice()
    .sort(
      (left, right) =>
        Number(left.lastVerifiedAt !== null) - Number(right.lastVerifiedAt !== null) ||
        time(right.lastVerifiedAt ?? right.reportedAt) -
          time(left.lastVerifiedAt ?? left.reportedAt),
    )[0];
}

export function toWashroomDetail(
  washroom: WashroomWithRelations,
  viewerUserId?: string,
): WashroomDetail {
  const summary = toWashroomSummary(washroom);
  const rank = aggregateScores(washroom.ratings);
  const viewer = washroom.ratings.find((rating) => rating.userId === viewerUserId);
  const provenance = summaryProvenance(washroom.attributes);

  return {
    ...summary,
    buildingStepFreeAccess: washroom.building.stepFreeAccess,
    buildingHours: washroom.building.hours,
    lastVerifiedAt: provenance?.lastVerifiedAt?.toISOString() ?? null,
    reportedAt: provenance?.reportedAt?.toISOString() ?? null,
    attributeSource: provenance?.source ?? null,
    breakdown: rank.breakdown,
    viewerRating: viewer
      ? {
          cleanliness: viewer.cleanliness,
          privacy: viewer.privacy,
          availability: viewer.availability,
          overall: viewer.overall,
          tags: RATING_TAGS.filter((tag) => viewer.tags.includes(tag)),
        }
      : null,
  };
}
