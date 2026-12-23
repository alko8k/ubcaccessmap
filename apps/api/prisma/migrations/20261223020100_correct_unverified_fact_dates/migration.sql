-- Remove verification dates from facts whose own source says they were never
-- verified. Rows are matched only on the exact source strings in
-- prisma/seed.ts; anything else is left alone.
--
-- DEPLOY ORDER: run this only after code that accepts a null lastVerifiedAt is
-- live. Older code calls lastVerifiedAt.toISOString() and answers 500 on
-- /api/map, /api/search and /api/washrooms/:id once these rows are null.

-- Community reports: the source gives the month they were reported.
UPDATE "WashroomAttribute"
SET "lastVerifiedAt" = NULL,
    "reportedAt" = TIMESTAMP '2026-09-01 00:00:00'
WHERE "source" IN (
  'Community report, September 2026 — not yet verified on site',
  'Community report, September 2026 — unverified, accessibility not assessed'
);

-- Placeholders: unverified by their own description, and the source gives no
-- date, so none is recorded.
UPDATE "WashroomAttribute"
SET "lastVerifiedAt" = NULL
WHERE "source" = 'Unverified directory placeholder';

-- 'Curated campus walkthrough, March 2026' was checked on site and keeps its
-- 2026-03-01 date.
