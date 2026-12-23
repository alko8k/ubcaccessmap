-- Shared counters for the rate limiter, so a limit holds across serverless
-- instances. Keys are HMACs: no email or IP address is stored here.
CREATE TABLE "RateLimitBucket" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);

-- No policies on purpose; see the enable_rls migration.
ALTER TABLE "RateLimitBucket" ENABLE ROW LEVEL SECURITY;
