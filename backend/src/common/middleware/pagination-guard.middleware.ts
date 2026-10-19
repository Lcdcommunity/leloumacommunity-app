//backend/src/common/middleware/pagination-guard.middleware.ts
//
// v1.0 — 🔥 NOUVEAU (robustesse / montée en charge) : une cinquantaine de routes
//   de liste lisent `?page=` / `?pageSize=` sans aucun plafond : `?pageSize=1000000`
//   chargeait toute la table pour n'importe quel utilisateur connecté, et une
//   valeur invalide (`?page=abc`) produisait une erreur Prisma 500. Plutôt que de
//   corriger ces 50 contrôleurs un par un (cause racine = absence de garde
//   commune), ce middleware unique normalise les deux paramètres AVANT les
//   contrôleurs :
//     • `pageSize` > plafond → ramené au plafond ; valeur invalide ou < 1 →
//       paramètre retiré (la valeur par défaut de la route s'applique) ;
//     • `page` invalide ou < 1 → retiré (page 1) ; plafonné à 1 000 000.
//   Plafond configurable : MAX_PAGE_SIZE (défaut 10000 — le front charge
//   actuellement jusqu'à 10 000 lignes sur quelques écrans de listes complètes ;
//   baisse cette valeur quand ces écrans seront paginés). Fichier isolé.
//
import type { NextFunction, Request, Response } from 'express';

const MAX_PAGE = 1_000_000;

function resolveMaxPageSize(): number {
  const n = Number.parseInt(process.env.MAX_PAGE_SIZE ?? '', 10);
  return Number.isInteger(n) && n >= 1 ? n : 10_000;
}

function firstValue(v: unknown): unknown {
  return Array.isArray(v) ? v[0] : v;
}

export function paginationGuard(req: Request, _res: Response, next: NextFunction): void {
  const query = (req as any).query as Record<string, unknown> | undefined;
  if (!query) return next();

  if ('pageSize' in query) {
    const n = Number(firstValue(query.pageSize));
    if (!Number.isInteger(n) || n < 1) {
      delete query.pageSize;
    } else {
      query.pageSize = String(Math.min(n, resolveMaxPageSize()));
    }
  }

  if ('page' in query) {
    const n = Number(firstValue(query.page));
    if (!Number.isInteger(n) || n < 1) {
      delete query.page;
    } else {
      query.page = String(Math.min(n, MAX_PAGE));
    }
  }

  next();
}
