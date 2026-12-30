// backend/src/modules/accounts/identifiers.db.ts
//
// v1.1 — 🔥 CORRIGÉ : deux comptes ne peuvent plus porter le même numéro ; l'indicatif du pays est ajouté
//   automatiquement. Tous les enregistrements d'un compte passent par ce fichier.
//
// v1.0 — 🆕 Recherche des comptes par téléphone et contrôle des identifiants avant écriture.
//
// Règles :
//   • un numéro appartient à un seul compte d'une association (comptes de la plateforme compris) ;
//   • sans e-mail, le numéro est l'identifiant de connexion : indicatif obligatoire, unique partout ;
//   • un doublon ancien ne bloque pas l'enregistrement tant qu'on ne touche pas au numéro.
//
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { resolveList, settingKey } from '../form-lists/form-lists-policy';
import { cleanEmail, digitsOf, normalizePhone, phoneTail, samePhone } from './identifiers';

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

export interface PhoneContext {
  associationId?: string | null;
  /** Pays à essayer dans l'ordre (pays de résidence saisi, pays de l'antenne…). */
  countries?: Array<string | null | undefined>;
  userId?: string;
}

/** Indicatif d'un pays d'après la liste « pays » de l'association (listes de départ à défaut). */
async function dialsOf(db: Db, associationId?: string | null): Promise<(country?: string | null) => string | undefined> {
  const row = associationId
    ? await db.associationSetting.findUnique({
        where: { associationId_key: { associationId, key: settingKey('country') } },
        select: { value: true },
      })
    : null;
  const items = resolveList('country', row?.value).items;
  return (country) => (country ? items.find((i) => i.value === country.trim())?.dial : undefined);
}

/** Indicatif à ajouter : pays saisi, sinon pays du compte, de son antenne, puis de l'association. */
export async function defaultDial(db: Db, context: PhoneContext): Promise<string | undefined> {
  if (context.associationId === 'NOUVELLE') context = { ...context, associationId: null };
  const dialOf = await dialsOf(db, context.associationId);
  for (const country of context.countries ?? []) {
    const dial = dialOf(country);
    if (dial) return dial;
  }
  if (context.userId) {
    const user = await db.user.findUnique({
      where: { id: context.userId },
      select: {
        country: true,
        memberships: { select: { antenna: { select: { country: true } } }, take: 1 },
        adminAssignments: { where: { isActive: true }, select: { antenna: { select: { country: true } } }, take: 1 },
      },
    });
    for (const country of [user?.country, user?.memberships[0]?.antenna?.country, user?.adminAssignments[0]?.antenna?.country]) {
      const dial = dialOf(country);
      if (dial) return dial;
    }
  }
  if (!context.associationId) return undefined;
  const association = await db.association.findUnique({ where: { id: context.associationId }, select: { country: true } });
  return dialOf(association?.country);
}

/** Numéro d'une organisation (siège, antenne) : indicatif ajouté, sans contrôle d'unicité. */
export async function formatOrgPhone(db: Db, raw: string | null | undefined, context: PhoneContext): Promise<string | null> {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  if (/[\/,;]/.test(value)) return value; // plusieurs numéros dans le même champ : laissé tel quel
  return normalizePhone(value, await defaultDial(db, context)) ?? value;
}

/** Autres comptes qui portent ce numéro, dans le périmètre où il doit rester unique. */
export async function phoneOwners(
  db: Db,
  phone: string,
  options: { userId?: string; associationId?: string | null } = {},
): Promise<User[]> {
  const { userId, associationId } = options;
  const candidates = (await findUsersByPhone(db, phone)).filter(
    (u) =>
      u.id !== userId &&
      u.status !== 'DELETED' &&
      (!associationId || !u.associationId || u.associationId === associationId),
  );
  const owners: User[] = [];
  for (const user of candidates) {
    // La recherche est souple (avec ou sans indicatif) : on confirme avec l'indicatif du titulaire.
    const theirs = normalizePhone(user.phone, await defaultDial(db, { associationId: user.associationId, userId: user.id }));
    if (!theirs || !phone.startsWith('+') || theirs === phone) owners.push(user);
  }
  return owners;
}

const TAKEN = 'Ce numéro de téléphone est déjà utilisé par un autre compte. Chaque compte doit avoir son propre numéro (ou aucun).';

async function assertPhoneFree(db: Db, phone: string, options: { userId?: string; associationId?: string | null }) {
  if (digitsOf(phone).length < 7) throw new BadRequestException('Ce numéro de téléphone est trop court.');
  if ((await phoneOwners(db, phone, options)).length > 0) throw new ConflictException(TAKEN);
}

/**
 * Valide et nettoie le couple e-mail / téléphone d'un compte à créer ou modifier.
 * Renvoie les valeurs à enregistrer (jamais de chaîne vide : elle violerait l'unicité de l'e-mail).
 */
export async function checkIdentifiers(
  db: Db,
  input: { email?: string | null; phone?: string | null } & PhoneContext,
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
  }
  if (!rawPhone) return { email, phone: null };

  const international = normalizePhone(rawPhone, await defaultDial(db, input));
  if (!email && !international) {
    throw new BadRequestException("Sans adresse e-mail, le numéro doit commencer par l'indicatif du pays (ex. +33, +224).");
  }
  const phone = international ?? rawPhone;
  // Sans e-mail, le numéro sert à se connecter : il doit être unique partout.
  await assertPhoneFree(db, phone, { userId: input.userId, associationId: email ? input.associationId : null });
  return { email, phone };
}

/**
 * Pour une MODIFICATION : ne contrôle que ce qui change réellement (un compte existant dont le numéro est déjà
 * partagé ou mal formé reste modifiable tant qu'on ne touche ni à son e-mail ni à son téléphone).
 */
export async function identifierChanges(
  db: Db,
  current: { id: string; email: string | null; phone: string | null },
  next: { email?: string | null; phone?: string | null; country?: string | null },
): Promise<{ email?: string | null; phone?: string | null }> {
  const email = next.email === undefined ? current.email : cleanEmail(next.email);
  const emailChanged = email !== current.email;
  const typed = next.phone === undefined ? current.phone : String(next.phone ?? '').trim() || null;
  if (!emailChanged && next.phone === undefined) return {};

  const account = await db.user.findUnique({ where: { id: current.id }, select: { associationId: true, country: true } });
  const context: PhoneContext = {
    userId: current.id,
    associationId: account?.associationId,
    countries: [next.country, account?.country],
  };
  const dial = typed ? await defaultDial(db, context) : undefined;
  const format = (value: string | null) => (value ? (normalizePhone(value, dial) ?? value) : null);
  let phone = format(typed);
  const sameNumber = phone === format(current.phone);

  if (!email) {
    // Le numéro devient (ou reste) le seul identifiant.
    if (!phone && current.phone && !emailChanged) {
      throw new BadRequestException("Ce compte n'a pas d'e-mail : son numéro sert à se connecter. Ajoutez d'abord un e-mail pour pouvoir l'effacer.");
    }
    if (emailChanged || !sameNumber) phone = (await checkIdentifiers(db, { email, phone, ...context })).phone;
  } else {
    if (emailChanged) {
      const other = await db.user.findUnique({ where: { email }, select: { id: true } });
      if (other && other.id !== current.id) throw new ConflictException('Un compte existe déjà avec cette adresse email.');
    }
    if (phone && !sameNumber) await assertPhoneFree(db, phone, context);
  }

  // Même numéro, seulement mis au format international : appliqué s'il n'est à personne d'autre.
  if (sameNumber && phone && phone !== current.phone && (await phoneOwners(db, phone, context)).length > 0) {
    phone = current.phone;
  }

  return {
    ...(emailChanged ? { email } : {}),
    ...(phone !== current.phone ? { phone } : {}),
  };
}
