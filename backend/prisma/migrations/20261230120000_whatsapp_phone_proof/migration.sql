-- Numéro prouvé par WhatsApp : on garde les chiffres prouvés. Si le membre change de numéro,
-- la preuve ne correspond plus et le compte redevient « non vérifié », sans autre traitement.
ALTER TABLE "users" ADD COLUMN "phoneVerifiedDigits" TEXT;
