import { z } from "zod";
import {
  ACCESSIBILITY_KEYS,
  ALLOWED_EMAIL_DOMAINS,
  GENDER_TYPES,
  RANK_LETTERS,
  RATING_TAGS,
} from "./constants.js";

export const factStateSchema = z.enum(["yes", "no", "unknown"]);
export const genderTypeSchema = z.enum(GENDER_TYPES);
export const rankLetterSchema = z.enum(RANK_LETTERS);
export const accessibilityKeySchema = z.enum(ACCESSIBILITY_KEYS);
export const ratingTagSchema = z.enum(RATING_TAGS);

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.string().min(1),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const ubcEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .refine((email) => {
    const domain = email.split("@")[1];
    return domain !== undefined && ALLOWED_EMAIL_DOMAINS.includes(domain as (typeof ALLOWED_EMAIL_DOMAINS)[number]);
  }, "Use a UBC email address (@student.ubc.ca or @ubc.ca).");

export const requestMagicLinkSchema = z.object({
  email: ubcEmailSchema,
});

export const verifyMagicLinkSchema = z.object({
  token: z.string().min(20),
});

export const sessionUserSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  role: z.enum(["USER", "ADMIN"]),
  emailDomain: z.string(),
});

export type SessionUser = z.infer<typeof sessionUserSchema>;

export const boundsQuerySchema = z.object({
  west: z.coerce.number(),
  south: z.coerce.number(),
  east: z.coerce.number(),
  north: z.coerce.number(),
  q: z.string().trim().max(80).optional(),
  rank: rankLetterSchema.optional(),
  genderType: genderTypeSchema.optional(),
  stepFreeBuildingAccess: factStateSchema.optional(),
  accessibleStall: factStateSchema.optional(),
  grabBars: factStateSchema.optional(),
  automaticDoor: factStateSchema.optional(),
  elevatorAccess: factStateSchema.optional(),
  changingTable: factStateSchema.optional(),
});

export type MapQuery = z.infer<typeof boundsQuerySchema>;

export const accessibilityAttributeSchema = z.object({
  key: accessibilityKeySchema,
  value: factStateSchema,
  source: z.string(),
  confidence: z.enum(["low", "medium", "high"]),
  /** When someone checked the fact on site; null when nobody has. */
  lastVerifiedAt: z.string().nullable(),
  /** When an unverified fact was reported, if known. */
  reportedAt: z.string().nullable(),
});

export const washroomSummarySchema = z.object({
  id: z.string(),
  buildingId: z.string(),
  buildingName: z.string(),
  buildingCode: z.string().nullable(),
  name: z.string(),
  floor: z.string(),
  directions: z.string(),
  genderType: genderTypeSchema,
  hours: z.string().nullable(),
  latitude: z.number(),
  longitude: z.number(),
  voteCount: z.number(),
  bayesianScore: z.number().nullable(),
  rankLetter: rankLetterSchema.nullable(),
  confidence: z.enum(["none", "low", "medium", "high"]),
  attributes: z.array(accessibilityAttributeSchema),
});

export type WashroomSummary = z.infer<typeof washroomSummarySchema>;

export const buildingSummarySchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  name: z.string(),
  code: z.string().nullable(),
  centroidLat: z.number(),
  centroidLng: z.number(),
  footprint: z.unknown(),
  heightM: z.number().nullable(),
  stepFreeAccess: factStateSchema,
  hours: z.string().nullable(),
  washroomCount: z.number(),
  bestRank: rankLetterSchema.nullable(),
});

export type BuildingSummary = z.infer<typeof buildingSummarySchema>;

export const mapPayloadSchema = z.object({
  buildings: z.array(buildingSummarySchema),
  washrooms: z.array(washroomSummarySchema),
});

export type MapPayload = z.infer<typeof mapPayloadSchema>;

export const ratingBreakdownSchema = z.object({
  cleanliness: z.number().nullable(),
  privacy: z.number().nullable(),
  availability: z.number().nullable(),
  overall: z.number().nullable(),
});

export const washroomDetailSchema = washroomSummarySchema.extend({
  buildingStepFreeAccess: factStateSchema,
  buildingHours: z.string().nullable(),
  lastVerifiedAt: z.string().nullable(),
  reportedAt: z.string().nullable(),
  attributeSource: z.string().nullable(),
  breakdown: ratingBreakdownSchema,
  viewerRating: z
    .object({
      cleanliness: z.number(),
      privacy: z.number(),
      availability: z.number(),
      overall: z.number(),
      tags: z.array(ratingTagSchema),
    })
    .nullable(),
});

export type WashroomDetail = z.infer<typeof washroomDetailSchema>;

export const upsertRatingSchema = z.object({
  cleanliness: z.number().int().min(1).max(5),
  privacy: z.number().int().min(1).max(5),
  availability: z.number().int().min(1).max(5),
  overall: z.number().int().min(1).max(5),
  tags: z.array(ratingTagSchema).max(6).default([]),
});

export type UpsertRatingInput = z.infer<typeof upsertRatingSchema>;

export const createReportSchema = z.object({
  type: z.enum(["incorrect_access", "closed", "directions", "other"]),
  message: z.string().trim().min(8).max(800),
});

export const reportSchema = z.object({
  id: z.string(),
  washroomId: z.string(),
  washroomName: z.string(),
  buildingName: z.string(),
  type: z.string(),
  message: z.string(),
  status: z.enum(["open", "reviewed", "dismissed"]),
  createdAt: z.string(),
  reviewerNote: z.string().nullable(),
});

export const updateReportSchema = z.object({
  status: z.enum(["reviewed", "dismissed"]),
  reviewerNote: z.string().trim().max(400).optional(),
});

/** A calendar date, "2026-09-14", that isn't in the future. */
const pastDateSchema = z.iso
  .date()
  .refine((date) => date <= new Date().toISOString().slice(0, 10), "Use a date that isn’t in the future.");

/**
 * New values for some facts, and the one source they all came from.
 *
 * "verified" means somebody checked on site; "reported" means nobody has. The
 * rules below stop a fact from looking more certain than its source.
 */
export const factUpdateSchema = z
  .object({
    values: z
      .partialRecord(accessibilityKeySchema, factStateSchema)
      .refine((values) => Object.keys(values).length > 0, "Choose at least one fact."),
    source: z.string().trim().min(3).max(200),
    basis: z.enum(["verified", "reported"]),
    date: pastDateSchema,
    confidence: z.enum(["low", "medium", "high"]),
  })
  .refine((facts) => facts.basis === "reported" || !Object.values(facts.values).includes("unknown"), {
    path: ["values"],
    message: "An unknown fact can’t be verified. Record it as reported.",
  })
  .refine((facts) => facts.basis === "verified" || facts.confidence !== "high", {
    path: ["confidence"],
    message: "A fact nobody has checked can’t be high confidence.",
  });

export type FactUpdateInput = z.infer<typeof factUpdateSchema>;

export const washroomNameSchema = z.string().trim().min(2).max(120);
export const washroomFloorSchema = z.string().trim().min(1).max(20);
export const washroomDirectionsSchema = z.string().trim().max(800);
/** An empty string clears the hours. */
export const washroomHoursSchema = z
  .string()
  .trim()
  .max(120)
  .transform((hours) => hours || null);

/** An admin's correction. Fields left out are left alone. */
export const editWashroomSchema = z
  .strictObject({
    name: washroomNameSchema.optional(),
    floor: washroomFloorSchema.optional(),
    directions: washroomDirectionsSchema.optional(),
    hours: washroomHoursSchema.optional(),
    facts: factUpdateSchema.optional(),
    /** The report this answers, which is marked reviewed with the edit. */
    reportId: z.string().optional(),
  })
  .refine(
    ({ reportId: _reportId, ...changes }) => Object.values(changes).some((value) => value !== undefined),
    "Change at least one thing.",
  );

export type EditWashroomInput = z.input<typeof editWashroomSchema>;

/** Only facts the submitter saw for themselves. Anything left out stays unknown. */
export const submittedFactsSchema = z.partialRecord(accessibilityKeySchema, z.enum(["yes", "no"]));

export const createSubmissionSchema = z.strictObject({
  name: washroomNameSchema,
  floor: washroomFloorSchema,
  directions: washroomDirectionsSchema.min(8),
  genderType: genderTypeSchema,
  hours: washroomHoursSchema.optional(),
  facts: submittedFactsSchema.default({}),
});

export type CreateSubmissionInput = z.input<typeof createSubmissionSchema>;

export const submissionSchema = z.object({
  id: z.string(),
  buildingName: z.string(),
  /** What the building already has, so a duplicate is easy to spot. */
  existingWashrooms: z.array(z.object({ id: z.string(), name: z.string(), floor: z.string() })),
  name: z.string(),
  floor: z.string(),
  directions: z.string(),
  genderType: genderTypeSchema,
  hours: z.string().nullable(),
  facts: submittedFactsSchema,
  status: z.enum(["pending", "approved", "rejected"]),
  washroomId: z.string().nullable(),
  createdAt: z.string(),
});

export type Submission = z.infer<typeof submissionSchema>;

/** What the 3D campus needs to draw the sky. Refreshed about every 10 minutes. */
export const campusWeatherSchema = z.object({
  /** WMO weather interpretation code, e.g. 61 for light rain. */
  code: z.number(),
  temperatureC: z.number(),
  /** Percent of the sky covered, 0 to 100. */
  cloudCover: z.number(),
  precipitationMm: z.number(),
  snowDepthM: z.number(),
  windKmh: z.number(),
  /** Compass bearing the wind blows from, in degrees. */
  windFromDeg: z.number(),
  observedAt: z.string(),
});

export type CampusWeather = z.infer<typeof campusWeatherSchema>;
