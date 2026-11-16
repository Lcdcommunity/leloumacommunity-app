// backend/src/common/utils/antenna-scope.util.ts
//
// v1.0 — 🆕 NOUVEAU : périmètre d'antenne d'un utilisateur authentifié, en un seul endroit.
//   Contexte : `req.user` ne portait JAMAIS `antennaId` (JwtStrategy ne le renseignait pas) alors que
//   plusieurs contrôleurs (contributions, ledger, audit, projects) lisaient `user.antennaId` : pour un
//   ANTENNA_ADMIN, le filtre valait `undefined` ⇒ il voyait les données de TOUTES les antennes de son
//   association. JwtStrategy renseigne désormais `antennaIds` (toutes ses antennes) et `antennaId` (la
//   première / principale) ; ce utilitaire en déduit le filtre à appliquer.
//
//   Règles :
//     • ANTENNA_ADMIN : toujours restreint à ses antennes (affectations actives). Une antenne demandée
//       (?antennaId=) ne peut que RESTREINDRE ce périmètre ; hors périmètre ⇒ liste vide (jamais d'élargissement).
//       Aucune antenne ⇒ liste vide (fermé par défaut).
//     • MEMBER        : restreint à ses antennes (adhésions approuvées), même logique.
//     • SUPER_ADMIN / SYSTEM_ADMIN : pas de filtre, sauf l'antenne éventuellement demandée.
//
import { UserRole } from '@prisma/client';

interface ScopedUser {
  role: UserRole | string;
  antennaId?: string | null;
  antennaIds?: string[];
}

/** `undefined` = aucun filtre d'antenne ; sinon liste (éventuellement vide) des antennes autorisées. */
export function resolveAntennaScope(user: ScopedUser, requested?: string | null): string[] | undefined {
  const asked = typeof requested === 'string' && requested.trim() ? requested.trim() : undefined;

  if (user.role === UserRole.ANTENNA_ADMIN || user.role === UserRole.MEMBER) {
    const own = user.antennaIds ?? (user.antennaId ? [user.antennaId] : []);
    if (asked) return own.includes(asked) ? [asked] : [];
    return own;
  }
  return asked ? [asked] : undefined;
}

/** Fragment `where` Prisma pour une colonne antennaId nullable ou non, d'après le périmètre. */
export function antennaWhere(scope: string | string[] | undefined | null): { in: string[] } | string | undefined {
  if (Array.isArray(scope)) return { in: scope };
  return scope || undefined;
}
