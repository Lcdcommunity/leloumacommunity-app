// backend/src/modules/contracts/contracts.service.ts
// 🔥 MODIFIÉ (12/2026) : connexion par téléphone : l'e-mail d'un compte est devenu facultatif.
//
// v1.0 — 🆕 NOUVEAU : cœur du contrat Grand Chef ⇄ association.
//   • prepare()/persist()     : valide les conditions, fige le texte intégral + son empreinte SHA-256,
//                               crée le contrat (utilisé par la création d'association, dans la MÊME
//                               transaction que l'association).
//   • sendWelcomeBundle()     : e-mail unique accès + contrat (+ PDF).
//   • Signature publique      : lien personnel (jeton aléatoire 256 bits, seul son hash est stocké) +
//                               code à 4 chiffres par e-mail (HMAC-SHA256, jamais en clair), valable
//                               15 min, 5 essais max, 60 s entre deux envois, 5 envois/heure.
//                               Dossier de preuve : date UTC, nom saisi, IP, navigateur, empreintes.
//   • Console Grand Chef      : liste, renvoi (nouveau lien), annulation, PDF, contrat pour une
//                               association DÉJÀ existante, aperçu avant déploiement.
//
import {
  BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus,
  Injectable, Logger, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import {
  AssociationContract, ContractStatus, CurrencyCode, NotificationType, Prisma, UserRole,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { resolveDefaultCurrencyForCountry } from '../../common/utils/default-currency.util';
import { ContractMailerService, ContractMailSummaryRow } from './contract-mailer.service';
import { renderContractPdf } from './contract-pdf';
import { buildContractDocument, buildPaymentSchedule, contractToPlainText } from './contract-template';
import { BILLING_LABEL, formatDateFr, formatDateTimeFr, formatMoney } from './contract-format.util';
import { cleanText, normalizeTerms } from './contract-terms.util';
import type {
  ContractDocument, ContractParty, ContractTerms, ContractTermsInput, StoredContractTerms,
} from './contract.types';

const CODE_TTL_MS = 15 * 60 * 1000;
const CODE_MAX_ATTEMPTS = 5;
const CODE_COOLDOWN_MS = 60 * 1000;
const CODE_WINDOW_MS = 60 * 60 * 1000;
const CODE_MAX_PER_WINDOW = 5;
const TOKEN_RE = /^[a-f0-9]{64}$/;

export interface PreparedContract {
  reference: string;
  terms: ContractTerms;
  document: ContractDocument;
  documentText: string;
  documentHash: string;
  rawToken: string;
  tokenHash: string;
}

export interface ClientInfo {
  associationName: string;
  associationCode: string;
  registrationNumber?: string | null;
  addressLine1?: string | null;
  postalCode?: string | null;
  city?: string | null;
  country?: string | null;
  representativeFirstName: string;
  representativeLastName: string;
  representativeEmail: string;
  representativePhone?: string | null;
}

@Injectable()
export class ContractsService {
  private readonly logger = new Logger(ContractsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: ContractMailerService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  // ───────────────────────── Paramètres plateforme ─────────────────────────

  private env(name: string): string | undefined {
    const v = this.config.get<string>(name) ?? process.env[name];
    return v && v.trim() ? v.trim() : undefined;
  }

  get brandName(): string {
    return this.env('PLATFORM_BRAND_NAME') ?? 'AssoGlobal';
  }

  /** Identité du Prestataire — configurable par variables d'environnement (aucune valeur inventée). */
  async providerParty(): Promise<ContractParty> {
    const settings = await this.prisma.platformSetting.findUnique({ where: { id: 'singleton' } }).catch(() => null);
    return {
      name: this.env('PLATFORM_LEGAL_NAME') ?? this.brandName,
      legalForm: this.env('PLATFORM_LEGAL_FORM') ?? null,
      registrationNumber: this.env('PLATFORM_REGISTRATION_NUMBER') ?? null,
      address: this.env('PLATFORM_ADDRESS') ?? null,
      country: this.env('PLATFORM_COUNTRY') ?? null,
      representativeName: this.env('PLATFORM_REPRESENTATIVE_NAME') ?? null,
      representativeTitle: this.env('PLATFORM_REPRESENTATIVE_TITLE') ?? null,
      email: this.env('PLATFORM_CONTACT_EMAIL') ?? settings?.contactEmail ?? null,
      phone: this.env('PLATFORM_CONTACT_PHONE') ?? null,
      website: this.env('PLATFORM_WEBSITE') ?? null,
    };
  }

  private platformBaseUrl(): string {
    const raw = this.env('FRONTEND_URL') ?? this.env('APP_URL');
    if (raw) return raw.replace(/\/+$/, '');
    if (process.env.NODE_ENV !== 'production') return 'http://localhost:3000';
    throw new ServiceUnavailableException('Configuration manquante : FRONTEND_URL ou APP_URL.');
  }

  contractUrl(rawToken: string): string {
    return `${this.platformBaseUrl()}/contrat/${rawToken}`;
  }

  private otpSecret(): string {
    const s = this.env('CONTRACT_OTP_SECRET') ?? this.env('JWT_ACCESS_SECRET');
    if (!s) throw new ServiceUnavailableException('Configuration manquante : CONTRACT_OTP_SECRET ou JWT_ACCESS_SECRET.');
    return s;
  }

  // ───────────────────────── Fabrication du contrat ─────────────────────────

  private clientParty(info: ClientInfo, terms: ContractTerms): ContractParty {
    const cityLine = [info.postalCode, info.city].filter(Boolean).join(' ');
    const address = [info.addressLine1, cityLine, info.country].filter((x) => x && String(x).trim()).join(', ');
    return {
      name: info.associationName,
      legalForm: terms.clientLegalForm,
      registrationNumber: info.registrationNumber ?? null,
      address: address || null,
      country: info.country ?? null,
      representativeName: `${info.representativeFirstName} ${info.representativeLastName}`.trim(),
      representativeTitle: terms.clientRepresentativeTitle,
      email: info.representativeEmail,
      phone: info.representativePhone ?? null,
    };
  }

  private reference(code: string, ordinal: number): string {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'ASSO';
    return `CTR-${new Date().getUTCFullYear()}-${clean}-${String(ordinal).padStart(2, '0')}`;
  }

  /** Valide, construit et fige le contrat — AUCUNE écriture en base (peut être appelé avant la transaction). */
  async prepare(info: ClientInfo, termsInput: ContractTermsInput, ordinal = 1, previewOnly = false): Promise<PreparedContract> {
    const fallbackCurrency = resolveDefaultCurrencyForCountry(info.country ?? undefined);
    const terms = normalizeTerms(termsInput, fallbackCurrency);
    const provider = await this.providerParty();
    const reference = previewOnly ? 'APERÇU-NON-CONTRACTUEL' : this.reference(info.associationCode, ordinal);
    const document = buildContractDocument({
      reference,
      issuedAt: new Date(),
      provider,
      client: this.clientParty(info, terms),
      terms,
      platformName: this.brandName,
      governingLaw: this.env('CONTRACT_GOVERNING_LAW') ?? 'le droit français',
      jurisdiction:
        this.env('CONTRACT_JURISDICTION') ??
        'Tout litige qui n\'aurait pu être résolu à l\'amiable relève de la compétence exclusive des tribunaux compétents du ressort du siège du Prestataire, y compris en cas de pluralité de défendeurs, d\'appel en garantie ou de procédure d\'urgence ou conservatoire.',
    });
    const documentText = contractToPlainText(document);
    const rawToken = randomBytes(32).toString('hex');
    return {
      reference,
      terms,
      document,
      documentText,
      documentHash: createHash('sha256').update(documentText, 'utf8').digest('hex'),
      rawToken,
      tokenHash: createHash('sha256').update(rawToken).digest('hex'),
    };
  }

  /** Enregistre le contrat préparé. `db` peut être le client Prisma ou une transaction. */
  async persist(
    db: Prisma.TransactionClient | PrismaService,
    prepared: PreparedContract,
    ctx: { associationId: string; associationName: string; signatoryName: string; signatoryEmail: string; createdByUserId?: string | null },
  ): Promise<AssociationContract> {
    const t = prepared.terms;
    const stored: StoredContractTerms = { input: t, document: prepared.document };
    return db.associationContract.create({
      data: {
        reference: prepared.reference,
        associationId: ctx.associationId,
        associationName: ctx.associationName,
        type: t.type,
        amount: new Prisma.Decimal(t.amount),
        currency: t.currency,
        billingPeriod: t.billingPeriod,
        durationMonths: t.durationMonths,
        startDate: new Date(`${t.startDate}T00:00:00.000Z`),
        autoRenew: t.autoRenew,
        noticeDays: t.noticeDays,
        terms: stored as unknown as Prisma.InputJsonValue,
        documentText: prepared.documentText,
        documentHash: prepared.documentHash,
        signatoryName: ctx.signatoryName,
        signatoryEmail: ctx.signatoryEmail.toLowerCase(),
        accessTokenHash: prepared.tokenHash,
        createdByUserId: ctx.createdByUserId ?? null,
      },
    });
  }

  // ───────────────────────── Résumés / PDF ─────────────────────────

  summaryRows(terms: ContractTerms): ContractMailSummaryRow[] {
    const cur = terms.currency;
    const start = formatDateFr(new Date(`${terms.startDate}T00:00:00.000Z`));
    const sched = buildPaymentSchedule(terms);
    if (terms.type === 'PURCHASE') {
      return [
        { label: 'Type de contrat', value: 'Achat (licence perpétuelle)' },
        { label: 'Prix d\'achat', value: formatMoney(terms.amount, cur) },
        ...(terms.depositAmount ? [{ label: 'Acompte à la signature', value: formatMoney(terms.depositAmount, cur) }] : []),
        { label: 'Support inclus', value: `${terms.supportMonths} mois` },
        { label: 'Date de début', value: start },
      ];
    }
    return [
      { label: 'Type de contrat', value: 'Location' },
      {
        label: terms.billingPeriod === 'ONE_TIME' ? 'Loyer (paiement unique)' : `Loyer (${BILLING_LABEL[terms.billingPeriod]})`,
        value: formatMoney(terms.amount, cur),
      },
      { label: 'Durée', value: `${terms.durationMonths} mois${terms.autoRenew ? ' (reconduction tacite)' : ''}` },
      { label: 'Total sur la durée', value: formatMoney(sched.total, cur) },
      ...(terms.depositAmount ? [{ label: 'Dépôt de garantie', value: formatMoney(terms.depositAmount, cur) }] : []),
      { label: 'Date de début', value: start },
    ];
  }

  private stored(c: AssociationContract): StoredContractTerms {
    return c.terms as unknown as StoredContractTerms;
  }

  async renderPdf(c: AssociationContract): Promise<Buffer> {
    const s = this.stored(c);
    return renderContractPdf(s.document, {
      status: c.status,
      documentHash: c.documentHash,
      signature:
        c.status === 'SIGNED' && c.signedAt && c.signedName && c.signatureHash
          ? {
              signedAt: c.signedAt, signedName: c.signedName, signatoryEmail: c.signatoryEmail,
              ip: c.signedIp, userAgent: c.signedUserAgent, signatureHash: c.signatureHash,
            }
          : null,
    });
  }

  private firstName(c: AssociationContract): string {
    return c.signatoryName.split(' ')[0] || c.signatoryName;
  }

  // ───────────────────────── Envoi initial / renvoi ─────────────────────────

  /** UN SEUL e-mail : identifiant + lien mot de passe + lien de connexion + contrat à signer (PDF joint). */
  async sendWelcomeBundle(args: {
    contractId: string; rawToken: string; firstName: string; associationName: string; loginUrl: string; setPasswordUrl: string;
  }): Promise<void> {
    const c = await this.prisma.associationContract.findUnique({ where: { id: args.contractId } });
    if (!c) throw new NotFoundException('Contrat introuvable.');
    const terms = this.stored(c).input;
    const pdf = await this.renderPdf(c);
    await this.mailer.sendWelcomeWithContract({
      to: c.signatoryEmail,
      firstName: args.firstName,
      associationName: args.associationName,
      appName: this.brandName,
      loginUrl: args.loginUrl,
      setPasswordUrl: args.setPasswordUrl,
      contractUrl: this.contractUrl(args.rawToken),
      reference: c.reference,
      deadlineDays: terms.signatureDeadlineDays,
      summary: this.summaryRows(terms),
      pdf,
    });
    await this.prisma.associationContract.update({
      where: { id: c.id },
      data: { sentAt: new Date(), sendCount: { increment: 1 } },
    });
  }

  /** Renvoie le contrat avec un NOUVEAU lien (l'ancien est invalidé). */
  async resend(contractId: string): Promise<{ message: string }> {
    const c = await this.prisma.associationContract.findUnique({ where: { id: contractId } });
    if (!c) throw new NotFoundException('Contrat introuvable.');
    if (c.status !== 'PENDING_SIGNATURE') {
      throw new BadRequestException(c.status === 'SIGNED' ? 'Ce contrat est déjà signé.' : 'Ce contrat est annulé.');
    }
    const rawToken = randomBytes(32).toString('hex');
    const updated = await this.prisma.associationContract.update({
      where: { id: c.id },
      data: {
        accessTokenHash: createHash('sha256').update(rawToken).digest('hex'),
        codeHash: null, codeExpiresAt: null, codeAttempts: 0,
      },
    });
    const terms = this.stored(updated).input;
    await this.mailer.sendContractLink({
      to: updated.signatoryEmail,
      firstName: this.firstName(updated),
      associationName: updated.associationName,
      appName: this.brandName,
      contractUrl: this.contractUrl(rawToken),
      reference: updated.reference,
      deadlineDays: terms.signatureDeadlineDays,
      summary: this.summaryRows(terms),
      pdf: await this.renderPdf(updated),
    });
    await this.prisma.associationContract.update({
      where: { id: c.id },
      data: { sentAt: new Date(), sendCount: { increment: 1 } },
    });
    return { message: `Contrat renvoyé à ${updated.signatoryEmail} (nouveau lien).` };
  }

  async cancel(contractId: string): Promise<{ message: string }> {
    const res = await this.prisma.associationContract.updateMany({
      where: { id: contractId, status: 'PENDING_SIGNATURE' },
      data: { status: 'CANCELLED', cancelledAt: new Date(), codeHash: null, codeExpiresAt: null },
    });
    if (res.count === 0) throw new BadRequestException('Seul un contrat en attente de signature peut être annulé.');
    return { message: 'Contrat annulé.' };
  }

  // ───────────────────────── Console Grand Chef ─────────────────────────

  private adminView(c: AssociationContract) {
    return {
      id: c.id,
      reference: c.reference,
      associationId: c.associationId,
      associationName: c.associationName,
      type: c.type,
      status: c.status,
      amount: Number(c.amount),
      currency: c.currency,
      billingPeriod: c.billingPeriod,
      durationMonths: c.durationMonths,
      startDate: c.startDate,
      autoRenew: c.autoRenew,
      noticeDays: c.noticeDays,
      signatoryName: c.signatoryName,
      signatoryEmail: c.signatoryEmail,
      sentAt: c.sentAt,
      sendCount: c.sendCount,
      signedAt: c.signedAt,
      signedName: c.signedName,
      signedIp: c.signedIp,
      documentHash: c.documentHash,
      cancelledAt: c.cancelledAt,
      createdAt: c.createdAt,
      summary: this.summaryRows(this.stored(c).input),
    };
  }

  async listForAssociation(associationId: string) {
    const rows = await this.prisma.associationContract.findMany({
      where: { associationId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((c) => this.adminView(c));
  }

  async pdfForContract(contractId: string): Promise<{ buffer: Buffer; filename: string }> {
    const c = await this.prisma.associationContract.findUnique({ where: { id: contractId } });
    if (!c) throw new NotFoundException('Contrat introuvable.');
    return { buffer: await this.renderPdf(c), filename: `${c.status === 'SIGNED' ? 'Contrat-signe' : 'Contrat'}-${c.reference}.pdf` };
  }

  /** Aperçu avant déploiement : rien n'est enregistré. */
  async preview(body: { client: ClientInfo; contract: ContractTermsInput }) {
    if (!body?.client || !body?.contract) throw new BadRequestException('Données manquantes.');
    const prepared = await this.prepare(
      {
        ...body.client,
        associationName: cleanText(body.client.associationName, 160) ?? 'Association (nom à renseigner)',
        associationCode: cleanText(body.client.associationCode, 20) ?? 'CODE',
        representativeFirstName: cleanText(body.client.representativeFirstName, 80) ?? '',
        representativeLastName: cleanText(body.client.representativeLastName, 80) ?? '',
        representativeEmail: cleanText(body.client.representativeEmail, 160) ?? '',
      },
      body.contract, 1, true,
    );
    return { document: prepared.document, summary: this.summaryRows(prepared.terms), documentHash: prepared.documentHash };
  }

  /** Crée et envoie un contrat pour une association DÉJÀ déployée (ex. instances existantes en production). */
  async createForExistingAssociation(associationId: string, termsInput: ContractTermsInput, createdByUserId?: string | null) {
    const asso = await this.prisma.association.findUnique({ where: { id: associationId } });
    if (!asso) throw new NotFoundException('Association introuvable.');
    const admin = await this.prisma.user.findFirst({
      where: { associationId, role: UserRole.SUPER_ADMIN, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    });
    if (!admin) throw new BadRequestException('Aucun gérant (super admin actif) trouvé pour cette association.');

    const pending = await this.prisma.associationContract.findFirst({ where: { associationId, status: 'PENDING_SIGNATURE' } });
    if (pending) throw new ConflictException(`Le contrat ${pending.reference} est déjà en attente de signature : annulez-le ou renvoyez-le.`);

    const ordinal = (await this.prisma.associationContract.count({ where: { associationId } })) + 1;
    const prepared = await this.prepare(
      {
        associationName: asso.name,
        associationCode: asso.code,
        registrationNumber: asso.registrationNumber,
        addressLine1: asso.addressLine1,
        postalCode: asso.postalCode,
        city: asso.city,
        country: asso.country,
        representativeFirstName: admin.firstName,
        representativeLastName: admin.lastName,
        representativeEmail: admin.email ?? '',
        representativePhone: admin.phone,
      },
      { ...termsInput, currency: termsInput.currency ?? asso.defaultCurrency },
      ordinal,
    );
    let contract: AssociationContract;
    try {
      contract = await this.persist(this.prisma, prepared, {
        associationId, associationName: asso.name,
        signatoryName: `${admin.firstName} ${admin.lastName}`.trim(), signatoryEmail: admin.email ?? '', createdByUserId,
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Un contrat avec cette référence existe déjà, réessayez.');
      }
      throw e;
    }
    let emailSent = true;
    try {
      await this.mailer.sendContractLink({
        to: contract.signatoryEmail,
        firstName: admin.firstName,
        associationName: asso.name,
        appName: this.brandName,
        contractUrl: this.contractUrl(prepared.rawToken),
        reference: contract.reference,
        deadlineDays: prepared.terms.signatureDeadlineDays,
        summary: this.summaryRows(prepared.terms),
        pdf: await this.renderPdf(contract),
      });
      await this.prisma.associationContract.update({ where: { id: contract.id }, data: { sentAt: new Date(), sendCount: { increment: 1 } } });
    } catch (err) {
      emailSent = false;
      this.logger.error(`Contrat ${contract.reference} créé mais e-mail non envoyé`, err);
    }
    return {
      message: emailSent
        ? `Contrat ${contract.reference} créé et envoyé à ${contract.signatoryEmail}.`
        : `Contrat ${contract.reference} créé, mais l'e-mail n'a pas pu être envoyé : utilisez « Renvoyer ».`,
      contract: this.adminView(contract),
      emailSent,
    };
  }

  // ───────────────────────── Signature publique ─────────────────────────

  private async byToken(token: string): Promise<AssociationContract> {
    if (!TOKEN_RE.test(token ?? '')) throw new NotFoundException('Contrat introuvable ou lien expiré.');
    const c = await this.prisma.associationContract.findUnique({
      where: { accessTokenHash: createHash('sha256').update(token).digest('hex') },
    });
    if (!c) throw new NotFoundException('Contrat introuvable ou lien expiré.');
    return c;
  }

  private maskEmail(email: string): string {
    const [local, domain = ''] = email.split('@');
    const [dName, ...tld] = domain.split('.');
    const m = (s: string) => (s.length <= 2 ? `${s[0] ?? ''}*` : `${s[0]}${'*'.repeat(Math.min(s.length - 1, 5))}`);
    return `${m(local)}@${m(dName)}${tld.length ? `.${tld.join('.')}` : ''}`;
  }

  async publicView(token: string) {
    const c = await this.byToken(token);
    const base = {
      reference: c.reference,
      status: c.status,
      associationName: c.associationName,
      maskedEmail: this.maskEmail(c.signatoryEmail),
    };
    if (c.status === 'CANCELLED') return { ...base, document: null, summary: [], documentHash: c.documentHash };
    const s = this.stored(c);
    return {
      ...base,
      signatoryName: c.signatoryName,
      document: s.document,
      summary: this.summaryRows(s.input),
      documentHash: c.documentHash,
      deadlineDays: s.input.signatureDeadlineDays,
      signedAt: c.signedAt,
      signedName: c.signedName,
      canSign: c.status === 'PENDING_SIGNATURE',
    };
  }

  async publicPdf(token: string): Promise<{ buffer: Buffer; filename: string }> {
    const c = await this.byToken(token);
    if (c.status === 'CANCELLED') throw new NotFoundException('Contrat introuvable ou lien expiré.');
    return { buffer: await this.renderPdf(c), filename: `${c.status === 'SIGNED' ? 'Contrat-signe' : 'Contrat'}-${c.reference}.pdf` };
  }

  private codeHash(contractId: string, code: string): string {
    return createHmac('sha256', this.otpSecret()).update(`${contractId}:${code}`).digest('hex');
  }

  async requestCode(token: string) {
    const c = await this.byToken(token);
    if (c.status !== 'PENDING_SIGNATURE') {
      throw new BadRequestException(c.status === 'SIGNED' ? 'Ce contrat est déjà signé.' : 'Ce contrat a été annulé.');
    }
    const now = Date.now();
    if (c.codeLastSentAt && now - c.codeLastSentAt.getTime() < CODE_COOLDOWN_MS) {
      const wait = Math.ceil((CODE_COOLDOWN_MS - (now - c.codeLastSentAt.getTime())) / 1000);
      throw new HttpException({ message: `Un code vient d'être envoyé. Patientez ${wait} s avant d'en redemander un.`, retryAfterSeconds: wait }, HttpStatus.TOO_MANY_REQUESTS);
    }
    const sameWindow = c.codeWindowStartedAt && now - c.codeWindowStartedAt.getTime() < CODE_WINDOW_MS;
    const count = (sameWindow ? c.codeWindowCount : 0) + 1;
    if (count > CODE_MAX_PER_WINDOW) {
      throw new HttpException('Trop de codes demandés. Réessayez dans une heure ou contactez le support.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = String(randomInt(0, 10000)).padStart(4, '0');
    await this.prisma.associationContract.update({
      where: { id: c.id },
      data: {
        codeHash: this.codeHash(c.id, code),
        codeExpiresAt: new Date(now + CODE_TTL_MS),
        codeAttempts: 0,
        codeLastSentAt: new Date(now),
        codeWindowStartedAt: sameWindow ? c.codeWindowStartedAt : new Date(now),
        codeWindowCount: count,
      },
    });
    try {
      await this.mailer.sendSigningCode({
        to: c.signatoryEmail, firstName: this.firstName(c), appName: this.brandName,
        code, minutes: CODE_TTL_MS / 60000, reference: c.reference,
      });
    } catch {
      await this.prisma.associationContract.update({ where: { id: c.id }, data: { codeHash: null, codeExpiresAt: null } });
      throw new ServiceUnavailableException('Impossible d\'envoyer le code pour le moment. Réessayez dans quelques instants.');
    }
    return {
      sent: true,
      maskedEmail: this.maskEmail(c.signatoryEmail),
      expiresInSeconds: CODE_TTL_MS / 1000,
      resendAfterSeconds: CODE_COOLDOWN_MS / 1000,
    };
  }

  async sign(token: string, body: { code?: string; signerName?: string; accepted?: boolean }, ip: string | null, userAgent: string | null) {
    const c = await this.byToken(token);
    if (c.status === 'SIGNED') throw new ConflictException('Ce contrat est déjà signé.');
    if (c.status === 'CANCELLED') throw new BadRequestException('Ce contrat a été annulé.');

    if (body?.accepted !== true) throw new BadRequestException('Vous devez cocher la case d\'acceptation du contrat.');
    const signerName = cleanText(body?.signerName, 120);
    if (!signerName || signerName.length < 3 || !/\s/.test(signerName)) {
      throw new BadRequestException('Saisissez vos nom et prénom complets pour signer.');
    }
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!/^\d{4}$/.test(code)) throw new BadRequestException('Le code doit comporter 4 chiffres.');

    if (!c.codeHash || !c.codeExpiresAt) throw new BadRequestException('Demandez d\'abord un code de signature.');
    if (c.codeExpiresAt.getTime() < Date.now()) throw new BadRequestException('Ce code a expiré. Demandez un nouveau code.');
    if (c.codeAttempts >= CODE_MAX_ATTEMPTS) throw new ForbiddenException('Trop de tentatives incorrectes. Demandez un nouveau code.');

    const expected = Buffer.from(c.codeHash, 'hex');
    const given = Buffer.from(this.codeHash(c.id, code), 'hex');
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      await this.prisma.associationContract.updateMany({
        where: { id: c.id, codeAttempts: { lt: CODE_MAX_ATTEMPTS } },
        data: { codeAttempts: { increment: 1 } },
      });
      const left = CODE_MAX_ATTEMPTS - (c.codeAttempts + 1);
      throw new BadRequestException(left > 0 ? `Code incorrect. ${left} tentative(s) restante(s).` : 'Code incorrect. Trop de tentatives : demandez un nouveau code.');
    }

    const signedAt = new Date();
    const signatureHash = createHash('sha256')
      .update(`${c.reference}|${c.documentHash}|${signedAt.toISOString()}|${signerName}|${c.signatoryEmail}`)
      .digest('hex');
    // Écriture atomique : un seul appel peut faire passer le contrat à SIGNED (anti double-clic / concurrence).
    const res = await this.prisma.associationContract.updateMany({
      where: { id: c.id, status: 'PENDING_SIGNATURE', codeHash: c.codeHash },
      data: {
        status: ContractStatus.SIGNED, signedAt, signedName: signerName,
        signedIp: ip ? ip.slice(0, 64) : null, signedUserAgent: userAgent ? userAgent.slice(0, 300) : null,
        signatureHash, codeHash: null, codeExpiresAt: null,
      },
    });
    if (res.count === 0) throw new ConflictException('Ce contrat vient d\'être signé ou modifié. Actualisez la page.');

    const signed = await this.prisma.associationContract.findUniqueOrThrow({ where: { id: c.id } });
    await this.afterSigned(signed);
    return { signed: true, reference: signed.reference, signedAt, documentHash: signed.documentHash };
  }

  private async afterSigned(c: AssociationContract): Promise<void> {
    try {
      const provider = await this.providerParty();
      const recipients = [c.signatoryEmail, provider.email].filter((x): x is string => !!x);
      await this.mailer.sendSignedConfirmation({
        to: Array.from(new Set(recipients)),
        firstName: this.firstName(c),
        associationName: c.associationName,
        appName: this.brandName,
        reference: c.reference,
        signedAtText: formatDateTimeFr(c.signedAt as Date),
        signedName: c.signedName as string,
        documentHash: c.documentHash,
        pdf: await this.renderPdf(c),
      });
    } catch (err) {
      this.logger.error(`Contrat ${c.reference} signé mais e-mail de confirmation non envoyé`, err);
    }
    try {
      await this.notifications.notifySystemAdmins(
        `Contrat ${c.reference} signé par ${c.signedName} pour « ${c.associationName} ».`,
        NotificationType.SYSTEM_ALERT,
      );
    } catch (err) {
      this.logger.warn(`Notification de signature non envoyée (${c.reference}) : ${err instanceof Error ? err.message : err}`);
    }
  }
}
