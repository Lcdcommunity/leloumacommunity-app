-- Suivi de projet (fiches de suivi : reboisement, etc.).
-- Migration 100 % additive : 1 nouvel enum + 4 nouvelles tables. Aucune table, colonne ou
-- donnée existante n'est modifiée ou supprimée.

-- CreateEnum
CREATE TYPE "FollowUpRecordStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'CLOSED');

-- CreateTable
CREATE TABLE "follow_up_templates" (
    "id" TEXT NOT NULL,
    "associationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "subjectLabel" TEXT NOT NULL DEFAULT 'Fiche',
    "config" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "follow_up_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_follow_ups" (
    "id" TEXT NOT NULL,
    "associationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "templateId" TEXT,
    "name" TEXT NOT NULL,
    "subjectLabel" TEXT NOT NULL DEFAULT 'Fiche',
    "config" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_follow_ups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "follow_up_records" (
    "id" TEXT NOT NULL,
    "associationId" TEXT NOT NULL,
    "antennaId" TEXT NOT NULL,
    "projectFollowUpId" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "referenceDate" TIMESTAMP(3) NOT NULL,
    "info" JSONB NOT NULL,
    "searchText" TEXT NOT NULL DEFAULT '',
    "status" "FollowUpRecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "totalCheckpoints" INTEGER NOT NULL DEFAULT 0,
    "entriesCount" INTEGER NOT NULL DEFAULT 0,
    "lastState" TEXT,
    "lastStateTone" TEXT,
    "lastEntryAt" TIMESTAMP(3),
    "nextDueAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "follow_up_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "follow_up_entries" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "checkpointKey" TEXT NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "data" JSONB NOT NULL,
    "recordedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "follow_up_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "follow_up_templates_associationId_isActive_idx" ON "follow_up_templates"("associationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "follow_up_templates_associationId_code_key" ON "follow_up_templates"("associationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "project_follow_ups_projectId_key" ON "project_follow_ups"("projectId");

-- CreateIndex
CREATE INDEX "project_follow_ups_associationId_isActive_idx" ON "project_follow_ups"("associationId", "isActive");

-- CreateIndex
CREATE INDEX "follow_up_records_projectFollowUpId_antennaId_status_idx" ON "follow_up_records"("projectFollowUpId", "antennaId", "status");

-- CreateIndex
CREATE INDEX "follow_up_records_projectFollowUpId_createdAt_idx" ON "follow_up_records"("projectFollowUpId", "createdAt");

-- CreateIndex
CREATE INDEX "follow_up_records_associationId_antennaId_nextDueAt_idx" ON "follow_up_records"("associationId", "antennaId", "nextDueAt");

-- CreateIndex
CREATE INDEX "follow_up_entries_recordId_dueDate_idx" ON "follow_up_entries"("recordId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "follow_up_entries_recordId_checkpointKey_key" ON "follow_up_entries"("recordId", "checkpointKey");

-- AddForeignKey
ALTER TABLE "follow_up_templates" ADD CONSTRAINT "follow_up_templates_associationId_fkey" FOREIGN KEY ("associationId") REFERENCES "associations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_templates" ADD CONSTRAINT "follow_up_templates_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_follow_ups" ADD CONSTRAINT "project_follow_ups_associationId_fkey" FOREIGN KEY ("associationId") REFERENCES "associations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_follow_ups" ADD CONSTRAINT "project_follow_ups_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_follow_ups" ADD CONSTRAINT "project_follow_ups_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "follow_up_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_follow_ups" ADD CONSTRAINT "project_follow_ups_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_records" ADD CONSTRAINT "follow_up_records_associationId_fkey" FOREIGN KEY ("associationId") REFERENCES "associations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_records" ADD CONSTRAINT "follow_up_records_antennaId_fkey" FOREIGN KEY ("antennaId") REFERENCES "antennas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_records" ADD CONSTRAINT "follow_up_records_projectFollowUpId_fkey" FOREIGN KEY ("projectFollowUpId") REFERENCES "project_follow_ups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_records" ADD CONSTRAINT "follow_up_records_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_entries" ADD CONSTRAINT "follow_up_entries_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "follow_up_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_entries" ADD CONSTRAINT "follow_up_entries_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
