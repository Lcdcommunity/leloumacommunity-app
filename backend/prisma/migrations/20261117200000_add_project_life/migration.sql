-- Vie des projets : jalons + financeurs (fonds collectés).
-- Migration 100 % additive : 2 nouveaux enums + 4 nouvelles tables (jalons, financeurs, émargement et bulletins
-- anonymes du vote des membres sur un projet). Aucune table, colonne ou
-- donnée existante n'est modifiée ou supprimée. (Le journal d'avancement réutilise `project_updates`
-- et le vote des membres réutilise `vote_sessions`, déjà présente.)

-- CreateEnum
CREATE TYPE "ProjectFundingStatus" AS ENUM ('PLEDGED', 'RECEIVED');

-- CreateEnum
CREATE TYPE "ProjectFunderType" AS ENUM ('MEMBERS', 'ANTENNA', 'PARTNER', 'DONOR', 'GRANT', 'OTHER');

-- CreateTable
CREATE TABLE "project_milestones" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "associationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "dueDate" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "completedByUserId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_fundings" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "associationId" TEXT NOT NULL,
    "funderType" "ProjectFunderType" NOT NULL DEFAULT 'OTHER',
    "funderName" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" "CurrencyCode" NOT NULL,
    "status" "ProjectFundingStatus" NOT NULL DEFAULT 'RECEIVED',
    "expectedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_fundings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_vote_participations" (
    "id" TEXT NOT NULL,
    "voteSessionId" TEXT NOT NULL,
    "voterUserId" TEXT NOT NULL,
    "castAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_vote_participations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_vote_ballots" (
    "id" TEXT NOT NULL,
    "voteSessionId" TEXT NOT NULL,
    "choice" "VoteChoice" NOT NULL,

    CONSTRAINT "project_vote_ballots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_vote_participations_voteSessionId_voterUserId_key" ON "project_vote_participations"("voteSessionId", "voterUserId");

-- CreateIndex
CREATE INDEX "project_vote_ballots_voteSessionId_choice_idx" ON "project_vote_ballots"("voteSessionId", "choice");

-- CreateIndex
CREATE INDEX "project_milestones_projectId_sortOrder_idx" ON "project_milestones"("projectId", "sortOrder");

-- CreateIndex
CREATE INDEX "project_milestones_associationId_dueDate_idx" ON "project_milestones"("associationId", "dueDate");

-- CreateIndex
CREATE INDEX "project_fundings_projectId_status_idx" ON "project_fundings"("projectId", "status");

-- CreateIndex
CREATE INDEX "project_fundings_associationId_createdAt_idx" ON "project_fundings"("associationId", "createdAt");

-- AddForeignKey
ALTER TABLE "project_milestones" ADD CONSTRAINT "project_milestones_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_fundings" ADD CONSTRAINT "project_fundings_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_vote_participations" ADD CONSTRAINT "project_vote_participations_voteSessionId_fkey" FOREIGN KEY ("voteSessionId") REFERENCES "vote_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_vote_ballots" ADD CONSTRAINT "project_vote_ballots_voteSessionId_fkey" FOREIGN KEY ("voteSessionId") REFERENCES "vote_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
