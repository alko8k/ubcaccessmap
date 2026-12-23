-- Who changed what on a washroom, and which report led to it.
CREATE TABLE "WashroomEdit" (
    "id" TEXT NOT NULL,
    "washroomId" TEXT NOT NULL,
    "editorId" TEXT,
    "reportId" TEXT,
    "changes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WashroomEdit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WashroomEdit_washroomId_createdAt_idx" ON "WashroomEdit"("washroomId", "createdAt");

ALTER TABLE "WashroomEdit" ADD CONSTRAINT "WashroomEdit_washroomId_fkey" FOREIGN KEY ("washroomId") REFERENCES "Washroom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WashroomEdit" ADD CONSTRAINT "WashroomEdit_editorId_fkey" FOREIGN KEY ("editorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WashroomEdit" ADD CONSTRAINT "WashroomEdit_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- No policies on purpose; see the enable_rls migration.
ALTER TABLE "WashroomEdit" ENABLE ROW LEVEL SECURITY;
