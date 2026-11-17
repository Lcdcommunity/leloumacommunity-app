-- Projets : rattachement optionnel d'une dépense à un projet (budget réalisé = dépenses validées rattachées).
-- Migration 100 % ADDITIVE : 1 colonne nullable, 1 index, 1 clé étrangère (SET NULL). Aucune ligne existante modifiée.

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN "projectId" TEXT;

-- CreateIndex
CREATE INDEX "expenses_projectId_status_idx" ON "expenses"("projectId", "status");

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
