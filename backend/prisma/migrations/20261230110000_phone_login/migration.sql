-- Connexion par e-mail OU numéro de téléphone. Rétro-compatible : aucune donnée modifiée.

-- L'e-mail devient facultatif (l'unicité est conservée ; plusieurs NULL sont permis par PostgreSQL).
ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;

-- Mot de passe provisoire donné par un administrateur.
ALTER TABLE "users" ADD COLUMN "tempPasswordExpiresAt" TIMESTAMP(3);

-- Recherche rapide d'un compte par les 7 derniers chiffres du numéro (les numéros restent saisis librement).
CREATE INDEX "users_phone_tail_idx" ON "users" ((right(regexp_replace("phone", '[^0-9]', '', 'g'), 7)));
