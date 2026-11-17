-- ============================================================================
-- OPTIONNEL — Corriger la devise des projets existants (audit des projets)
-- ----------------------------------------------------------------------------
-- Pourquoi : la colonne projects.currency vaut EUR par défaut. Les projets
-- créés avant la correction ont donc « EUR » alors que leurs montants sont
-- saisis en GNF/XOF… Le nouveau code résout la devise ainsi :
--   devise explicite du projet → devise par défaut de l'antenne → de l'association.
-- Ce script applique la même règle aux projets déjà en base.
--
-- ⚠️ À lancer UNE FOIS, après snapshot Neon. Vérifie d'abord avec le SELECT.
-- Ne touche qu'aux projets en EUR dont l'antenne / l'association n'est PAS en EUR.
-- ============================================================================

-- 1) Aperçu (lecture seule) : ce qui serait modifié
SELECT p.id, p.title, p.currency AS devise_actuelle,
       COALESCE(a."defaultCurrency", s."defaultCurrency") AS devise_cible
FROM projects p
LEFT JOIN antennas a      ON a.id = p."antennaId"
LEFT JOIN associations s  ON s.id = p."associationId"
WHERE p.currency = 'EUR'
  AND COALESCE(a."defaultCurrency", s."defaultCurrency") <> 'EUR';

-- 2) Application (décommente après vérification de l'aperçu)
-- BEGIN;
-- UPDATE projects p
-- SET currency = COALESCE(
--   (SELECT a."defaultCurrency" FROM antennas a WHERE a.id = p."antennaId"),
--   (SELECT s."defaultCurrency" FROM associations s WHERE s.id = p."associationId")
-- )
-- WHERE p.currency = 'EUR'
--   AND COALESCE(
--     (SELECT a."defaultCurrency" FROM antennas a WHERE a.id = p."antennaId"),
--     (SELECT s."defaultCurrency" FROM associations s WHERE s.id = p."associationId")
--   ) <> 'EUR';
-- COMMIT;
