-- backend/prisma/scripts/activer-relances-retard.sql
--
-- OPTIONNEL — active les relances de retard (push hebdomadaire + message d'accueil) pour UNE association,
-- avec le message de Lelouma. Équivalent à l'écran « Relances de retard » du super admin (plus simple :
-- utilise plutôt l'écran). Réversible : remets "enabled" à false ou supprime la ligne.
--
-- Adapte le filtre (code OU nom) puis exécute dans Prisma Studio / psql. N'affecte AUCUNE autre association.
--
INSERT INTO association_settings (id, "associationId", key, value, description, "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  a.id,
  'members.lateReminders',
  '{"enabled":true,"intervalDays":7,"minLateMonths":1,"push":true,"banner":true,"title":"","message":"","paymentMethod":"Orange Money","paymentPhone":"+224628400056"}'::jsonb,
  'Relances des membres en retard de cotisation (push + bandeau)',
  NOW(),
  NOW()
FROM associations a
WHERE a.name ILIKE '%lelouma%'          -- ← adapte : a.code = 'TON_CODE'
ON CONFLICT ("associationId", key)
DO UPDATE SET value = EXCLUDED.value, "updatedAt" = NOW();
