-- ============================================================================
-- DIAGNOSTIC (lecture seule) — Versements rattachés à un mois ANTÉRIEUR à la création du compte
-- ----------------------------------------------------------------------------
-- Pourquoi : un membre dont le compte date de juin 2026 pouvait enregistrer 12 € « pour janvier 2026 ».
-- Ces 12 € couvraient janvier → juin, donc presque rien de ce qu'il devait réellement, et il restait
-- « en retard » de juillet à novembre. La règle (mois de création = mois de départ) est maintenant
-- appliquée par le code lui-même, partout : un tel versement est compté À PARTIR du mois de création.
--
-- ➜ AUCUNE correction de données n'est nécessaire : ce script ne modifie RIEN. Il sert seulement à voir
--   quels membres sont concernés (leur retard affiché va baisser) et à contrôler que cela te convient.
-- ============================================================================

SELECT u."lastName"                                   AS nom,
       u."firstName"                                  AS prenom,
       u."createdAt"::date                            AS compte_cree_le,
       c.amount                                       AS montant,
       c."monthReference"                             AS mois_reference,
       c."yearReference"                              AS annee_reference,
       c."validatedAt"::date                          AS valide_le
FROM contributions c
JOIN users u ON u.id = c."memberUserId"
WHERE c.status = 'VALIDATED'
  AND c.purpose IN ('REGULAR_QUOTA', 'LATE_QUOTA')
  AND c."monthReference" IS NOT NULL
  AND c."yearReference" IS NOT NULL
  AND (c."yearReference" * 12 + c."monthReference")
      < (EXTRACT(YEAR FROM u."createdAt") * 12 + EXTRACT(MONTH FROM u."createdAt"))
ORDER BY u."lastName", u."firstName", c."yearReference", c."monthReference";
