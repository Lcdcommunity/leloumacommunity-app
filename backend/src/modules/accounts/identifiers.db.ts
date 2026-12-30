// backend/src/modules/accounts/identifiers.db.ts
//
// v1.0 — 🆕 Recherche des comptes par téléphone et contrôle des identifiants avant écriture.
//
// Règle : chaque compte doit pouvoir se connecter avec AU MOINS UN identifiant qui lui est propre.
//   • avec e-mail : le téléphone est un simple contact (une famille peut partager un numéro) ;
//   • sans e-mail : le téléphone doit avoir un indicatif et n'appartenir à aucun autre compte.
//
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { cleanEmail, phoneTail, samePhone, toInternationalPhone } from './identifiers';

type Db = Prisma.TransactionClient;

/** Comptes (non supprimés) portant ce numéro ; `associationId` restreint à l'espace visité. */
export async function findUsersByPhone(db: Db, phone: string, associationId?: string | null): Promise<User[]> {
  const tail = phoneTail(phone);
  if (!tail) return [];

  const rows = await db.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "users"
    WHERE "deletedAt" IS NULL AND "phone" IS NOT NULL
      AND right(regexp_replace("phone", '[^0-9]', '', 'g'), 7) = ${tail}
    LIMIT 50`;
  if (rows.length === 0) return [];

  const users = await db.user.findMany({
    where: {
      id: { in: rows.map((r) => r.id) },
      ...(associationId ? { OR: [{ associationId }, { associationId: null }] } : {}),
    },
  });
  return users.filter((u) => samePhone(u.phone, phone));
}

/**
 * Valide et nettoie le couple e-mail / téléphone d'un compte à créer ou modifier.
 * Renvoie les valeurs à enregistrer (jamais de chaîne vide : elle violerait l'unicité de l'e-mail).
 */
export async function checkIdentifiers(
  db: Db,
  input: { email?: string | null; phone?: string | null; userId?: string },
): Promise<{ email: string | null; phone: string | null }> {
  const email = cleanEmail(input.email);
  const rawPhone = String(input.phone ?? '').trim() || null;

  if (!email && !rawPhone) {
    throw new BadRequestException('Indiquez au moins une adresse e-mail ou un numéro de téléphone.');
  }

  if (email) {
    const other = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (other && other.id !== input.userId) {
      throw new ConflictException('Un compte existe déjà avec cette adresse email.');
    }
    return { email, phone: rawPhone };
  }

  const phone = toInternationalPhone(rawPhone);
  if (!phone) {
    throw new BadRequestException("Sans adresse e-mail, le numéro doit commencer par l'indicatif du pays (ex. +33, +224).");
  }
  const owners = await findUsersByPhone(db, phone);
  if (owners.some((u) => u.id !== input.userId)) {
    throw new ConflictException('Ce numéro de téléphone est déjà utilisé par un autre compte.');
  }
  return { email: null, phone };
}

/**
 * Pour une MODIFICATION : ne contrôle que ce qui change réellement (un compte existant dont le numéro est déjà
 * partagé ou mal formé reste modifiable tant qu'on ne touche ni à son e-mail ni à son téléphone).
 */
export async function identifierChanges(
  db: Db,
  current: { id: string; email: string | null; phone: string | null },
  next: { email?: string | null; phone?: string | null },
): Promise<{ email?: string | null; phone?: string | null }> {
  const email = next.email === undefined ? current.email : cleanEmail(next.email);
  const phone = next.phone === undefined ? current.phone : String(next.phone ?? '').trim() || null;
  const emailChanged = email !== current.email;
  const phoneChanged = phone !== current.phone;
  if (!emailChanged && !phoneChanged) return {};

  if (!emailChanged && email) return { phone };
  const checked = await checkIdentifiers(db, { email, phone, userId: current.id });
  return {
    ...(emailChanged ? { email: checked.email } : {}),
    ...(phoneChanged ? { phone: checked.phone } : {}),
  };
}
