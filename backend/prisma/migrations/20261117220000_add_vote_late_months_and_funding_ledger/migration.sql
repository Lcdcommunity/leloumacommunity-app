-- Vote des membres d'un projet : condition « à jour de cotisation » + fonds reçus comptabilisables.
-- Migration 100 % additive : 2 colonnes NULLABLES (aucune donnée existante n'est modifiée ou supprimée).

-- AlterTable : retard de cotisation toléré pour voter (NULL = aucune condition = comportement actuel)
ALTER TABLE "vote_sessions" ADD COLUMN "maxLateMonths" INTEGER;

-- AlterTable : écriture de caisse (ledger) liée à un financement encaissé (NULL = non comptabilisé)
ALTER TABLE "project_fundings" ADD COLUMN "ledgerEntryId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "project_fundings_ledgerEntryId_key" ON "project_fundings"("ledgerEntryId");

-- AddForeignKey
ALTER TABLE "project_fundings" ADD CONSTRAINT "project_fundings_ledgerEntryId_fkey" FOREIGN KEY ("ledgerEntryId") REFERENCES "ledger_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
