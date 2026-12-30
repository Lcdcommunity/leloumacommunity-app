-- Nombre d'inscrits figé à la clôture des scrutins et des votes de projet.
-- Additif : colonnes facultatives, aucune donnée existante modifiée.
ALTER TABLE "elections" ADD COLUMN "electorateSnapshot" INTEGER;
ALTER TABLE "vote_sessions" ADD COLUMN "electorateSnapshot" INTEGER;
