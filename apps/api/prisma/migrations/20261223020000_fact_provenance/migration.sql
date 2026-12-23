-- A fact is either checked on site (lastVerifiedAt) or only reported
-- (reportedAt). Requiring lastVerifiedAt forced a verification date onto
-- community reports nobody had verified.
--
-- No existing row changes here, so code that predates this keeps working:
-- every lastVerifiedAt is still set until the next migration runs.
ALTER TABLE "WashroomAttribute" ALTER COLUMN "lastVerifiedAt" DROP NOT NULL;
ALTER TABLE "WashroomAttribute" ADD COLUMN "reportedAt" TIMESTAMP(3);
