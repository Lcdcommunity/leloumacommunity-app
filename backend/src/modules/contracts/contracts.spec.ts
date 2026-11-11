// backend/src/modules/contracts/contracts.spec.ts
// Contrat Grand Chef ⇄ association : montants en lettres, validation des conditions, texte figé + empreinte,
// signature par code à 4 chiffres (tentatives, expiration, délai entre envois, double signature).
import 'reflect-metadata';
import { createHash } from 'crypto';
import { ContractsService } from './contracts.service';
import { amountToFrenchWords, integerToFrenchWords, formatMoney } from './contract-format.util';
import { normalizeTerms } from './contract-terms.util';
import { buildContractDocument, contractToPlainText } from './contract-template';

describe('contract-format.util', () => {
  it.each([
    [0, 'zéro'], [21, 'vingt et un'], [71, 'soixante et onze'], [80, 'quatre-vingts'], [81, 'quatre-vingt-un'],
    [91, 'quatre-vingt-onze'], [200, 'deux cents'], [201, 'deux cent un'], [1000, 'mille'], [1500, 'mille cinq cents'],
    [80000, 'quatre-vingt mille'], [2000000, 'deux millions'], [1000000000, 'un milliard'],
  ])('%i → %s', (n, words) => expect(integerToFrenchWords(n)).toBe(words));

  it('montants avec devise', () => {
    expect(amountToFrenchWords(1500.5, 'EUR')).toBe('mille cinq cents euros et cinquante centimes');
    expect(amountToFrenchWords(250000, 'GNF')).toBe('deux cent cinquante mille francs guinéens');
    expect(formatMoney(2500000, 'GNF')).toBe('2 500 000 GNF');
  });
});

describe('normalizeTerms', () => {
  it('location : défauts sûrs', () => {
    const t = normalizeTerms({ type: 'RENTAL', amount: '150' }, 'GNF');
    expect(t).toMatchObject({ type: 'RENTAL', amount: 150, currency: 'GNF', billingPeriod: 'MONTHLY', durationMonths: 12, noticeDays: 30, supportMonths: null });
  });
  it('achat : pas de durée ni de périodicité', () => {
    const t = normalizeTerms({ type: 'PURCHASE', amount: 1000, billingPeriod: 'MONTHLY', durationMonths: 24 }, 'EUR');
    expect(t).toMatchObject({ billingPeriod: 'ONE_TIME', durationMonths: null, autoRenew: false, supportMonths: 12 });
  });
  it.each([
    [{ type: 'X', amount: 10 }], [{ type: 'RENTAL', amount: 0 }], [{ type: 'RENTAL', amount: -5 }], [{ type: 'RENTAL' }],
    [{ type: 'PURCHASE', amount: 100, depositAmount: 200 }], [{ type: 'RENTAL', amount: 10, commissionPercent: 80 }],
    [{ type: 'RENTAL', amount: 10, durationMonths: 0 }],
  ])('refuse %j', (input) => expect(() => normalizeTerms(input as never, 'EUR')).toThrow());
});

describe('contrat : texte figé', () => {
  const provider = { name: 'AssoGlobal', email: 'contact@example.com' };
  const client = { name: 'Asso Test', email: 'a@b.org', representativeName: 'A B' };
  const build = (input: object) =>
    buildContractDocument({
      reference: 'CTR-T', issuedAt: new Date('2026-01-01T00:00:00Z'), provider, client,
      terms: normalizeTerms(input as never, 'EUR'), platformName: 'AssoGlobal', governingLaw: 'le droit français', jurisdiction: 'Tribunaux compétents.',
    });
  it('renvois d’articles résolus, aucun marqueur restant, déterministe', () => {
    for (const input of [{ type: 'RENTAL', amount: 100, commissionPercent: 2 }, { type: 'PURCHASE', amount: 900, maintenanceAmount: 50 }]) {
      const text = contractToPlainText(build(input));
      expect(text).not.toMatch(/\{\{|undefined|NaN/);
      expect(contractToPlainText(build(input))).toBe(text);
    }
  });
  it('l’article commission n’existe que si une commission est prévue', () => {
    expect(build({ type: 'RENTAL', amount: 100 }).articles.some((a) => a.key === 'commission')).toBe(false);
    expect(build({ type: 'RENTAL', amount: 100, commissionPercent: 3 }).articles.some((a) => a.key === 'commission')).toBe(true);
  });
});

describe('signature par code', () => {
  process.env.JWT_ACCESS_SECRET = 'unit-test-secret';
  process.env.FRONTEND_URL = 'https://example.test';
  const rows: any[] = [];
  const prisma: any = {
    platformSetting: { findUnique: async () => null },
    associationContract: {
      create: async ({ data }: any) => { const r = { id: `c${rows.length + 1}`, createdAt: new Date(), status: 'PENDING_SIGNATURE', sendCount: 0, codeAttempts: 0, codeWindowCount: 0, codeHash: null, codeExpiresAt: null, codeLastSentAt: null, codeWindowStartedAt: null, signedAt: null, signedName: null, signedIp: null, signedUserAgent: null, signatureHash: null, ...data, amount: Number(data.amount) }; rows.push(r); return r; },
      findUnique: async ({ where }: any) => { const r = rows.find((x) => (where.id ? x.id === where.id : x.accessTokenHash === where.accessTokenHash)); return r ? { ...r } : null; },
      findUniqueOrThrow: async ({ where }: any) => ({ ...rows.find((x) => x.id === where.id) }),
      update: async ({ where, data }: any) => { const r = rows.find((x) => x.id === where.id); Object.entries<any>(data).forEach(([k, v]) => { r[k] = v && typeof v === 'object' && 'increment' in v ? r[k] + v.increment : v; }); return { ...r }; },
      updateMany: async ({ where, data }: any) => {
        const r = rows.find((x) => x.id === where.id && (!where.status || x.status === where.status) && (where.codeHash === undefined || x.codeHash === where.codeHash) && (!where.codeAttempts || x.codeAttempts < where.codeAttempts.lt));
        if (!r) return { count: 0 };
        Object.entries<any>(data).forEach(([k, v]) => { r[k] = v && typeof v === 'object' && 'increment' in v ? r[k] + v.increment : v; });
        return { count: 1 };
      },
    },
  };
  const codes: string[] = [];
  const mailer: any = { sendSigningCode: async (p: any) => { codes.push(p.code); }, sendSignedConfirmation: jest.fn().mockResolvedValue(undefined) };
  const notifications: any = { notifySystemAdmins: jest.fn().mockResolvedValue(undefined) };
  const svc = new ContractsService(prisma, mailer, notifications, { get: (k: string) => process.env[k] } as any);
  let token = '';

  beforeAll(async () => {
    const p = await svc.prepare({ associationName: 'Asso', associationCode: 'AS', country: 'Guinée', representativeFirstName: 'Aïssatou', representativeLastName: 'Bah', representativeEmail: 'Aissatou@Test.org' }, { type: 'RENTAL', amount: 100 });
    token = p.rawToken;
    await svc.persist(prisma, p, { associationId: 'a1', associationName: 'Asso', signatoryName: 'Aïssatou Bah', signatoryEmail: 'Aissatou@Test.org' });
  });

  const expireCooldown = () => { rows[0].codeLastSentAt = new Date(Date.now() - 61_000); };

  it('lien inconnu ou mal formé : 404 sans détail', async () => {
    await expect(svc.publicView('zzz')).rejects.toThrow('introuvable');
    await expect(svc.publicView('a'.repeat(64))).rejects.toThrow('introuvable');
  });
  it('seul le hash du lien est stocké ; e-mail normalisé en minuscules', () => {
    expect(rows[0].accessTokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(rows[0].signatoryEmail).toBe('aissatou@test.org');
  });
  it('signer sans code demandé : refusé', async () => {
    await expect(svc.sign(token, { code: '1234', signerName: 'Aïssatou Bah', accepted: true }, null, null)).rejects.toThrow('Demandez');
  });
  it('code : 60 s entre deux envois ; jamais stocké en clair', async () => {
    await svc.requestCode(token);
    await expect(svc.requestCode(token)).rejects.toThrow('Patientez');
    expect(codes[0]).toMatch(/^\d{4}$/);
    expect(JSON.stringify(rows[0])).not.toContain(`"${codes[0]}"`);
  });
  it('5 mauvais codes → verrouillé même avec le bon', async () => {
    const wrong = codes[0] === '0000' ? '1111' : '0000';
    for (let i = 0; i < 5; i++) await expect(svc.sign(token, { code: wrong, signerName: 'Aïssatou Bah', accepted: true }, null, null)).rejects.toThrow();
    await expect(svc.sign(token, { code: codes[0], signerName: 'Aïssatou Bah', accepted: true }, null, null)).rejects.toThrow('Trop de tentatives');
  });
  it('code expiré refusé ; nouveau code → signature OK avec preuves', async () => {
    expireCooldown(); await svc.requestCode(token);
    rows[0].codeExpiresAt = new Date(Date.now() - 1000);
    await expect(svc.sign(token, { code: codes[1], signerName: 'Aïssatou Bah', accepted: true }, null, null)).rejects.toThrow('expiré');
    expireCooldown(); await svc.requestCode(token);
    await expect(svc.sign(token, { code: codes[2], signerName: 'Aïssatou Bah', accepted: false }, null, null)).rejects.toThrow('case');
    await expect(svc.sign(token, { code: codes[2], signerName: 'Aïssatou', accepted: true }, null, null)).rejects.toThrow('nom et prénom');
    const r = await svc.sign(token, { code: codes[2], signerName: 'Aïssatou Bah', accepted: true }, '203.0.113.7', 'UA/1.0');
    expect(r.signed).toBe(true);
    expect(rows[0]).toMatchObject({ status: 'SIGNED', signedIp: '203.0.113.7', signedUserAgent: 'UA/1.0', codeHash: null });
    expect(rows[0].signatureHash).toBe(createHash('sha256').update(`${rows[0].reference}|${rows[0].documentHash}|${rows[0].signedAt.toISOString()}|Aïssatou Bah|aissatou@test.org`).digest('hex'));
    expect(createHash('sha256').update(rows[0].documentText).digest('hex')).toBe(rows[0].documentHash);
    expect(mailer.sendSignedConfirmation).toHaveBeenCalledTimes(1);
    expect(notifications.notifySystemAdmins).toHaveBeenCalledTimes(1);
  });
  it('déjà signé : ni nouvelle signature ni nouveau code', async () => {
    await expect(svc.sign(token, { code: codes[2], signerName: 'Aïssatou Bah', accepted: true }, null, null)).rejects.toThrow('déjà signé');
    await expect(svc.requestCode(token)).rejects.toThrow('déjà signé');
  });
  it('PDF signé généré', async () => {
    const pdf = await svc.publicPdf(token);
    expect(pdf.buffer.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.filename).toMatch(/^Contrat-signe-CTR-/);
  });
});
