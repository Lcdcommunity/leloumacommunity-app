-- Contrats Grand Chef ⇄ association (achat / location) avec signature électronique par code e-mail.
-- Migration 100 % additive : 3 nouveaux enums + 1 nouvelle table. Aucune table, colonne ou
-- donnée existante n'est modifiée ou supprimée.

-- CreateEnum
CREATE TYPE "ContractType" AS ENUM ('PURCHASE', 'RENTAL');

-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('PENDING_SIGNATURE', 'SIGNED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ContractBillingPeriod" AS ENUM ('ONE_TIME', 'MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL');

-- CreateTable
CREATE TABLE "association_contracts" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "associationId" TEXT NOT NULL,
    "associationName" TEXT NOT NULL,
    "type" "ContractType" NOT NULL,
    "status" "ContractStatus" NOT NULL DEFAULT 'PENDING_SIGNATURE',
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" "CurrencyCode" NOT NULL,
    "billingPeriod" "ContractBillingPeriod" NOT NULL DEFAULT 'ONE_TIME',
    "durationMonths" INTEGER,
    "startDate" TIMESTAMP(3) NOT NULL,
    "autoRenew" BOOLEAN NOT NULL DEFAULT false,
    "noticeDays" INTEGER NOT NULL DEFAULT 30,
    "terms" JSONB NOT NULL,
    "documentText" TEXT NOT NULL,
    "documentHash" TEXT NOT NULL,
    "signatoryName" TEXT NOT NULL,
    "signatoryEmail" TEXT NOT NULL,
    "accessTokenHash" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "sendCount" INTEGER NOT NULL DEFAULT 0,
    "codeHash" TEXT,
    "codeExpiresAt" TIMESTAMP(3),
    "codeAttempts" INTEGER NOT NULL DEFAULT 0,
    "codeLastSentAt" TIMESTAMP(3),
    "codeWindowStartedAt" TIMESTAMP(3),
    "codeWindowCount" INTEGER NOT NULL DEFAULT 0,
    "signedAt" TIMESTAMP(3),
    "signedName" TEXT,
    "signedIp" TEXT,
    "signedUserAgent" TEXT,
    "signatureHash" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "association_contracts_pkey" PRIMARY KEY ("id")
);

-- Garde-fou : montant strictement positif
ALTER TABLE "association_contracts" ADD CONSTRAINT "association_contracts_amount_positive" CHECK ("amount" > 0);

-- CreateIndex
CREATE UNIQUE INDEX "association_contracts_reference_key" ON "association_contracts"("reference");
CREATE UNIQUE INDEX "association_contracts_accessTokenHash_key" ON "association_contracts"("accessTokenHash");
CREATE INDEX "association_contracts_associationId_createdAt_idx" ON "association_contracts"("associationId", "createdAt");
CREATE INDEX "association_contracts_status_createdAt_idx" ON "association_contracts"("status", "createdAt");
