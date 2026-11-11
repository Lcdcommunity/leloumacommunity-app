// backend/src/modules/contracts/contract-template.ts
//
// v1.0 — 🆕 NOUVEAU : modèle du contrat Grand Chef ⇄ association (achat OU location de l'instance).
//   Produit un document structuré (parties, préambule, articles numérotés, annexes) à partir des
//   conditions saisies à la création de l'association. Le texte est figé dans la base au moment
//   de l'émission : modifier ce modèle plus tard n'altère JAMAIS un contrat déjà émis ou signé.
//   Les renvois « article N » sont calculés automatiquement ({{art:clé}}) : on peut ajouter ou
//   retirer un article conditionnel sans casser la numérotation.
//
//   ⚠️ Modèle de rédaction : à faire relire par un juriste du pays d'exercice du Prestataire avant
//   usage commercial (droit applicable, juridiction, taux de pénalités, mentions obligatoires).
//
import type {
  ContractAnnex, ContractArticle, ContractBlock, ContractDocument, ContractParty, ContractTerms,
} from './contract.types';
import {
  BILLING_ADVERB, BILLING_LABEL, BILLING_MONTHS, addMonthsUtc, amountToFrenchWords,
  formatDateFr, formatMoney,
} from './contract-format.util';

export const CONTRACT_TEMPLATE_VERSION = '1.0';

export interface BuildContractArgs {
  reference: string;
  issuedAt: Date;
  provider: ContractParty;
  client: ContractParty;
  terms: ContractTerms;
  /** Nom commercial de la plateforme (ex. « AssoGlobal »). */
  platformName: string;
  governingLaw: string;
  jurisdiction: string;
}

type Draft<T> = Omit<T, 'number'>;

const p = (text: string): ContractBlock => ({ kind: 'p', text });
const li = (...items: string[]): ContractBlock => ({ kind: 'li', items });
const kv = (rows: Array<[string, string]>): ContractBlock => ({ kind: 'kv', rows });

function typo(text: string): string {
  return text.replace(/'/g, '’');
}

export interface PaymentRow { label: string; due: string; amount: string }

/** Échéancier de paiement (annexe 4) — calculé, jamais saisi à la main. */
export function buildPaymentSchedule(terms: ContractTerms): { rows: PaymentRow[]; total: number } {
  const start = new Date(`${terms.startDate}T00:00:00.000Z`);
  const cur = terms.currency;
  const rows: PaymentRow[] = [];
  let total = 0;

  if (terms.type === 'PURCHASE') {
    const deposit = terms.depositAmount ?? 0;
    if (deposit > 0) {
      rows.push({ label: 'Acompte', due: 'À la signature du Contrat', amount: formatMoney(deposit, cur) });
    }
    const balance = Math.round((terms.amount - deposit) * 100) / 100;
    if (balance > 0) {
      rows.push({
        label: deposit > 0 ? 'Solde du prix' : 'Prix d\'achat',
        due: `${terms.paymentTermDays} jour(s) après la facture émise à la Date d'Effet`,
        amount: formatMoney(balance, cur),
      });
    }
    total = terms.amount;
    return { rows, total };
  }

  // Location
  if (terms.depositAmount && terms.depositAmount > 0) {
    rows.push({ label: 'Dépôt de garantie', due: 'À la signature du Contrat', amount: formatMoney(terms.depositAmount, cur) });
  }
  if (terms.billingPeriod === 'ONE_TIME') {
    rows.push({
      label: `Loyer pour toute la durée (${terms.durationMonths} mois)`,
      due: `${terms.paymentTermDays} jour(s) après la facture émise à la Date d'Effet`,
      amount: formatMoney(terms.amount, cur),
    });
    total = terms.amount;
  } else {
    const step = BILLING_MONTHS[terms.billingPeriod];
    const count = Math.min(120, Math.ceil((terms.durationMonths ?? 12) / step));
    for (let i = 0; i < count; i++) {
      const due = addMonthsUtc(start, i * step);
      rows.push({
        label: `Loyer ${i + 1}/${count}`,
        due: `Facture du ${formatDateFr(due)}, payable sous ${terms.paymentTermDays} jour(s)`,
        amount: formatMoney(terms.amount, cur),
      });
    }
    total = Math.round(terms.amount * count * 100) / 100;
  }
  return { rows, total };
}

export function buildContractDocument(args: BuildContractArgs): ContractDocument {
  const { terms: t, provider, client, platformName } = args;
  const cur = t.currency;
  const isPurchase = t.type === 'PURCHASE';
  const start = new Date(`${t.startDate}T00:00:00.000Z`);
  const startFr = formatDateFr(start);
  const price = formatMoney(t.amount, cur);
  const priceWords = amountToFrenchWords(t.amount, cur);
  const schedule = buildPaymentSchedule(t);
  const periodic = !isPurchase && t.billingPeriod !== 'ONE_TIME';
  const taxText =
    t.taxMode === 'EXCLUDING_TAX'
      ? 'hors taxes ; la taxe sur la valeur ajoutée ou toute taxe équivalente applicable est ajoutée au taux en vigueur à la date de facturation'
      : t.taxMode === 'INCLUDING_TAX'
        ? 'toutes taxes comprises'
        : "nets de taxes, le Prestataire déclarant ne pas être assujetti à la taxe sur la valeur ajoutée (ou taxe équivalente) à la date du Contrat ; si cette situation évoluait, les taxes applicables s'ajouteraient aux prix au taux en vigueur";
  const taxShort =
    t.taxMode === 'EXCLUDING_TAX' ? 'hors taxes' : t.taxMode === 'INCLUDING_TAX' ? 'toutes taxes comprises' : 'nets de taxes';
  const providerName = provider.name;
  const clientName = client.name;
  const typeWord = isPurchase ? 'ACHAT' : 'LOCATION';

  const A: Array<Draft<ContractArticle> & { when?: boolean }> = [];
  const add = (key: string, title: string, blocks: ContractBlock[], when = true) => {
    if (when) A.push({ key, title, blocks });
  };

  // ── 1 ── Définitions ────────────────────────────────────────────────────────
  add('definitions', 'Définitions', [
    p('Les termes ci-dessous, lorsqu\'ils commencent par une majuscule, ont le sens suivant, qu\'ils soient employés au singulier ou au pluriel :'),
    kv([
      ['Administrateur Principal', `la personne physique désignée par le Client (le Signataire) qui reçoit les accès initiaux à l'Instance et peut créer d'autres administrateurs (administrateurs d'antenne, etc.).`],
      ['Contrat', `le présent contrat, son préambule, ses articles et ses annexes, ainsi que tout avenant écrit signé des Parties.`],
      ['Date d\'Effet', `la date de signature électronique du Contrat par le Client ou, si elle est postérieure, la Date de Début indiquée à l'Annexe 1 (${startFr}).`],
      ['Données du Client', `l'ensemble des données, contenus et fichiers saisis, importés ou générés par le Client et ses Utilisateurs dans l'Instance, y compris les données personnelles des membres.`],
      ['Identifiants', `l'adresse e-mail de connexion et le mot de passe choisi par l'Administrateur Principal, ainsi que tout code, jeton ou lien d'accès personnel.`],
      ['Instance', `l'espace dédié, isolé et personnalisé (nom, logo, couleurs, police, éventuel nom de domaine) déployé pour le Client sur la Plateforme.`],
      ['Plateforme', `la plateforme logicielle de gestion associative ${platformName} (« Grand Chef »), accessible en ligne, ses modules, interfaces, API, applications web installables et documentations, dans leur version en vigueur.`],
      ['Services', `l'ensemble des prestations décrites à l'article {{art:services}} et à l'Annexe 2.`],
      ['Utilisateurs', `les personnes autorisées par le Client à accéder à l'Instance (administrateurs, membres, etc.), placées sous sa responsabilité.`],
      ['Parties', `le Prestataire et le Client, ensemble ; « Partie » désigne l'une d'elles.`],
    ]),
  ]);

  // ── 2 ── Objet, documents, priorité ─────────────────────────────────────────
  add('object', 'Objet et documents contractuels', [
    p(`Le Contrat a pour objet de définir les conditions dans lesquelles le Prestataire ${isPurchase ? `concède au Client, moyennant le prix d'achat indiqué à l'article {{art:price}}, une licence d'utilisation perpétuelle de la Plateforme au travers d'une Instance dédiée` : `met à la disposition du Client, moyennant le loyer indiqué à l'article {{art:price}}, un droit d'accès et d'utilisation de la Plateforme au travers d'une Instance dédiée, pendant la durée prévue à l'article {{art:duration}}`}, et fournit les Services associés.`),
    p('Le Contrat est formé des documents suivants, présentés par ordre de priorité décroissant en cas de contradiction : (i) les Conditions Particulières (Annexe 1) ; (ii) le corps du Contrat (articles) ; (iii) l\'Annexe 2 (description des Services et niveaux de service) ; (iv) l\'Annexe 3 (traitement de données personnelles) ; (v) l\'Annexe 4 (échéancier de paiement). Toutefois, l\'Annexe 3 prévaut sur tout autre document pour les questions de protection des données personnelles.'),
    p('Le Contrat annule et remplace tout accord, proposition ou échange antérieur relatif au même objet. Les conditions générales d\'achat ou de souscription du Client ne s\'appliquent pas.'),
  ]);

  // ── 3 ── Services ───────────────────────────────────────────────────────────
  add('services', 'Description des Services', [
    p('Le Prestataire fournit au Client une Instance de la Plateforme comprenant, selon la version en vigueur et sans que cette liste soit limitative, les fonctionnalités suivantes :'),
    li(
      'gestion des membres, des antennes (sections locales) et des rôles (administrateur principal, administrateurs d\'antenne, membres) ;',
      'cartes de membre virtuelles avec code QR de vérification ;',
      'suivi des cotisations, contributions, dépenses, budgets et projets, avec comptabilité multi-devises et journal d\'audit ;',
      'organisation d\'événements, convocations et rappels, avec envoi d\'invitations par e-mail et fichier calendrier ;',
      'communication par e-mail, SMS (selon disponibilité) et notifications push ;',
      'gestion documentaire, élections et votes en ligne ;',
      'personnalisation de l\'Instance (logo, couleurs, police, nom de domaine) et interface en plusieurs langues ;',
      'console d\'administration du Prestataire pour le déploiement, la supervision technique et le support.',
    ),
    p('Le Prestataire peut faire évoluer la Plateforme (corrections, améliorations, nouvelles fonctionnalités) sans que ces évolutions ne diminuent substantiellement les fonctionnalités essentielles décrites ci-dessus. Les développements spécifiques demandés par le Client font l\'objet d\'un devis séparé et d\'un avenant.'),
  ]);

  // ── 4 ── Régime applicable (achat / location) ───────────────────────────────
  if (isPurchase) {
    add('regime', 'Régime applicable : achat (licence perpétuelle)', [
      p('Le Client acquiert, à la Date d\'Effet et sous réserve du paiement intégral du prix, une licence d\'utilisation de la Plateforme, à titre personnel, non exclusive, non cessible et non sous-licenciable, pour le monde entier et pour une durée illimitée (« licence perpétuelle »), limitée à une Instance et aux besoins propres de l\'association du Client et de ses membres.'),
      p('L\'achat porte sur le droit d\'utiliser l\'Instance et sur sa configuration ; il ne transfère au Client ni la propriété de la Plateforme, ni celle de son code source, de ses algorithmes, de sa documentation, de ses marques ou de ses éléments graphiques, qui demeurent la propriété exclusive du Prestataire et de ses concédants (article {{art:ip}}).'),
      p(`L'Instance reste exploitée et hébergée par le Prestataire. Le prix d'achat comprend le déploiement, la configuration initiale et le support et la maintenance corrective pendant ${t.supportMonths} mois à compter de la Date d'Effet (la « Période de Support Incluse »). ${t.maintenanceAmount ? `Au-delà, le support et la maintenance sont fournis moyennant une redevance annuelle de ${formatMoney(t.maintenanceAmount, cur)} (${amountToFrenchWords(t.maintenanceAmount, cur)}), ${taxText}, révisable dans les conditions de l'article {{art:price}}. Le Client peut y renoncer à chaque échéance annuelle par notification écrite adressée avant l'échéance, auquel cas l'Instance reste utilisable en l'état, sans support ni évolutions, et sans garantie de compatibilité avec les évolutions de l'environnement technique.` : `Au-delà, le support et la maintenance peuvent être souscrits auprès du Prestataire selon ses conditions tarifaires en vigueur, sans obligation pour le Client.`}`),
      p('Le droit d\'utilisation perpétuel est subordonné au respect du Contrat par le Client, notamment des articles relatifs à la propriété intellectuelle et à l\'usage conforme. En cas de manquement grave non réparé après mise en demeure, le Prestataire peut résilier la licence dans les conditions de l\'article {{art:termination}}.'),
    ]);
  } else {
    add('regime', 'Régime applicable : location (droit d\'accès et d\'usage)', [
      p('Le Prestataire met à la disposition du Client, pendant la durée du Contrat, un droit d\'accès et d\'utilisation de l\'Instance, à titre personnel, non exclusif, non cessible et non sous-licenciable, pour les besoins propres de l\'association du Client et de ses membres.'),
      p('La location n\'emporte aucun transfert de propriété : la Plateforme, son code source, sa documentation, ses marques et ses éléments graphiques demeurent la propriété exclusive du Prestataire et de ses concédants (article {{art:ip}}). À l\'expiration ou à la résiliation du Contrat, le droit d\'accès prend fin dans les conditions des articles {{art:termination}} et {{art:reversibility}}.'),
      p('Le loyer comprend l\'hébergement de l\'Instance, la maintenance corrective et évolutive, les mises à jour de la Plateforme et le support décrit à l\'Annexe 2, pendant toute la durée de la location.'),
    ]);
  }

  // ── 5 ── Mise en service ────────────────────────────────────────────────────
  add('deployment', 'Mise en service, accès et recette', [
    p('Le Prestataire déploie l\'Instance au nom du Client et en informe l\'Administrateur Principal par un message électronique unique contenant : (i) son identifiant de connexion (son adresse e-mail) ; (ii) un lien personnel et à durée limitée lui permettant de définir son mot de passe ; (iii) le lien de connexion à l\'Instance ; (iv) le présent Contrat, à signer en ligne.'),
    p('Par mesure de sécurité, le mot de passe n\'est jamais envoyé en clair par e-mail : il est choisi personnellement par l\'Administrateur Principal. Les Identifiants sont strictement personnels et confidentiels (article {{art:client_obligations}}).'),
    p(`Le Client dispose d'un délai de ${t.signatureDeadlineDays} jour(s) à compter de l'envoi du Contrat pour le signer. Passé ce délai sans signature ni observation, le Prestataire peut suspendre l'accès à l'Instance jusqu'à régularisation, après un dernier rappel adressé à l'Administrateur Principal.`),
    p('L\'Instance est réputée acceptée sans réserve à l\'expiration d\'un délai de quinze (15) jours suivant la première connexion de l\'Administrateur Principal, sauf notification écrite et motivée, dans ce délai, d\'une non-conformité substantielle aux fonctionnalités décrites à l\'Annexe 2. Le Prestataire corrige alors la non-conformité dans un délai raisonnable.'),
  ]);

  // ── 6 ── Durée ──────────────────────────────────────────────────────────────
  add('duration', 'Date d\'effet et durée', isPurchase ? [
    p(`Le Contrat prend effet à la Date d'Effet. Le droit d'utilisation est consenti pour une durée illimitée. Les obligations de support et de maintenance incluses au prix courent pendant la Période de Support Incluse de ${t.supportMonths} mois ; les stipulations relatives à la confidentialité, à la protection des données, à la propriété intellectuelle et à la responsabilité survivent à la fin du Contrat.`),
  ] : [
    p(`Le Contrat prend effet à la Date d'Effet pour une durée initiale de ${t.durationMonths} mois, courant à compter de la Date de Début (${startFr}).`),
    t.autoRenew
      ? p(`À l'issue de la durée initiale, le Contrat est reconduit tacitement pour des périodes successives de ${t.durationMonths} mois, sauf dénonciation par l'une des Parties notifiée par écrit au moins ${t.noticeDays} jour(s) avant l'échéance de la période en cours. Le Prestataire informe le Client, par écrit, de la possibilité de ne pas reconduire le Contrat dans un délai raisonnable avant la date limite de dénonciation.`)
      : p(`À l'issue de la durée initiale, le Contrat prend fin de plein droit, sans reconduction tacite. Les Parties peuvent convenir de le renouveler par avenant écrit ; le Prestataire s'efforce d'adresser sa proposition de renouvellement au moins ${t.noticeDays} jour(s) avant l'échéance.`),
  ]);

  // ── 7 ── Prix ───────────────────────────────────────────────────────────────
  add('price', 'Prix, facturation et paiement', [
    p(isPurchase
      ? `Prix d'achat : ${price} (${priceWords}), ${taxText}.`
      : periodic
        ? `Loyer : ${price} (${priceWords}) par période ${BILLING_LABEL[t.billingPeriod]}, ${taxText}, facturé ${BILLING_ADVERB[t.billingPeriod]} pendant toute la durée du Contrat, soit un total de ${formatMoney(schedule.total, cur)} (${amountToFrenchWords(schedule.total, cur)}) sur la durée initiale.`
        : `Loyer : ${price} (${priceWords}) pour toute la durée initiale de ${t.durationMonths} mois, ${taxText}, payable en une seule fois.`),
    ...(t.depositAmount ? [p(isPurchase
      ? `Un acompte de ${formatMoney(t.depositAmount, cur)} (${amountToFrenchWords(t.depositAmount, cur)}) est exigible à la signature du Contrat et s'impute sur le prix.`
      : `Un dépôt de garantie de ${formatMoney(t.depositAmount, cur)} (${amountToFrenchWords(t.depositAmount, cur)}) est exigible à la signature du Contrat. Il garantit l'exécution des obligations du Client, ne porte pas intérêts et est restitué, déduction faite des sommes restant dues, dans un délai de trente (30) jours après la fin du Contrat.`)] : []),
    p(`Les factures sont payables dans un délai de ${t.paymentTermDays} jour(s) à compter de leur date d'émission, par le moyen suivant : ${t.paymentMethod}. Les frais bancaires et de change éventuels sont à la charge du Client ; le Prestataire doit recevoir la somme facturée nette de ces frais. L'échéancier prévisionnel figure à l'Annexe 4.`),
    p(`Tout retard de paiement entraîne, de plein droit et sans mise en demeure préalable, l'application de pénalités de retard au taux annuel de ${String(t.latePenaltyPercent).replace('.', ',')} % calculées sur le montant exigible, prorata temporis à compter du lendemain de l'échéance jusqu'au paiement complet, ainsi que, le cas échéant, de l'indemnité forfaitaire de recouvrement prévue par la loi applicable. Ces stipulations sont sans préjudice de la suspension prévue à l'article {{art:suspension}}.`),
    ...(isPurchase ? [] : [p('Le Prestataire peut réviser le loyer à chaque date anniversaire ou à chaque reconduction, moyennant un préavis écrit d\'au moins soixante (60) jours. Si le Client refuse la révision, il peut résilier le Contrat pour l\'échéance concernée sans pénalité, par notification écrite avant l\'entrée en vigueur du nouveau tarif ; à défaut, il est réputé l\'accepter.')]),
    ...(isPurchase && t.maintenanceAmount ? [p('La redevance annuelle de maintenance peut être révisée dans les mêmes conditions de préavis (soixante (60) jours) avant chaque échéance annuelle.')] : []),
    p('Sauf stipulation contraire, tout mois commencé est dû ; aucune compensation ne peut être opérée par le Client sans l\'accord écrit du Prestataire ; les sommes versées ne sont pas remboursables, sauf manquement du Prestataire dûment constaté et dans la limite prévue à l\'article {{art:liability}}.'),
  ]);

  // ── 8 ── Commission (conditionnel) ──────────────────────────────────────────
  add('commission', 'Commission de plateforme', [
    p(`Les Parties conviennent d'une commission de ${String(t.commissionPercent).replace('.', ',')} % calculée sur les opérations désignées d'un commun accord, versée au Prestataire au moyen des virements de commission prévus par la Plateforme. Le détail des opérations concernées, leur assiette et leur périodicité sont précisés, le cas échéant, dans les Conditions Particulières.`),
    p('Cette commission rémunère les services de mise en relation et de traitement fournis au travers de la Plateforme ; elle s\'ajoute au prix indiqué à l\'article {{art:price}} et est exigible dans les mêmes conditions de paiement. Le Prestataire communique au Client, sur demande, le détail du calcul.'),
  ], t.commissionPercent !== null);

  // ── 9 ── Support et niveaux de service ──────────────────────────────────────
  add('support', 'Support, maintenance et niveaux de service', [
    p('Le Prestataire assure la maintenance corrective de l\'Instance (correction des anomalies reproductibles) et fournit un support aux Administrateurs du Client par voie électronique, aux jours et heures ouvrés du Prestataire.'),
    kv([
      ['Prise en compte des demandes', 'sous deux (2) jours ouvrés suivant la réception, par e-mail, de la demande complète.'],
      ['Anomalie bloquante', 'indisponibilité totale de l\'Instance ou d\'une fonction essentielle : traitement prioritaire, en continu pendant les heures ouvrées, jusqu\'au rétablissement.'],
      ['Disponibilité cible', '99 % par mois civil, hors maintenances planifiées annoncées, force majeure et indisponibilités imputables au Client, à ses terminaux ou à ses opérateurs de télécommunications.'],
      ['Maintenance planifiée', 'annoncée en principe au moins 48 heures à l\'avance et, autant que possible, en dehors des heures d\'usage principal.'],
    ]),
    p('Le Prestataire est tenu d\'une obligation de moyens. Les objectifs ci-dessus ne constituent pas des garanties, sauf stipulation expresse contraire dans les Conditions Particulières. Les demandes de formation, d\'assistance à la saisie ou à la reprise de données, de paramétrage avancé ou de développement spécifique sont hors forfait et font l\'objet d\'un devis préalable.'),
  ]);

  // ── 10 ── Hébergement et sécurité ───────────────────────────────────────────
  add('security', 'Hébergement, sécurité et sauvegardes', [
    p('Le Prestataire met en œuvre des mesures techniques et organisationnelles raisonnables et conformes aux usages de la profession pour protéger la Plateforme et les Données du Client contre la perte, l\'altération, l\'accès ou la divulgation non autorisés, notamment :'),
    li(
      'chiffrement des échanges (HTTPS/TLS) et stockage sécurisé des mots de passe (hachage non réversible) ;',
      'contrôle d\'accès par rôles et cloisonnement des données entre associations clientes ;',
      'journalisation des actions sensibles (journal d\'audit) ;',
      'sauvegardes régulières de la base de données et procédures de restauration ;',
      'limitation du nombre de tentatives de connexion et mécanismes de réinitialisation sécurisée des mots de passe ;',
      'recours à des hébergeurs et prestataires d\'infrastructure réputés (liste en Annexe 3).',
    ),
    p('Le Prestataire informe le Client, dans les meilleurs délais, de tout incident de sécurité affectant significativement les Données du Client (article {{art:data}}). Le Client reste responsable de la sécurité de ses propres terminaux, réseaux et Identifiants.'),
  ]);

  // ── 11 ── Obligations du Prestataire ────────────────────────────────────────
  add('provider_obligations', 'Obligations du Prestataire', [
    p('Le Prestataire s\'engage à :'),
    li(
      'déployer l\'Instance et fournir les Services avec le soin et la diligence que l\'on peut attendre d\'un professionnel de l\'édition et de l\'hébergement de logiciels ;',
      'informer le Client de toute évolution majeure susceptible d\'affecter l\'usage de l\'Instance ;',
      'respecter la confidentialité des Données du Client et ne les utiliser que pour exécuter le Contrat ;',
      'désigner un interlocuteur pour les demandes de support et de suivi du Contrat ;',
      'ne pas modifier, supprimer ni consulter les Données du Client, sauf nécessité de maintenance, de sécurité, d\'obligation légale ou demande écrite du Client.',
    ),
  ]);

  // ── 12 ── Obligations du Client ─────────────────────────────────────────────
  add('client_obligations', 'Obligations du Client', [
    p('Le Client s\'engage à :'),
    li(
      'régler le prix aux échéances convenues ;',
      'utiliser l\'Instance conformément au Contrat, à la loi applicable, aux statuts de l\'association et à la finalité de la Plateforme ;',
      'conserver confidentiels les Identifiants et veiller à ce que l\'Administrateur Principal et les autres administrateurs ne les communiquent à personne ; toute action réalisée avec des Identifiants valides est réputée accomplie par leur titulaire ;',
      'notifier sans délai au Prestataire toute perte, vol ou suspicion de compromission d\'Identifiants, ainsi que tout changement de représentant légal ou d\'Administrateur Principal ;',
      'désigner des administrateurs compétents, les former et les superviser, et définir les droits attribués à chaque Utilisateur ;',
      'garantir l\'exactitude et la licéité des Données du Client et disposer de toutes les autorisations nécessaires pour les saisir (notamment le consentement ou une autre base légale pour les données de ses membres) ;',
      'informer ses membres du traitement de leurs données personnelles (politique de confidentialité) et répondre à leurs demandes d\'exercice de droits, avec l\'assistance du Prestataire ;',
      'ne pas porter atteinte à la sécurité, à l\'intégrité ou à la disponibilité de la Plateforme (tests d\'intrusion non autorisés, surcharge, contournement des limitations, extraction massive, introduction de code malveillant) ;',
      'ne pas copier, décompiler, désassembler, traduire, adapter la Plateforme ni en faire l\'ingénierie inverse, sauf dans les limites impératives de la loi ;',
      'ne pas revendre, louer, sous-licencier ni mettre l\'Instance à la disposition de tiers autres que les membres et organes de l\'association.',
    ),
  ]);

  // ── 13 ── Conformité financière ─────────────────────────────────────────────
  add('compliance', 'Conformité, lutte contre la fraude et le blanchiment', [
    p('Le Client est seul responsable de la licéité de l\'origine et de l\'usage des fonds qu\'il collecte, enregistre ou gère au travers de l\'Instance (cotisations, dons, contributions, dépenses, transferts). Il s\'interdit d\'utiliser la Plateforme à des fins illicites, notamment de fraude, de blanchiment de capitaux, de financement du terrorisme, de corruption ou de contournement de sanctions internationales.'),
    p('La Plateforme est un outil de gestion et de suivi : le Prestataire n\'est ni un établissement de crédit, ni un établissement de paiement ou de monnaie électronique, ni un dépositaire des fonds du Client ou de ses membres, et ne garantit ni le recouvrement des cotisations ni l\'exécution des paiements opérés par des tiers (banques, opérateurs de paiement mobile, etc.). Le Prestataire peut suspendre ou limiter une fonction en cas de suspicion sérieuse d\'usage frauduleux ou illicite, ou sur injonction d\'une autorité compétente.'),
  ]);

  // ── 14 ── Données personnelles ──────────────────────────────────────────────
  add('data', 'Données du Client et protection des données personnelles', [
    p('Les Données du Client demeurent la propriété du Client. Le Prestataire n\'acquiert sur elles aucun droit, hors le droit de les héberger et de les traiter pour exécuter le Contrat.'),
    p('Pour les données personnelles des membres et Utilisateurs du Client, le Client agit en qualité de responsable de traitement et le Prestataire en qualité de sous-traitant, au sens du règlement (UE) 2016/679 (« RGPD ») et de toute législation nationale équivalente applicable, notamment, selon le lieu de résidence des personnes concernées, la loi guinéenne n° L/2016/037/AN de juillet 2016 relative à la cybersécurité et à la protection des données à caractère personnel. Les engagements prévus à l\'article 28 du RGPD sont décrits ci-dessous et détaillés à l\'Annexe 3.'),
    p('Le Prestataire s\'engage à :'),
    li(
      'traiter les données personnelles uniquement sur instruction documentée du Client — le Contrat et l\'usage normal des fonctionnalités de l\'Instance constituant de telles instructions — et pour les seules finalités de l\'Annexe 3 ;',
      'garantir la confidentialité des données par les personnes autorisées à les traiter, soumises à une obligation de confidentialité ;',
      'mettre en œuvre les mesures de sécurité décrites à l\'article {{art:security}} ;',
      'ne recourir à un sous-traitant ultérieur qu\'avec l\'autorisation générale du Client, en l\'informant de tout ajout ou remplacement (avec un préavis d\'au moins trente (30) jours pour lui permettre de s\'y opposer pour un motif raisonnable) et en imposant à ce sous-traitant des obligations équivalentes ;',
      'assister le Client, par des mesures appropriées, pour répondre aux demandes d\'exercice des droits des personnes (accès, rectification, effacement, limitation, portabilité, opposition) et pour ses obligations de sécurité, d\'analyse d\'impact et de consultation préalable ;',
      'notifier au Client toute violation de données personnelles dans les meilleurs délais, et en principe sous quarante-huit (48) heures après en avoir pris connaissance, avec les informations dont il dispose pour permettre au Client d\'accomplir ses propres obligations de notification ;',
      'ne transférer de données personnelles hors de l\'espace de protection concerné qu\'avec des garanties appropriées lorsque la loi les exige, le Client reconnaissant que l\'usage de la Plateforme par des membres situés dans différents pays implique des accès depuis ces pays ;',
      'à la fin du Contrat, restituer puis supprimer les données personnelles dans les conditions de l\'article {{art:reversibility}}, sous réserve des obligations légales de conservation ;',
      'mettre à la disposition du Client les informations nécessaires pour démontrer le respect de ces obligations et permettre des audits raisonnables (au plus une fois par an, avec un préavis de trente (30) jours, aux frais du Client, dans le respect de la confidentialité et de la sécurité des autres clients).',
    ),
    p('Chaque Partie traite en qualité de responsable de traitement distinct les données de contact et d\'identification de l\'autre Partie nécessaires à la gestion du Contrat (facturation, support, relation contractuelle, preuve de la signature).'),
  ]);

  // ── 15 ── Propriété intellectuelle ──────────────────────────────────────────
  add('ip', 'Propriété intellectuelle', [
    p('La Plateforme, son code source et objet, ses bases de données, son architecture, ses interfaces, sa documentation, ses marques, logos, noms de domaine et tous éléments associés sont et demeurent la propriété exclusive du Prestataire ou de ses concédants. Le Contrat ne confère au Client aucun droit autre que le droit d\'usage limité défini à l\'article {{art:regime}}.'),
    p('Le Client conserve la propriété de ses marques, logos, dénominations et contenus. Il concède au Prestataire une licence non exclusive, mondiale et limitée à la durée du Contrat pour les reproduire et les afficher dans l\'Instance et dans les communications nécessaires à l\'exécution des Services. Le Client garantit détenir les droits nécessaires sur ces éléments.'),
    p('Les suggestions et retours du Client sur la Plateforme peuvent être librement exploités par le Prestataire, sans contrepartie, sans que cela confère au Client un droit sur la Plateforme. Sauf opposition écrite du Client, le Prestataire peut citer sa dénomination à titre de référence commerciale.'),
  ]);

  // ── 16 ── Confidentialité ───────────────────────────────────────────────────
  add('confidentiality', 'Confidentialité', [
    p('Chaque Partie s\'engage à garder confidentielles les informations non publiques de l\'autre Partie dont elle a connaissance à l\'occasion du Contrat (informations techniques, financières, commerciales, Données du Client, conditions tarifaires) et à ne les utiliser que pour son exécution. Cette obligation ne s\'applique pas aux informations tombées dans le domaine public sans faute de la Partie qui les reçoit, déjà connues d\'elle, reçues légitimement d\'un tiers ou dont la divulgation est exigée par la loi ou une autorité (dans la mesure requise et, si possible, après information de l\'autre Partie).'),
    p('Chaque Partie en limite l\'accès à ceux de ses collaborateurs et conseils qui ont besoin d\'en connaître et qui sont tenus d\'une obligation équivalente. Cette obligation s\'applique pendant la durée du Contrat et pendant cinq (5) ans après son terme (sans limitation de durée pour les données personnelles et les secrets d\'affaires).'),
  ]);

  // ── 17 ── Responsabilité ────────────────────────────────────────────────────
  add('liability', 'Garanties et responsabilité', [
    p('Le Prestataire garantit la conformité substantielle de l\'Instance aux fonctionnalités décrites à l\'Annexe 2. La Plateforme étant un logiciel complexe en évolution continue, il ne garantit pas son fonctionnement ininterrompu ou exempt d\'erreur, ni son adéquation à des besoins particuliers non décrits au Contrat.'),
    p('Le Prestataire n\'est pas responsable : des décisions prises par le Client sur la base des informations de la Plateforme ; de l\'exactitude, de la licéité ou de la sauvegarde indépendante des Données du Client saisies par ses Utilisateurs ; des conséquences d\'un usage non conforme, d\'une perte ou d\'un partage d\'Identifiants ; des défaillances des réseaux, opérateurs de télécommunications ou de paiement et services tiers indépendants de sa volonté. Le Prestataire ne fournit aucun conseil juridique, comptable ou fiscal.'),
    p(`Sauf faute lourde, dol, dommage corporel ou autre cas où la loi interdit toute limitation, la responsabilité totale du Prestataire au titre du Contrat, tous préjudices confondus, est limitée à ${isPurchase ? `un montant égal au prix d'achat effectivement payé par le Client` : `un montant égal aux sommes effectivement payées par le Client au titre des douze (12) mois précédant le fait générateur`}. Le Prestataire ne répond pas des dommages indirects ou immatériels (perte d'exploitation, de clientèle, de dons, d'image, de chance, de données non sauvegardées par le Client), même s'il a été informé de leur possibilité.`),
    p('Toute action en responsabilité doit être engagée dans un délai d\'un (1) an à compter de la connaissance du fait générateur, dans la mesure permise par la loi applicable.'),
  ]);

  // ── 18 ── Force majeure ─────────────────────────────────────────────────────
  add('force_majeure', 'Force majeure', [
    p('Aucune Partie n\'est responsable d\'un manquement à ses obligations (hors obligations de paiement des sommes dues) causé par un événement de force majeure au sens de la loi applicable, tel que catastrophe naturelle, guerre, troubles civils, grève générale, acte de l\'autorité publique, coupure prolongée d\'électricité ou de réseaux de télécommunications, défaillance d\'un fournisseur d\'infrastructure essentiel ou cyberattaque d\'ampleur malgré des mesures de sécurité conformes aux usages. La Partie affectée en informe l\'autre sans délai. Si l\'empêchement dure plus de soixante (60) jours, l\'une ou l\'autre Partie peut résilier le Contrat par notification écrite, sans indemnité.'),
  ]);

  // ── 19 ── Suspension ────────────────────────────────────────────────────────
  add('suspension', 'Suspension', [
    p('Le Prestataire peut suspendre tout ou partie de l\'accès à l\'Instance : (i) en cas de non-paiement d\'une somme exigible quinze (15) jours après un rappel écrit resté sans effet ; (ii) en l\'absence de signature du Contrat dans le délai de l\'article {{art:deployment}} ; (iii) en cas de manquement grave du Client menaçant la sécurité ou l\'intégrité de la Plateforme ou des autres clients ; (iv) sur injonction d\'une autorité compétente ; (v) en cas de suspicion sérieuse d\'usage frauduleux (article {{art:compliance}}).'),
    p('Sauf urgence ou injonction, le Prestataire en informe préalablement le Client. L\'accès est rétabli dès la cessation de la cause de la suspension. La suspension n\'interrompt pas l\'exigibilité des sommes dues et n\'ouvre droit à aucune indemnité. Les Données du Client sont conservées pendant la suspension.'),
  ]);

  // ── 20 ── Résiliation ───────────────────────────────────────────────────────
  add('termination', 'Résiliation', [
    p('Chaque Partie peut résilier le Contrat de plein droit, par lettre recommandée ou notification électronique avec accusé de réception, en cas de manquement grave de l\'autre Partie à ses obligations essentielles, non réparé dans un délai de trente (30) jours à compter d\'une mise en demeure restée sans effet, sans préjudice de tous dommages et intérêts. Le Prestataire peut en outre résilier le Contrat sans délai en cas de manquement du Client aux articles {{art:ip}} ou {{art:compliance}}, ou de dissolution, liquidation ou cessation d\'activité du Client.'),
    isPurchase
      ? p('Le prix d\'achat étant dû à raison d\'une licence perpétuelle, le Client ne peut résilier le Contrat pour convenance et obtenir le remboursement de tout ou partie du prix. Il peut cesser d\'utiliser l\'Instance à tout moment et résilier la maintenance payante dans les conditions de l\'article {{art:regime}}.')
      : p(`Le Client ne peut résilier le Contrat pour convenance avant le terme de la durée en cours : les loyers restant dus jusqu'au terme de cette durée demeurent exigibles. À défaut de renouvellement tacite, ou en cas de dénonciation dans le préavis de ${t.noticeDays} jour(s), le Contrat prend fin à l'échéance.`),
    p('La résiliation met fin au droit d\'accès et d\'utilisation de l\'Instance ; elle n\'affecte pas les sommes dues à la date de résiliation, ni les stipulations destinées à survivre (notamment les articles {{art:ip}}, {{art:confidentiality}}, {{art:liability}}, {{art:reversibility}} et {{art:law}}). ' + (isPurchase
      ? 'Si la résiliation est prononcée aux torts du Prestataire pendant la Période de Support Incluse, le Client est remboursé d\'une quote-part du prix proportionnelle à la durée de support restant à courir.'
      : 'Si la résiliation est prononcée aux torts du Prestataire, le Client est remboursé, au prorata de la période non couverte, des loyers déjà payés d\'avance.')),
  ]);

  // ── 21 ── Réversibilité ─────────────────────────────────────────────────────
  add('reversibility', 'Réversibilité et restitution des données', [
    p('Pendant toute la durée du Contrat, les administrateurs du Client peuvent exporter les Données du Client au moyen des fonctions d\'export de l\'Instance. Pendant les trente (30) jours suivant la fin du Contrat, le Client peut demander au Prestataire de lui remettre une copie complète et exploitable de ses Données dans un format structuré et couramment utilisé (CSV ou équivalent) ; le Prestataire assiste le Client à cette fin, aux conditions tarifaires en vigueur si l\'assistance dépasse un effort raisonnable.'),
    p('À l\'issue de ce délai, et sauf obligation légale de conservation, le Prestataire supprime ou anonymise les Données du Client dans un délai de quatre-vingt-dix (90) jours, les copies de sauvegarde étant purgées selon leur cycle normal de rotation. Le Prestataire atteste de la suppression sur demande écrite. Le paiement de toute somme exigible est une condition de la restitution des Données en cas de résiliation pour non-paiement.'),
  ]);

  // ── 22 ── Sous-traitance / cession ──────────────────────────────────────────
  add('assignment', 'Sous-traitance, cession et changement de contrôle', [
    p('Le Prestataire peut faire appel à des sous-traitants pour l\'exécution du Contrat, en restant responsable de leurs prestations dans les conditions de l\'article {{art:liability}}. Le Client ne peut céder ni transférer le Contrat, en tout ou partie, sans l\'accord écrit préalable du Prestataire. Le Prestataire peut céder le Contrat à une entité de son groupe ou à l\'acquéreur de son activité, en en informant le Client, sans que cela réduise les droits du Client.'),
  ]);

  // ── 23 ── Notifications ─────────────────────────────────────────────────────
  add('notices', 'Communications et notifications', [
    p(`Les notifications prévues au Contrat sont valablement effectuées par écrit : pour le Client, à l'adresse électronique de l'Administrateur Principal (${client.email ?? 'indiquée à l\'Annexe 1'}) ; pour le Prestataire, à ${provider.email ?? 'l\'adresse de contact communiquée par le Prestataire'}. Chaque Partie informe l'autre sans délai de tout changement de ses coordonnées. Les messages électroniques sont réputés reçus le jour ouvré suivant leur envoi, sauf preuve d'un défaut de remise.`),
  ]);

  // ── 24 ── Preuve et signature électronique ──────────────────────────────────
  add('evidence', 'Signature électronique et convention de preuve', [
    p('Le Contrat est conclu sous forme électronique. Le Client le signe en ligne : après avoir lu le Contrat, il demande l\'envoi d\'un code de validation à quatre (4) chiffres à l\'adresse électronique de l\'Administrateur Principal, puis saisit ce code, indique ses nom et prénom et coche expressément la case d\'acceptation. La saisie correcte du code, avant son expiration et dans la limite du nombre de tentatives autorisées, vaut signature électronique du Contrat par le Client. Le Prestataire manifeste son consentement par l\'émission du Contrat depuis sa console d\'administration, par un représentant habilité.'),
    p('Les Parties reconnaissent que ce procédé permet d\'identifier le signataire (maîtrise de l\'adresse électronique de l\'Administrateur Principal et du lien personnel d\'accès au Contrat), manifeste son consentement et garantit le lien entre la signature et l\'acte, par l\'empreinte numérique (SHA-256) du texte intégral du Contrat figée au jour de l\'émission. Conformément aux articles 1366 et 1367 du Code civil et au règlement (UE) n° 910/2014 (eIDAS) — dans la mesure où ils sont applicables — cette signature électronique est une signature électronique simple ; les Parties conviennent, au titre de l\'article 1356 du Code civil, de lui reconnaître la même valeur probante qu\'une signature manuscrite et de ne pas contester la recevabilité du Contrat en raison de sa forme électronique.'),
    p('Constituent le dossier de preuve : le texte figé du Contrat et son empreinte numérique ; la date et l\'heure (UTC) de la signature ; le nom saisi par le signataire ; l\'adresse IP et l\'identifiant du navigateur à la signature ; l\'empreinte de la signature ; les journaux d\'envoi des messages. Ces éléments, conservés par le Prestataire dans des conditions de nature à en garantir l\'intégrité, sont opposables aux Parties, sauf preuve contraire. Un certificat de signature, joint au Contrat signé, est transmis par e-mail au Client et au Prestataire.'),
    p('Le Signataire déclare être habilité à engager le Client, être le représentant légal de l\'association ou disposer d\'un pouvoir régulier à cet effet, et garantit l\'exactitude des informations d\'identité et de coordonnées communiquées. À défaut, il pourra être personnellement tenu des conséquences d\'un défaut de pouvoir.'),
  ]);

  // ── 25 ── Dispositions générales ────────────────────────────────────────────
  add('general', 'Dispositions générales', [
    li(
      'Intégralité : le Contrat exprime l\'intégralité de l\'accord des Parties sur son objet.',
      'Modification : toute modification du Contrat fait l\'objet d\'un avenant écrit signé des Parties, y compris sous forme électronique. Le Prestataire peut toutefois mettre à jour ses services, sans effet sur les conditions financières, dès lors que la modification n\'est pas défavorable au Client.',
      'Divisibilité : si une stipulation est nulle ou inapplicable, les autres demeurent en vigueur et les Parties négocient de bonne foi une stipulation de remplacement d\'effet économique équivalent.',
      'Non-renonciation : le fait pour une Partie de ne pas se prévaloir d\'un manquement ne vaut pas renonciation à s\'en prévaloir ultérieurement.',
      'Indépendance : les Parties sont des cocontractants indépendants ; le Contrat ne crée entre elles ni mandat, ni société, ni lien de subordination.',
      'Langue : le Contrat est rédigé en langue française, qui fait seule foi ; toute traduction est fournie à titre informatif.',
      'Titres : les titres des articles n\'ont qu\'une valeur de repère et n\'affectent pas leur interprétation.',
      'Exemplaire : le Contrat signé est conservé par le Prestataire sous forme électronique ; une copie en est adressée au Client.',
    ),
  ]);

  // ── 26 ── Droit applicable ──────────────────────────────────────────────────
  add('law', 'Règlement amiable, droit applicable et juridiction', [
    p('Les Parties s\'efforcent de résoudre à l\'amiable tout différend relatif à la formation, à l\'interprétation ou à l\'exécution du Contrat : la Partie qui l\'invoque le notifie par écrit à l\'autre, et les Parties se rencontrent (en personne ou à distance) dans un délai de quinze (15) jours pour rechercher une solution. À défaut d\'accord sous trente (30) jours à compter de la notification, chaque Partie peut saisir la juridiction compétente.'),
    p(`Le Contrat est régi par ${args.governingLaw}. ${args.jurisdiction}`),
  ]);

  // ── Numérotation + résolution des renvois ───────────────────────────────────
  const articles: ContractArticle[] = A.map((a, i) => ({ key: a.key, number: i + 1, title: a.title, blocks: a.blocks }));
  const numberOf = new Map(articles.map((a) => [a.key, a.number]));

  // ── Annexes ─────────────────────────────────────────────────────────────────
  const annexes: ContractAnnex[] = [];
  const endFr = !isPurchase && t.durationMonths
    ? formatDateFr(addMonthsUtc(start, t.durationMonths))
    : null;

  annexes.push({
    key: 'particular', number: 1, title: 'Conditions Particulières',
    blocks: [
      kv([
        ['Référence du Contrat', args.reference],
        ['Nature du contrat', isPurchase ? 'ACHAT — licence d\'utilisation perpétuelle de l\'Instance' : 'LOCATION — droit d\'accès et d\'usage de l\'Instance'],
        ['Client', `${clientName}${client.legalForm ? ` (${client.legalForm})` : ''}`],
        ['Représentant / Signataire', `${client.representativeName ?? '—'}${client.representativeTitle ? `, ${client.representativeTitle}` : ''}`],
        ['E-mail de l\'Administrateur Principal', client.email ?? '—'],
        ['Date de Début', startFr],
        ...(isPurchase
          ? ([
            ['Prix d\'achat', `${price} (${priceWords}) — ${taxShort}`],
            ...(t.depositAmount ? [['Acompte à la signature', formatMoney(t.depositAmount, cur)] as [string, string]] : []),
            ['Support et maintenance inclus', `${t.supportMonths} mois`],
            ...(t.maintenanceAmount ? [['Redevance annuelle de maintenance ensuite', formatMoney(t.maintenanceAmount, cur)] as [string, string]] : []),
          ] as Array<[string, string]>)
          : ([
            [periodic ? `Loyer par période ${BILLING_LABEL[t.billingPeriod]}` : 'Loyer (paiement unique)', `${price} (${priceWords}) — ${taxShort}`],
            ['Durée initiale', `${t.durationMonths} mois${endFr ? ` (jusqu'au ${endFr})` : ''}`],
            ['Reconduction', t.autoRenew ? `Tacite, par périodes de ${t.durationMonths} mois` : 'Aucune reconduction tacite'],
            ['Préavis de dénonciation', `${t.noticeDays} jour(s)`],
            ...(t.depositAmount ? [['Dépôt de garantie', formatMoney(t.depositAmount, cur)] as [string, string]] : []),
          ] as Array<[string, string]>)),
        ['Total prévisionnel (hors commission)', formatMoney(schedule.total, cur)],
        ['Délai de paiement', `${t.paymentTermDays} jour(s)`],
        ['Moyen de paiement', t.paymentMethod],
        ['Pénalités de retard', `${String(t.latePenaltyPercent).replace('.', ',')} % par an`],
        ...(t.commissionPercent !== null ? [['Commission de plateforme', `${String(t.commissionPercent).replace('.', ',')} %`] as [string, string]] : []),
        ['Délai de signature', `${t.signatureDeadlineDays} jour(s)`],
      ]),
      ...(t.specialConditions
        ? [p('Clauses particulières convenues entre les Parties :'), p(t.specialConditions)]
        : [p('Aucune clause particulière n\'est stipulée.')]),
    ],
  });

  annexes.push({
    key: 'services', number: 2, title: 'Description des Services et niveaux de service',
    blocks: [
      p('1. Périmètre. L\'Instance couvre les fonctionnalités listées à l\'article ' + `${numberOf.get('services')}` + ' ; les modules effectivement activables peuvent varier selon la version de la Plateforme.'),
      p('2. Capacité. Sauf Conditions Particulières contraires, le nombre de membres, d\'antennes et d\'administrateurs n\'est pas plafonné par le Contrat ; le Prestataire peut toutefois appliquer des limites techniques raisonnables pour protéger la Plateforme (taille des fichiers, fréquence des envois en masse, quotas d\'API).'),
      p('3. Communications. Les e-mails, SMS et notifications push dépendent de services d\'opérateurs tiers ; leur délivrabilité n\'est pas garantie et certains envois (notamment SMS) peuvent être soumis à des frais ou quotas fixés par ces opérateurs.'),
      p('4. Niveaux de service. Ceux de l\'article ' + `${numberOf.get('support')}` + '. Le Client peut signaler une anomalie à l\'adresse de support communiquée par le Prestataire en précisant : l\'Instance concernée, la description, la date et l\'heure, des captures d\'écran et les étapes pour reproduire l\'anomalie.'),
      p('5. Exclusions. Sont exclus des Services sauf devis : la reprise de données historiques, la formation, la rédaction des statuts ou règlements, les développements spécifiques et les interventions sur les équipements du Client.'),
    ],
  });

  annexes.push({
    key: 'dpa', number: 3, title: 'Traitement de données personnelles (article 28 du RGPD)',
    blocks: [
      kv([
        ['Responsable de traitement', `Le Client (${clientName})`],
        ['Sous-traitant', `Le Prestataire (${providerName})`],
        ['Objet et nature du traitement', 'Hébergement, stockage, consultation, structuration, transmission (e-mails, SMS, notifications) et sauvegarde des données de gestion de l\'association saisies dans l\'Instance.'],
        ['Finalités', 'Gestion des adhésions et des cartes de membre, des cotisations et contributions, de la comptabilité de l\'association, des événements et convocations, de la communication avec les membres, des élections et des documents.'],
        ['Catégories de personnes concernées', 'Membres, anciens membres, administrateurs et dirigeants, bénévoles, donateurs et contacts de l\'association.'],
        ['Catégories de données', 'Identité (nom, prénom, photo, date et lieu de naissance, le cas échéant), coordonnées (e-mail, téléphone, adresse), données d\'adhésion (antenne, statut, numéro de carte), données financières de gestion (cotisations, paiements, dépenses — à l\'exclusion de numéros de cartes bancaires), données de connexion (journaux, adresse IP), préférences (langue, notifications).'],
        ['Données sensibles', 'Non requises par la Plateforme. Le Client s\'interdit d\'y saisir des données sensibles (origines, opinions, santé, etc.) sauf nécessité et base légale propres, sous sa seule responsabilité.'],
        ['Durée du traitement', 'Durée du Contrat, puis restitution et suppression selon l\'article ' + `${numberOf.get('reversibility')}` + '.'],
        ['Sous-traitants ultérieurs autorisés', 'Hébergement de l\'application et des bases de données ; hébergement et distribution du site web ; service d\'envoi d\'e-mails transactionnels (SMTP) ; service de notifications push ; fournisseur de noms de domaine et de certificats. La liste à jour est communiquée au Client sur simple demande.'],
        ['Localisation', 'Selon les hébergeurs retenus par le Prestataire ; des garanties appropriées sont mises en place lorsque la loi les exige.'],
        ['Contact protection des données', provider.email ?? 'communiqué par le Prestataire'],
      ]),
    ],
  });

  annexes.push({
    key: 'schedule', number: 4, title: 'Échéancier de paiement prévisionnel',
    blocks: [
      { kind: 'table', head: ['Échéance', 'Date / condition', 'Montant'], rows: schedule.rows.map((r) => [r.label, r.due, r.amount]) },
      p(`Total prévisionnel : ${formatMoney(schedule.total, cur)} (${amountToFrenchWords(schedule.total, cur)}), ${taxShort}.${t.commissionPercent !== null ? ' La commission de plateforme n\'est pas incluse dans ce total.' : ''}${!isPurchase && t.autoRenew ? ' En cas de reconduction tacite, de nouvelles échéances de même nature sont facturées pour chaque période reconduite.' : ''}${isPurchase && t.maintenanceAmount ? ` La redevance annuelle de maintenance (${formatMoney(t.maintenanceAmount, cur)}) est facturée après la Période de Support Incluse.` : ''}`),
    ],
  });

  // ── Résolution des {{art:key}} ──────────────────────────────────────────────
  const resolve = (text: string): string =>
    typo(text.replace(/\{\{art:([a-z_]+)\}\}/g, (_m, key: string) => {
      const n = numberOf.get(key);
      return n ? `${n}` : '—';
    }));
  const mapBlock = (b: ContractBlock): ContractBlock => {
    switch (b.kind) {
      case 'p': return { kind: 'p', text: resolve(b.text) };
      case 'li': return { kind: 'li', items: b.items.map(resolve) };
      case 'kv': return { kind: 'kv', rows: b.rows.map(([k, v]) => [resolve(k), resolve(v)] as [string, string]) };
      case 'table': return { kind: 'table', head: b.head.map(resolve), rows: b.rows.map((r) => r.map(resolve)) };
    }
  };
  // Les renvois sont écrits « l'article {{art:x}} » : « l'article 7 ». On garde ce format.

  const preamble = [
    `Le Prestataire édite, héberge et exploite la plateforme logicielle de gestion associative ${platformName} (« Grand Chef »), qui permet à des associations et organisations communautaires de gérer leurs membres, leurs antennes, leurs cotisations, leurs événements, leur comptabilité et leur communication dans un espace dédié.`,
    `Le Client, ${clientName}${client.legalForm ? `, ${client.legalForm}` : ''}, souhaite ${isPurchase ? 'acquérir une licence d\'utilisation perpétuelle' : 'louer un droit d\'accès et d\'utilisation'} de cette plateforme pour gérer ses activités. Le Prestataire a déployé à cette fin une Instance dédiée.`,
    'Les Parties se sont rapprochées et ont convenu ce qui suit. Le Client reconnaît avoir pu lire le Contrat en entier avant de le signer et avoir reçu du Prestataire les informations nécessaires pour s\'engager en connaissance de cause.',
  ];

  return {
    reference: args.reference,
    title: `CONTRAT D'${isPurchase ? 'ACHAT (LICENCE PERPÉTUELLE)' : 'ABONNEMENT — LOCATION'} DE PLATEFORME ET DE SERVICES`.replace(/'/g, '’'),
    subtitle: `${platformName} — Instance « ${clientName} » — ${typeWord}`.replace(/'/g, '’'),
    templateVersion: CONTRACT_TEMPLATE_VERSION,
    issuedAt: args.issuedAt.toISOString(),
    provider,
    client,
    preamble: preamble.map(typo),
    articles: articles.map((a) => ({ ...a, title: typo(a.title), blocks: a.blocks.map(mapBlock) })),
    annexes: annexes.map((a) => ({ ...a, title: typo(a.title), blocks: a.blocks.map(mapBlock) })),
    signatureNotice: typo(`Fait en un exemplaire électronique. Le Client déclare avoir lu et accepté sans réserve le Contrat et ses ${annexes.length} annexes, et signe électroniquement par saisie du code de validation reçu à l'adresse ${client.email ?? 'de l\'Administrateur Principal'}.`),
  };
}

/** Texte intégral brut et déterministe du contrat — c'est sur lui que porte l'empreinte SHA-256. */
export function contractToPlainText(doc: ContractDocument): string {
  const out: string[] = [];
  const party = (label: string, x: ContractParty) => {
    const lines = [
      `${label} : ${x.name}${x.legalForm ? `, ${x.legalForm}` : ''}`,
      x.registrationNumber ? `  Immatriculation : ${x.registrationNumber}` : '',
      x.address ? `  Adresse : ${x.address}` : '',
      x.representativeName ? `  Représenté par : ${x.representativeName}${x.representativeTitle ? `, ${x.representativeTitle}` : ''}` : '',
      x.email ? `  E-mail : ${x.email}` : '',
      x.phone ? `  Téléphone : ${x.phone}` : '',
    ].filter(Boolean);
    out.push(lines.join('\n'));
  };
  const block = (b: ContractBlock) => {
    if (b.kind === 'p') out.push(b.text);
    else if (b.kind === 'li') out.push(b.items.map((i) => `- ${i}`).join('\n'));
    else if (b.kind === 'kv') out.push(b.rows.map(([k, v]) => `${k} : ${v}`).join('\n'));
    else out.push([b.head.join(' | '), ...b.rows.map((r) => r.join(' | '))].join('\n'));
  };
  out.push(doc.title, doc.subtitle, `Référence : ${doc.reference} — Modèle v${doc.templateVersion}`);
  out.push('ENTRE LES SOUSSIGNÉS');
  party('Le Prestataire', doc.provider);
  party('Le Client', doc.client);
  out.push('PRÉAMBULE', ...doc.preamble);
  for (const a of doc.articles) {
    out.push(`Article ${a.number} — ${a.title}`);
    a.blocks.forEach(block);
  }
  for (const a of doc.annexes) {
    out.push(`Annexe ${a.number} — ${a.title}`);
    a.blocks.forEach(block);
  }
  out.push(doc.signatureNotice);
  return out.join('\n\n');
}
