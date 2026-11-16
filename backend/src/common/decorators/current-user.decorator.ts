// backend/src/common/decorators/current-user.decorator.ts
//
// v1.1 — 🔥 CORRIGÉ : `antennaId` était déclaré mais JAMAIS renseigné par JwtStrategy (toujours undefined).
//   Il l'est désormais (première antenne) et `antennaIds` (toutes) a été ajouté — voir jwt.strategy.ts v1.2.
//
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UserRole } from '@prisma/client'; // 👈 AJOUTÉ pour le typage strict

export interface AuthUser {
  id: string;
  role: UserRole; // 👈 Changé de string à UserRole
  associationId: string; // 👈 Rendu obligatoire (crucial pour le Multi-tenant)
  antennaId?: string | null;
  antennaIds?: string[];
  email?: string;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const req = ctx.switchToHttp().getRequest<{ user: AuthUser }>();
    return req.user;
  },
);