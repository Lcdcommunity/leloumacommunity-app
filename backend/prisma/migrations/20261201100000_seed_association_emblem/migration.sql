-- Emblème configurable par association.
-- Le drapeau guinéen était écrit en dur dans le web : toutes les associations EXISTANTES l'affichaient.
-- On l'enregistre pour elles afin que rien ne change à l'écran ; chaque super admin peut ensuite le modifier.
-- Les associations créées après cette migration démarrent sans emblème.
-- Migration additive : aucune table modifiée, aucune donnée existante écrasée.
INSERT INTO "association_settings" ("id", "associationId", "key", "value", "description", "createdAt", "updatedAt")
SELECT
  'emb_' || md5(a."id" || ':identity.emblem'),
  a."id",
  'identity.emblem',
  '{"mode":"FLAG","countryCode":"GN"}'::jsonb,
  'Emblème affiché (carte de membre, profil, menu)',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "associations" a
ON CONFLICT ("associationId", "key") DO NOTHING;
