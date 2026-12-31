-- Paiement facultatif des mois antérieurs à la création du compte.
-- Les versements déjà enregistrés gardent false : leur comptage ne change pas.
ALTER TABLE "contributions" ADD COLUMN "coversPriorMonths" BOOLEAN NOT NULL DEFAULT false;
