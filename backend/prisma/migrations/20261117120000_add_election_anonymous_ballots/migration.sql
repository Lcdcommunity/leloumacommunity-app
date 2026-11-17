-- Élections : bulletin anonyme (émargement séparé du choix), vote blanc, règles par scrutin, index.
-- Migration 100 % ADDITIVE : 2 nouvelles tables, 3 colonnes avec valeur par défaut sur "elections",
-- 1 index. Aucune ligne existante n'est modifiée ou supprimée (les anciens votes restent dans
-- "election_votes" et continuent d'être comptés).

-- AlterTable
ALTER TABLE "elections" ADD COLUMN "blankVoteEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "quorumPercent" INTEGER,
ADD COLUMN "maxLateMonths" INTEGER;

-- CreateTable
CREATE TABLE "election_participations" (
    "id" TEXT NOT NULL,
    "electionId" TEXT NOT NULL,
    "positionId" TEXT NOT NULL,
    "voterUserId" TEXT NOT NULL,
    "castAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "election_participations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "election_ballots" (
    "id" TEXT NOT NULL,
    "electionId" TEXT NOT NULL,
    "positionId" TEXT NOT NULL,
    "candidateId" TEXT,

    CONSTRAINT "election_ballots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "election_votes_candidateId_idx" ON "election_votes"("candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "election_participations_positionId_voterUserId_key" ON "election_participations"("positionId", "voterUserId");

-- CreateIndex
CREATE INDEX "election_participations_electionId_voterUserId_idx" ON "election_participations"("electionId", "voterUserId");

-- CreateIndex
CREATE INDEX "election_ballots_positionId_candidateId_idx" ON "election_ballots"("positionId", "candidateId");

-- CreateIndex
CREATE INDEX "election_ballots_candidateId_idx" ON "election_ballots"("candidateId");

-- CreateIndex
CREATE INDEX "election_ballots_electionId_idx" ON "election_ballots"("electionId");

-- AddForeignKey
ALTER TABLE "election_participations" ADD CONSTRAINT "election_participations_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "elections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "election_participations" ADD CONSTRAINT "election_participations_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "election_positions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "election_participations" ADD CONSTRAINT "election_participations_voterUserId_fkey" FOREIGN KEY ("voterUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "election_ballots" ADD CONSTRAINT "election_ballots_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "elections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "election_ballots" ADD CONSTRAINT "election_ballots_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "election_positions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "election_ballots" ADD CONSTRAINT "election_ballots_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "election_candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
