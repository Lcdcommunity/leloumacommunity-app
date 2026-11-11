// backend/src/modules/contracts/contract-pdf.ts
//
// v1.0 — 🆕 NOUVEAU : rendu PDF (A4) du contrat avec pdfkit (déjà utilisé ailleurs dans le backend,
//   aucune nouvelle dépendance). Pages : en-tête + parties, préambule, articles, annexes, page de
//   signature et — une fois signé — certificat de signature électronique (dossier de preuve).
//   Police standard Helvetica (WinAnsi) : accents français, « », €, ’, – et — sont pris en charge.
//
import type { ContractBlock, ContractDocument, ContractParty } from './contract.types';
import { formatDateTimeFr } from './contract-format.util';

export interface ContractPdfSignature {
  signedAt: Date;
  signedName: string;
  signatoryEmail: string;
  ip: string | null;
  userAgent: string | null;
  signatureHash: string;
}

export interface ContractPdfOptions {
  status: 'PENDING_SIGNATURE' | 'SIGNED' | 'CANCELLED';
  documentHash: string;
  signature?: ContractPdfSignature | null;
  brandColor?: string;
}

const INK = '#111827';
const MUTED = '#6B7280';
const LINE = '#D1D5DB';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit');

export function renderContractPdf(contract: ContractDocument, opts: ContractPdfOptions): Promise<Buffer> {
  const BRAND = opts.brandColor ?? '#1448C8';
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 64, bottom: 64, left: 58, right: 58 },
      bufferPages: true,
      info: {
        Title: `${contract.title} — ${contract.reference}`,
        Author: contract.provider.name,
        Subject: contract.subtitle,
        Keywords: contract.reference,
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const bottomLimit = () => doc.page.height - doc.page.margins.bottom;
    const ensure = (needed: number) => {
      if (doc.y + needed > bottomLimit()) doc.addPage();
    };

    // ── Page de titre ─────────────────────────────────────────────────────────
    doc.rect(0, 0, doc.page.width, 120).fill(BRAND);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(11).text(contract.provider.name.toUpperCase(), left, 38, { width });
    doc.font('Helvetica').fontSize(9).fillColor('#DBEAFE').text('Contrat de plateforme et de services', left, 54, { width });
    doc.font('Helvetica-Bold').fontSize(15).fillColor('#FFFFFF').text(contract.title, left, 78, { width, lineGap: 2 });

    doc.y = 140;
    doc.fillColor(MUTED).font('Helvetica').fontSize(10).text(contract.subtitle, left, doc.y, { width });
    doc.moveDown(0.3);
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(10).text(`Référence : ${contract.reference}`, { width });
    doc.font('Helvetica').fillColor(MUTED).fontSize(9).text(
      `Modèle v${contract.templateVersion} — émis le ${formatDateTimeFr(new Date(contract.issuedAt))}`, { width },
    );
    doc.moveDown(0.8);

    // Statut
    const statusLabel = opts.status === 'SIGNED' ? 'EXEMPLAIRE SIGNÉ ÉLECTRONIQUEMENT'
      : opts.status === 'CANCELLED' ? 'CONTRAT ANNULÉ' : 'EXEMPLAIRE EN ATTENTE DE SIGNATURE';
    const statusColor = opts.status === 'SIGNED' ? '#047857' : opts.status === 'CANCELLED' ? '#B91C1C' : '#B45309';
    const sy = doc.y;
    doc.roundedRect(left, sy, width, 24, 6).lineWidth(1).strokeColor(statusColor).stroke();
    doc.fillColor(statusColor).font('Helvetica-Bold').fontSize(9).text(statusLabel, left, sy + 8, { width, align: 'center' });
    doc.y = sy + 38;

    // Parties
    const partyBox = (title: string, x: ContractParty) => {
      const lines: string[] = [x.name + (x.legalForm ? ` — ${x.legalForm}` : '')];
      if (x.registrationNumber) lines.push(`Immatriculation : ${x.registrationNumber}`);
      if (x.address) lines.push(`Adresse : ${x.address}`);
      if (x.representativeName) lines.push(`Représenté par : ${x.representativeName}${x.representativeTitle ? `, ${x.representativeTitle}` : ''}`);
      if (x.email) lines.push(`E-mail : ${x.email}`);
      if (x.phone) lines.push(`Téléphone : ${x.phone}`);
      ensure(30 + lines.length * 14);
      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(9).text(title, left, doc.y, { width });
      doc.moveDown(0.25);
      lines.forEach((ln, i) => {
        doc.fillColor(INK).font(i === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).text(ln, left, doc.y, { width, lineGap: 1 });
      });
      doc.moveDown(0.7);
    };
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(11).text('ENTRE LES SOUSSIGNÉS', left, doc.y, { width });
    doc.moveDown(0.5);
    partyBox('LE PRESTATAIRE', contract.provider);
    doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(9).text('ci-après « le Prestataire »', { width });
    doc.moveDown(0.5);
    partyBox('LE CLIENT', contract.client);
    doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(9).text('ci-après « le Client »', { width });
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Le Prestataire et le Client sont désignés ensemble « les Parties ».', { width });

    // Sommaire (deux colonnes)
    doc.moveDown(1.2);
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(11).text('SOMMAIRE', left, doc.y, { width });
    doc.moveDown(0.5);
    const toc: string[] = [
      ...contract.articles.map((a) => `Article ${a.number} — ${a.title}`),
      ...contract.annexes.map((a) => `Annexe ${a.number} — ${a.title}`),
    ];
    const half = Math.ceil(toc.length / 2);
    const tocY = doc.y;
    const tocW = (width - 14) / 2;
    let maxY = tocY;
    [toc.slice(0, half), toc.slice(half)].forEach((col, ci) => {
      doc.y = tocY;
      col.forEach((line) => {
        doc.fillColor(INK).font('Helvetica').fontSize(8.5).text(line, left + ci * (tocW + 14), doc.y, { width: tocW, lineGap: 1 });
        doc.moveDown(0.2);
      });
      maxY = Math.max(maxY, doc.y);
    });
    doc.y = maxY;

    // ── Préambule ─────────────────────────────────────────────────────────────
    doc.addPage();
    const h1 = (txt: string) => {
      ensure(70);
      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(13).text(txt, left, doc.y, { width });
      const y = doc.y + 3;
      doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.8).strokeColor(BRAND).stroke();
      doc.y = y + 9;
    };
    const h2 = (txt: string) => {
      ensure(80);
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(11).text(txt, left, doc.y, { width, lineGap: 1 });
      doc.moveDown(0.35);
    };
    const para = (txt: string) => {
      doc.fillColor(INK).font('Helvetica').fontSize(10).text(txt, left, doc.y, { width, align: 'justify', lineGap: 2.2 });
      doc.moveDown(0.55);
    };
    const bullets = (items: string[]) => {
      for (const it of items) {
        ensure(30);
        const y = doc.y;
        doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(10).text('•', left + 6, y, { width: 10 });
        doc.fillColor(INK).font('Helvetica').fontSize(10).text(it, left + 20, y, { width: width - 20, align: 'justify', lineGap: 2.2 });
        doc.moveDown(0.3);
      }
      doc.moveDown(0.25);
    };
    const keyValues = (rows: Array<[string, string]>) => {
      const kw = Math.round(width * 0.32);
      for (const [k, v] of rows) {
        doc.font('Helvetica-Bold').fontSize(9.5);
        const hk = doc.heightOfString(k, { width: kw - 8 });
        doc.font('Helvetica').fontSize(9.5);
        const hv = doc.heightOfString(v, { width: width - kw - 8, lineGap: 1.5 });
        const rh = Math.max(hk, hv) + 8;
        ensure(rh);
        const y = doc.y;
        doc.rect(left, y, width, rh).fillColor('#F8FAFC').fill();
        doc.moveTo(left, y + rh).lineTo(left + width, y + rh).lineWidth(0.4).strokeColor(LINE).stroke();
        doc.fillColor(INK).font('Helvetica-Bold').fontSize(9.5).text(k, left + 6, y + 4, { width: kw - 8 });
        doc.fillColor(INK).font('Helvetica').fontSize(9.5).text(v, left + kw + 2, y + 4, { width: width - kw - 8, lineGap: 1.5 });
        doc.y = y + rh;
      }
      doc.moveDown(0.6);
    };
    const grid = (head: string[], rows: string[][]) => {
      const cols = [0.22, 0.52, 0.26].map((r) => Math.round(width * r));
      const draw = (cells: string[], bold: boolean, fill?: string) => {
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
        const hs = cells.map((c, i) => doc.heightOfString(c, { width: cols[i] - 10 }));
        const rh = Math.max(...hs) + 8;
        ensure(rh + 2);
        const y = doc.y;
        if (fill) doc.rect(left, y, width, rh).fillColor(fill).fill();
        let x = left;
        cells.forEach((c, i) => {
          doc.fillColor(INK).font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9)
            .text(c, x + 5, y + 4, { width: cols[i] - 10, align: i === cells.length - 1 ? 'right' : 'left' });
          x += cols[i];
        });
        doc.moveTo(left, y + rh).lineTo(left + width, y + rh).lineWidth(0.4).strokeColor(LINE).stroke();
        doc.y = y + rh;
      };
      draw(head, true, '#E0E7FF');
      rows.forEach((r, i) => draw(r, false, i % 2 ? '#F8FAFC' : undefined));
      doc.moveDown(0.7);
    };
    const renderBlock = (b: ContractBlock) => {
      if (b.kind === 'p') para(b.text);
      else if (b.kind === 'li') bullets(b.items);
      else if (b.kind === 'kv') keyValues(b.rows);
      else grid(b.head, b.rows);
    };

    h1('PRÉAMBULE');
    contract.preamble.forEach(para);

    doc.moveDown(0.3);
    for (const a of contract.articles) {
      h2(`Article ${a.number} — ${a.title}`);
      a.blocks.forEach(renderBlock);
    }

    // ── Annexes ───────────────────────────────────────────────────────────────
    for (const a of contract.annexes) {
      doc.addPage();
      h1(`ANNEXE ${a.number} — ${a.title.toUpperCase()}`);
      a.blocks.forEach(renderBlock);
    }

    // ── Signatures ────────────────────────────────────────────────────────────
    doc.addPage();
    h1('SIGNATURES');
    para(contract.signatureNotice);
    doc.moveDown(0.4);

    const colW = (width - 16) / 2;
    const boxY = doc.y;
    const boxH = 150;
    ensure(boxH + 10);
    const sig = opts.signature;
    const drawBox = (x: number, title: string, lines: string[], accent: string) => {
      doc.roundedRect(x, boxY, colW, boxH, 8).lineWidth(1).strokeColor(accent).stroke();
      doc.fillColor(accent).font('Helvetica-Bold').fontSize(9).text(title, x + 12, boxY + 12, { width: colW - 24 });
      let y = doc.y + 8;
      for (const ln of lines) {
        doc.fillColor(INK).font('Helvetica').fontSize(9.5).text(ln, x + 12, y, { width: colW - 24, lineGap: 1 });
        y = doc.y + 3;
      }
    };
    drawBox(left, 'POUR LE PRESTATAIRE', [
      contract.provider.name,
      contract.provider.representativeName
        ? `${contract.provider.representativeName}${contract.provider.representativeTitle ? `, ${contract.provider.representativeTitle}` : ''}`
        : 'Représentant habilité',
      `Contrat émis par voie électronique le ${formatDateTimeFr(new Date(contract.issuedAt))}.`,
    ], BRAND);
    if (sig && opts.status === 'SIGNED') {
      drawBox(left + colW + 16, 'POUR LE CLIENT (SIGNÉ)', [
        contract.client.name,
        `Signataire : ${sig.signedName}`,
        `Lu et approuvé — signé le ${formatDateTimeFr(sig.signedAt)}.`,
        'Signature validée par code à 4 chiffres reçu par e-mail.',
      ], '#047857');
    } else {
      drawBox(left + colW + 16, 'POUR LE CLIENT', [
        contract.client.name,
        contract.client.representativeName
          ? `${contract.client.representativeName}${contract.client.representativeTitle ? `, ${contract.client.representativeTitle}` : ''}`
          : 'Représentant légal',
        opts.status === 'CANCELLED' ? 'Contrat annulé — non signé.' : 'En attente de signature électronique.',
      ], opts.status === 'CANCELLED' ? '#B91C1C' : '#B45309');
    }
    doc.y = boxY + boxH + 18;

    // ── Certificat de signature ──────────────────────────────────────────────
    const evidenceNo = contract.articles.find((a) => a.key === 'evidence')?.number ?? '';
    if (sig && opts.status === 'SIGNED') {
      ensure(260);
      h1('CERTIFICAT DE SIGNATURE ÉLECTRONIQUE');
      keyValues([
        ['Contrat', `${contract.reference} — ${contract.title}`],
        ['Signataire', sig.signedName],
        ['Client', contract.client.name],
        ['E-mail de validation', sig.signatoryEmail],
        ['Date et heure de signature', formatDateTimeFr(sig.signedAt)],
        ['Méthode', `Signature électronique simple : lien personnel d\'accès + code de validation à 4 chiffres envoyé à l\'e-mail du signataire (article ${evidenceNo} du Contrat).`],
        ['Adresse IP', sig.ip ?? 'non disponible'],
        ['Navigateur / appareil', (sig.userAgent ?? 'non disponible').slice(0, 220)],
        ['Empreinte SHA-256 du contrat', opts.documentHash],
        ['Empreinte de la signature', sig.signatureHash],
      ]);
      doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(8.5).text(
        'L\'empreinte du contrat est calculée sur le texte intégral figé à l\'émission ; toute modification du texte produirait une empreinte différente. L\'empreinte de la signature lie cette empreinte, la référence, la date et le signataire.',
        left, doc.y, { width, align: 'justify' },
      );
    } else {
      ensure(60);
      doc.fillColor(MUTED).font('Helvetica').fontSize(8.5).text(`Empreinte SHA-256 du texte du contrat : ${opts.documentHash}`, left, doc.y, { width });
    }

    // ── Pied de page : « Référence — Page x / y » sur chaque page ────────────
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const oldBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0; // évite qu'écrire dans la marge ne crée une nouvelle page
      const y = doc.page.height - 40;
      doc.moveTo(left, y - 6).lineTo(left + width, y - 6).lineWidth(0.4).strokeColor(LINE).stroke();
      doc.fillColor(MUTED).font('Helvetica').fontSize(8)
        .text(`${contract.reference} — ${contract.provider.name} / ${contract.client.name}`, left, y, { width: width - 90, lineBreak: false });
      doc.text(`Page ${i - range.start + 1} / ${range.count}`, left + width - 90, y, { width: 90, align: 'right', lineBreak: false });
      doc.page.margins.bottom = oldBottom;
    }

    doc.end();
  });
}
