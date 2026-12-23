-- Washrooms suggested by users, kept apart from "Washroom" so that no public
-- query can return one before an admin approves it.
CREATE TYPE "SubmissionStatus" AS ENUM ('pending', 'approved', 'rejected');

CREATE TABLE "WashroomSubmission" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "submitterId" TEXT,
    "name" TEXT NOT NULL,
    "floor" TEXT NOT NULL,
    "directions" TEXT NOT NULL,
    "genderType" "GenderType" NOT NULL,
    "hours" TEXT,
    "facts" JSONB NOT NULL,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'pending',
    "reviewerId" TEXT,
    "washroomId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "WashroomSubmission_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WashroomSubmission_washroomId_key" ON "WashroomSubmission"("washroomId");
CREATE INDEX "WashroomSubmission_status_createdAt_idx" ON "WashroomSubmission"("status", "createdAt");

ALTER TABLE "WashroomSubmission" ADD CONSTRAINT "WashroomSubmission_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WashroomSubmission" ADD CONSTRAINT "WashroomSubmission_submitterId_fkey" FOREIGN KEY ("submitterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WashroomSubmission" ADD CONSTRAINT "WashroomSubmission_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WashroomSubmission" ADD CONSTRAINT "WashroomSubmission_washroomId_fkey" FOREIGN KEY ("washroomId") REFERENCES "Washroom"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- No policies on purpose; see the enable_rls migration.
ALTER TABLE "WashroomSubmission" ENABLE ROW LEVEL SECURITY;
