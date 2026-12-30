-- Résultats d'élection masqués jusqu'à l'annonce officielle.
ALTER TABLE "elections" ADD COLUMN "announcementRequired" BOOLEAN NOT NULL DEFAULT true;

-- Les scrutins déjà terminés avant cette version restent consultables sans annonce.
UPDATE "elections" SET "announcementRequired" = false WHERE "status" IN ('CLOSED', 'ARCHIVED');

-- Les associations qui masquaient déjà les résultats « jusqu'à la clôture » passent à « jusqu'à l'annonce ».
UPDATE "association_settings"
SET "value" = jsonb_set("value"::jsonb, '{mode}', '"AFTER_ANNOUNCE"'), "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'elections.resultsVisibility' AND "value"->>'mode' = 'AFTER_CLOSE';
