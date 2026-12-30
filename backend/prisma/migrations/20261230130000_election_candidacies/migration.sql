-- Candidatures des membres aux élections : bouton d'ouverture, date limite, validation, annonce des résultats.
CREATE TYPE "CandidacyStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN');

ALTER TABLE "elections"
  ADD COLUMN "candidaciesOpen" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "candidaciesEndAt" TIMESTAMP(3),
  ADD COLUMN "resultsAnnouncedAt" TIMESTAMP(3),
  ADD COLUMN "announcedResults" JSONB;

CREATE TABLE "election_candidacies" (
  "id" TEXT NOT NULL,
  "electionId" TEXT NOT NULL,
  "positionId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "motivation" TEXT,
  "status" "CandidacyStatus" NOT NULL DEFAULT 'PENDING',
  "rejectionReason" TEXT,
  "reviewedByUserId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "election_candidacies_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "election_candidacies_electionId_userId_key" ON "election_candidacies"("electionId", "userId");
CREATE INDEX "election_candidacies_electionId_status_idx" ON "election_candidacies"("electionId", "status");

ALTER TABLE "election_candidacies" ADD CONSTRAINT "election_candidacies_electionId_fkey"
  FOREIGN KEY ("electionId") REFERENCES "elections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "election_candidacies" ADD CONSTRAINT "election_candidacies_positionId_fkey"
  FOREIGN KEY ("positionId") REFERENCES "election_positions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "election_candidacies" ADD CONSTRAINT "election_candidacies_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
