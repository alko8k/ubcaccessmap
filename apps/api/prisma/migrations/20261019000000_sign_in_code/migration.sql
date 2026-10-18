-- Sign-in codes for the iOS app: the emailed 6-digit code, hashed, plus a
-- count of wrong guesses. Both are additive, so code that predates them keeps
-- working.
ALTER TABLE "MagicLinkToken" ADD COLUMN "codeHash" TEXT;
ALTER TABLE "MagicLinkToken" ADD COLUMN "codeAttempts" INTEGER NOT NULL DEFAULT 0;
