-- Suivi de projet, 2e étape : photos par relevé + journal des rappels de relevés en retard.
-- Migration 100 % additive : 2 nouvelles tables. Aucune table, colonne ou donnée existante
-- n'est modifiée ou supprimée.

-- CreateTable
CREATE TABLE "follow_up_entry_photos" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "fileAssetId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "follow_up_entry_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "follow_up_reminder_logs" (
    "id" TEXT NOT NULL,
    "associationId" TEXT NOT NULL,
    "projectFollowUpId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "overdueCount" INTEGER NOT NULL DEFAULT 0,
    "soonCount" INTEGER NOT NULL DEFAULT 0,
    "channels" TEXT NOT NULL DEFAULT '',
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "follow_up_reminder_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "follow_up_entry_photos_entryId_fileAssetId_key" ON "follow_up_entry_photos"("entryId", "fileAssetId");

-- CreateIndex
CREATE INDEX "follow_up_entry_photos_entryId_position_idx" ON "follow_up_entry_photos"("entryId", "position");

-- CreateIndex
CREATE INDEX "follow_up_entry_photos_fileAssetId_idx" ON "follow_up_entry_photos"("fileAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "follow_up_reminder_logs_projectFollowUpId_userId_periodKey_key" ON "follow_up_reminder_logs"("projectFollowUpId", "userId", "periodKey");

-- CreateIndex
CREATE INDEX "follow_up_reminder_logs_associationId_sentAt_idx" ON "follow_up_reminder_logs"("associationId", "sentAt");

-- AddForeignKey
ALTER TABLE "follow_up_entry_photos" ADD CONSTRAINT "follow_up_entry_photos_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "follow_up_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_entry_photos" ADD CONSTRAINT "follow_up_entry_photos_fileAssetId_fkey" FOREIGN KEY ("fileAssetId") REFERENCES "file_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_reminder_logs" ADD CONSTRAINT "follow_up_reminder_logs_associationId_fkey" FOREIGN KEY ("associationId") REFERENCES "associations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_reminder_logs" ADD CONSTRAINT "follow_up_reminder_logs_projectFollowUpId_fkey" FOREIGN KEY ("projectFollowUpId") REFERENCES "project_follow_ups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_reminder_logs" ADD CONSTRAINT "follow_up_reminder_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
