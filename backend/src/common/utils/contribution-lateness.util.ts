// backend/src/common/utils/contribution-lateness.util.ts
//
// v1.2 — 🆕 Rattrapage FACULTATIF des mois d'avant l'inscription (`coversPriorMonths`, choisi explicitement) :
//   ces mois peuvent être payés mais ne sont jamais dus. Les versements sans ce choix sont comptés comme avant.
//
// v1.1 — 🆕 `lateMonthList` (quels mois sont dus) et `paidUntil`, pour la réponse « cotisation » sur WhatsApp.
//
// v1.0 — 🆕 NOUVEAU (retard de cotisation : UNE seule règle pour tout le code).
//
//   Problème corrigé : le calcul « mois couverts / mois de retard » était recopié dans une dizaine de fichiers
//   (member, admin, dashboard, contributions, communications, super-admin, élections, votes de projet, relances…)
//   et ces copies ne donnaient pas le même résultat : l'écran du membre partait de la date de CRÉATION du compte
//   alors que les écrans admin / élections / relances partaient de la date d'APPROBATION. Surtout, un versement
//   dont le mois de référence précédait la création du compte (ex. compte créé en juin, 12 € rattachés à
//   « janvier » → janvier à juin) couvrait surtout des mois où le membre n'existait pas encore : il restait
//   « en retard » de juillet à novembre alors qu'il avait bien payé.
//
//   RÈGLE (celle du propriétaire) :
//     1. Le MOIS DE CRÉATION du compte est le mois de départ du membre : aucun mois avant lui n'est dû.
//     2. Un versement ne peut pas commencer avant ce mois de départ : s'il est rattaché à un mois antérieur
//        (« janvier »), il est compté À PARTIR du mois de création — la somme versée n'est jamais perdue.
//     3. Payer plus que nécessaire (ex. de janvier à décembre) n'est jamais un retard : c'est un bonus.
//     4. Retard = nombre de mois ÉCHUS (hors mois courant), depuis le mois de départ, que les versements
//        ne couvrent pas. Un membre qui a payé tous ses mois échus n'est jamais retardataire.
//
//   Fonctions PURES (aucune base de données) : testables telles quelles. Les services importent ce fichier ;
//   ne plus recopier ces fonctions.
//
export interface QuotaContribution {
  monthReference: number | null;
  yearReference: number | null;
  validatedAt: Date | null;
  createdAt: Date;
  amount?: unknown;
  /** Obligatoire : toute lecture destinée à ce calcul doit sélectionner ce champ. */
  coversPriorMonths: boolean;
}

export interface MonthRef {
  month: number; // 1..12
  year: number;
}

const MAX_MONTHS_PER_PAYMENT = 48;
/** Jusqu'où un membre peut rattraper, à titre facultatif, des mois d'avant son inscription. */
export const MAX_PRIOR_MONTHS = 24;

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** Index absolu d'un mois (comparaison simple : année × 12 + mois). */
export function monthIndex(ref: MonthRef): number {
  return ref.year * 12 + ref.month;
}

/** Mois de départ d'un membre = mois de création de son compte. */
export function startMonthOf(joinDate: Date): MonthRef {
  return { month: joinDate.getMonth() + 1, year: joinDate.getFullYear() };
}

/** Ramène un mois de référence au mois de départ s'il lui est antérieur (jamais avant la création du compte). */
export function clampToStartMonth(ref: MonthRef, start: MonthRef): MonthRef {
  return monthIndex(ref) < monthIndex(start) ? { month: start.month, year: start.year } : ref;
}

/**
 * Mois de référence à enregistrer. Sans demande explicite, un mois antérieur à l'inscription est ramené au mois
 * d'inscription (règle 2). Avec `wantsPrior`, il est conservé (rattrapage facultatif, MAX_PRIOR_MONTHS au plus).
 */
export function anchorReference(
  ref: MonthRef,
  start: MonthRef,
  wantsPrior: boolean,
): { month: number; year: number; coversPriorMonths: boolean } {
  if (!wantsPrior || monthIndex(ref) >= monthIndex(start)) {
    return { ...clampToStartMonth(ref, start), coversPriorMonths: false };
  }
  const index = Math.max(monthIndex(ref), monthIndex(start) - MAX_PRIOR_MONTHS);
  return { month: ((index - 1) % 12) + 1, year: Math.floor((index - 1) / 12), coversPriorMonths: true };
}

/**
 * Mois couverts par les versements. Un seul versement peut couvrir plusieurs mois (montant ÷ tarif mensuel).
 * Avec `joinDate`, aucun versement ne commence avant le mois de création du compte (règle 2).
 */
export function buildCoveredMonths(
  contributions: QuotaContribution[],
  monthlyPrice: number,
  joinDate?: Date | null,
): Set<string> {
  const covered = new Set<string>();
  const start = joinDate ? startMonthOf(joinDate) : null;

  // Les rattrapages d'avant l'inscription passent en dernier : ils ne recouvrent jamais un mois déjà payé.
  const ordered = [...contributions].sort((a, b) => Number(a.coversPriorMonths) - Number(b.coversPriorMonths));

  for (const c of ordered) {
    const amt = c.amount != null ? Number(c.amount) : 0;
    const numMonths =
      monthlyPrice > 0 && amt > 0
        ? Math.min(MAX_MONTHS_PER_PAYMENT, Math.max(1, Math.floor(amt / monthlyPrice)))
        : 1;

    let ref: MonthRef;
    if (c.monthReference && c.yearReference) {
      ref = { month: c.monthReference, year: c.yearReference };
    } else {
      const d = new Date(c.validatedAt ?? c.createdAt);
      ref = { month: d.getMonth() + 1, year: d.getFullYear() };
    }
    if (start && !c.coversPriorMonths) ref = clampToStartMonth(ref, start);

    let { month: m, year: y } = ref;
    for (let i = 0; i < numMonths; i++) {
      // Rattrapage : le surplus glisse sur le prochain mois non payé, la somme versée n'est jamais perdue.
      while (c.coversPriorMonths && covered.has(monthKey(y, m))) {
        m++;
        if (m > 12) {
          m = 1;
          y++;
        }
      }
      covered.add(monthKey(y, m));
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
  }

  return covered;
}

/**
 * Nombre de mois ÉCHUS (le mois courant n'est jamais compté) non couverts, depuis le mois de création du compte.
 * `maxLookback` borne la fenêtre (24 mois par défaut) ; `now` permet de tester à une date donnée.
 */
export function computeLateMonths(
  covered: Set<string>,
  joinDate: Date,
  maxLookback = 24,
  now: Date = new Date(),
): number {
  const startIdx = monthIndex(startMonthOf(joinDate));

  let month = now.getMonth(); // mois précédent (getMonth() est 0-indexé : = mois courant − 1)
  let year = now.getFullYear();
  if (month < 1) {
    month = 12;
    year--;
  }

  let late = 0;
  for (let i = 0; i < maxLookback; i++) {
    if (year * 12 + month < startIdx) break;
    if (!covered.has(monthKey(year, month))) late++;
    month--;
    if (month < 1) {
      month = 12;
      year--;
    }
  }
  return late;
}

/** Plus ancien mois non couvert depuis la création du compte (défaut du formulaire de versement), ou null. */
export function findEarliestUncoveredMonth(
  covered: Set<string>,
  joinDate: Date,
  maxLookahead = 24,
): MonthRef | null {
  let { month: m, year: y } = startMonthOf(joinDate);
  for (let i = 0; i < maxLookahead; i++) {
    if (!covered.has(monthKey(y, m))) return { month: m, year: y };
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return null;
}

/** Raccourci : retard d'un membre à partir de ses versements validés (même règle partout). */
export function lateMonthsOf(
  contributions: QuotaContribution[],
  monthlyPrice: number,
  joinDate: Date,
  now: Date = new Date(),
): number {
  return computeLateMonths(buildCoveredMonths(contributions, monthlyPrice, joinDate), joinDate, 24, now);
}

/** Les mois dus, du plus ancien au plus récent : même fenêtre et même règle que `computeLateMonths`. */
export function lateMonthList(covered: Set<string>, joinDate: Date, maxLookback = 24, now: Date = new Date()): MonthRef[] {
  const startIdx = monthIndex(startMonthOf(joinDate));
  let month = now.getMonth();
  let year = now.getFullYear();
  if (month < 1) {
    month = 12;
    year--;
  }

  const late: MonthRef[] = [];
  for (let i = 0; i < maxLookback; i++) {
    if (year * 12 + month < startIdx) break;
    if (!covered.has(monthKey(year, month))) late.unshift({ month, year });
    month--;
    if (month < 1) {
      month = 12;
      year--;
    }
  }
  return late;
}

/** Dernier mois payé sans interruption à partir du mois courant, ou null si le mois courant n'est pas encore payé. */
export function paidUntil(covered: Set<string>, now: Date = new Date()): MonthRef | null {
  let month = now.getMonth() + 1;
  let year = now.getFullYear();
  let last: MonthRef | null = null;
  while (covered.has(monthKey(year, month))) {
    last = { month, year };
    month++;
    if (month > 12) {
      month = 1;
      year++;
    }
  }
  return last;
}
