-- Thème clair par défaut : seule la valeur par défaut des NOUVELLES lignes change.
-- Aucune préférence déjà enregistrée n'est modifiée (les choix « system » / « dark » existants sont conservés).
ALTER TABLE "user_preferences" ALTER COLUMN "theme" SET DEFAULT 'light';
