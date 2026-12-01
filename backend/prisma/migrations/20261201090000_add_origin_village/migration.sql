-- Listes des formulaires gérées par chaque association + village d'origine.
-- Migration additive : 1 nouvelle colonne, et la reprise (sans écrasement) de l'ancienne liste de communes pour les
-- SEULES associations dont des fiches utilisent déjà ces valeurs. Aucune donnée existante n'est modifiée ni supprimée.

-- 1) Village d'origine : le champ était saisi dans les formulaires mais n'avait aucune colonne.
ALTER TABLE "users" ADD COLUMN "originVillage" TEXT;

-- 2) La liste de communes était écrite en dur dans le web. Les associations qui s'en servent la conservent, désormais
--    modifiable par leur super admin. Les autres démarrent avec une liste vide (saisie libre).
WITH legacy AS (
  SELECT ARRAY[
    'C. Urbaine', 'Lafou', 'Manda', 'Balaya', 'Thiaguel Bori', 'Parawol',
    'Sagalé', 'Hérico', 'Diountou', 'Korbé', 'Linsan'
  ]::TEXT[] AS names
),
legacy_items AS (
  SELECT jsonb_agg(jsonb_build_object('value', t.name) ORDER BY t.position) AS items
  FROM legacy, unnest(legacy.names) WITH ORDINALITY AS t(name, position)
)
INSERT INTO "association_settings" ("id", "associationId", "key", "value", "description", "createdAt", "updatedAt")
SELECT
  'fl_' || md5(a."id" || ':originCommune'),
  a."id",
  'formLists.originCommune',
  jsonb_build_object('items', legacy_items.items, 'label', NULL, 'allowOther', true),
  'Liste des formulaires : originCommune',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "associations" a
CROSS JOIN legacy
CROSS JOIN legacy_items
WHERE COALESCE(cardinality(a."originLocalities"), 0) = 0
  AND EXISTS (
    SELECT 1 FROM "users" u
    WHERE u."associationId" = a."id" AND u."originSubPrefecture" = ANY (legacy.names)
  )
ON CONFLICT ("associationId", "key") DO NOTHING;
