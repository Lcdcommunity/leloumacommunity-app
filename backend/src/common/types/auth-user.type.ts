// backend/src/common/types/auth-user.type.ts
//
// v1.1 — 🔥 CORRIGÉ : `antennaId` n'était jamais renseigné (voir jwt.strategy.ts v1.2) ; ajout de `antennaIds`.
//
import { UserRole, UserStatus } from '@prisma/client';

export type AuthUser = {
  id: string;
  associationId: string;
  role: UserRole;
  status: UserStatus;
  email: string;
  firstName?: string;
  lastName?: string;
  antennaId?: string | null; // 👈 Harmonisation avec Prisma (null autorisé)
  antennaIds?: string[]; // toutes les antennes (affectations d'un admin / adhésions d'un membre)
};