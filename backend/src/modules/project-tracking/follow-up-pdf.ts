// backend/src/modules/project-tracking/follow-up-pdf.ts
//
// v1.0 — 🆕 NOUVEAU : rendu PDF (A4) d'une fiche de suivi avec pdfkit (déjà utilisé ailleurs dans le
//   backend, aucune nouvelle dépendance). Reprend la structure de la fiche papier : en-tête, bloc
//   d'identification, puis un cadre par relevé (date prévue, état, champs saisis, observateur).
//   Deux modes :
//     • fiche remplie  : valeurs saisies ; les relevés non faits restent vides à compléter à la main ;
//     • fiche vierge   : (`blank: true`) cadres avec lignes à remplir au stylo (impression terrain).
//   Entièrement piloté par la config du modèle : aucun libellé de reboisement codé en dur.
//   Police standard Helvetica (WinAnsi) : accents français, « », — et · pris en charge ; pas de symboles Unicode exotiques.
//
import type { FollowUpConfig, FollowUpField } from './follow-up.types';

export interface FollowUpPdfTimelineItem {
  key: string;
  label: string;
  dueDate: Date | string;
  state: 'done' | 'overdue' | 'soon' | 'upcoming' | string;
  entry: {
    observedAt: Date | string;
    data: unknown;
    recordedBy?: { firstName?: string | null; lastName?: string | null } | null;
    photos?: unknown[];
  } | null;
}

export interface FollowUpPdfInput {
  associationName: string;
  projectTitle: string;
  followUpName: string;
  subjectLabel: string;
  config: FollowUpConfig;
  /** Fiche remplie (absent en mode vierge). */
  antennaName?: string | null;
  referenceDate?: Date | string | null;
  info?: unknown;
  status?: string | null;
  timeline?: FollowUpPdfTimelineItem[];
  blank?: boolean;
  generatedAt?: Date;
  brandColor?: string;
}

const INK = '#111827';
const MUTED = '#6B7280';
const LINE = '#D1D5DB';
const SOFT = '#F3F4F6';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit');

function fmtDate(v: Date | string | null | undefined): string {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

function fieldValue(field: FollowUpField, data: unknown): string {
  const raw = (data && typeof data === 'object' ? (data as Record<string, unknown>)[field.key] : undefined) as unknown;
  if (raw === undefined || raw === null || raw === '') return '';
  if (field.type === 'select') return field.options?.find((o) => o.value === String(raw))?.label ?? String(raw);
  if (field.type === 'date') return fmtDate(String(raw));
  return String(raw);
}

const STATE_LABEL: Record<string, { text: string; color: string }> = {
  done: { text: 'EFFECTUÉ', color: '#047857' },
  overdue: { text: 'EN RETARD', color: '#B91C1C' },
  soon: { text: 'BIENTÔT', color: '#B45309' },
  upcoming: { text: 'À VENIR', color: '#6B7280' },
};

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'En cours',
  COMPLETED: 'Terminée',
  CLOSED: 'Clôturée',
};

export function renderFollowUpPdf(input: FollowUpPdfInput): Promise<Buffer> {
  const BRAND = input.brandColor ?? '#166534';
  const { config } = input;
  const blank = input.blank === true;

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 48, bottom: 56, left: 44, right: 44 },
      bufferPages: true,
      info: {
        Title: `${input.followUpName} — ${blank ? 'fiche vierge' : 'fiche de suivi'}`,
        Author: input.associationName || 'Association',
        Subject: input.projectTitle,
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

    // ── En-tête ───────────────────────────────────────────────────────────────
    doc.rect(0, 0, doc.page.width, 92).fill(BRAND);
    doc.fillColor('#DCFCE7').font('Helvetica-Bold').fontSize(9)
      .text((input.associationName || '').toUpperCase(), left, 28, { width });
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(17)
      .text(`Fiche de suivi — ${input.followUpName}`, left, 43, { width, lineGap: 2 });
    doc.fillColor('#DCFCE7').font('Helvetica').fontSize(10)
      .text(input.projectTitle, left, 68, { width });
    doc.y = 108;

    // ── Identification ───────────────────────────────────────────────────────
    const info = (input.info && typeof input.info === 'object' ? input.info : {}) as Record<string, unknown>;
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(11).text(`IDENTIFICATION — ${input.subjectLabel.toUpperCase()}`, left, doc.y, { width });
    doc.moveDown(0.4);

    const colW = (width - 14) / 2;
    const idCell = (label: string, value: string, x: number, y: number, w: number): number => {
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(label, x, y, { width: w });
      const labelBottom = doc.y;
      let h = 16;
      if (blank || !value) {
        doc.moveTo(x, labelBottom + 12).lineTo(x + w, labelBottom + 12).lineWidth(0.7).strokeColor(LINE).stroke();
      } else {
        doc.font('Helvetica-Bold').fontSize(10.5).fillColor(INK).text(value, x, labelBottom + 1, { width: w });
        h = doc.y - labelBottom + 2;
      }
      return labelBottom - y + Math.max(h, 16);
    };

    const cells: { label: string; value: string }[] = [
      ...config.infoFields.map((f) => ({ label: f.label, value: blank ? '' : fieldValue(f, info) })),
      { label: config.referenceDateLabel, value: blank ? '' : fmtDate(input.referenceDate) },
      ...(blank ? [] : [{ label: 'Antenne', value: input.antennaName ?? '' }]),
      ...(blank || !input.status ? [] : [{ label: 'Statut', value: STATUS_LABEL[input.status] ?? input.status }]),
    ];
    for (let i = 0; i < cells.length; i += 2) {
      ensure(48);
      const y = doc.y;
      const h1 = idCell(cells[i].label, cells[i].value, left, y, colW);
      const h2 = cells[i + 1] ? idCell(cells[i + 1].label, cells[i + 1].value, left + colW + 14, y, colW) : 0;
      doc.y = y + Math.max(h1, h2) + 8;
    }

    doc.moveDown(0.4);
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(1).strokeColor(BRAND).stroke();
    doc.moveDown(0.8);

    // ── Relevés ─────────────────────────────────────────────────────────────
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(11).text('RELEVÉS', left, doc.y, { width });
    doc.moveDown(0.5);

    const items: FollowUpPdfTimelineItem[] = blank
      ? [...config.checkpoints]
          .sort((a, b) => a.offsetMonths - b.offsetMonths)
          .map((c) => ({ key: c.key, label: c.label, dueDate: '', state: 'upcoming', entry: null }))
      : (input.timeline ?? []);

    const pad = 8;
    const innerW = width - pad * 2;

    for (const it of items) {
      const entry = it.entry;
      const filled = !blank && !!entry;

      // Pré-calcul de la hauteur du cadre pour éviter de le couper entre deux pages.
      const rows = config.entryFields.map((f) => {
        const v = filled ? fieldValue(f, entry!.data) : '';
        const labelW = 120;
        let h: number;
        if (v) {
          doc.font('Helvetica').fontSize(9.5);
          h = Math.max(14, doc.heightOfString(v, { width: innerW - labelW - 6 }) + 4);
        } else {
          h = f.type === 'textarea' ? 40 : 18;
        }
        return { f, v, h };
      });
      const footerH = filled ? 16 : 0;
      const boxH = 24 + rows.reduce((a, r) => a + r.h, 0) + (blank ? 22 : 0) + footerH + pad;
      ensure(Math.min(boxH, 400));

      const y0 = doc.y;
      doc.roundedRect(left, y0, width, boxH, 6).lineWidth(0.8).strokeColor(LINE).stroke();
      doc.roundedRect(left, y0, width, 22, 6).fill(SOFT);
      doc.rect(left, y0 + 12, width, 10).fill(SOFT);

      doc.fillColor(INK).font('Helvetica-Bold').fontSize(10).text(it.label, left + pad, y0 + 6, { width: 170 });
      if (blank) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(8.5).text('Date prévue : ____ / ____ / ________', left + 190, y0 + 7, { width: 190 });
      } else {
        doc.fillColor(MUTED).font('Helvetica').fontSize(8.5).text(`Prévu le ${fmtDate(it.dueDate)}`, left + 190, y0 + 7, { width: 140 });
        const st = STATE_LABEL[it.state] ?? STATE_LABEL.upcoming;
        doc.fillColor(st.color).font('Helvetica-Bold').fontSize(8).text(st.text, left + width - pad - 90, y0 + 7, { width: 90, align: 'right' });
      }

      let y = y0 + 28;
      for (const r of rows) {
        doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(r.f.label, left + pad, y + 1, { width: 114 });
        if (r.v) {
          doc.font('Helvetica').fontSize(9.5).fillColor(INK).text(r.v, left + pad + 120, y, { width: innerW - 126 });
        } else {
          const lineY = y + r.h - 3;
          doc.moveTo(left + pad + 120, lineY).lineTo(left + width - pad, lineY).lineWidth(0.6).strokeColor(LINE).stroke();
          if (r.f.type === 'textarea') {
            doc.moveTo(left + pad + 120, lineY - 14).lineTo(left + width - pad, lineY - 14).stroke();
          }
          if (blank && r.f.type === 'select' && r.f.options?.length) {
            const opts = r.f.options.map((o) => `[ ] ${o.label}`).join('   ');
            doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(opts, left + pad + 120, y + 1, { width: innerW - 126 });
          }
        }
        y += r.h;
      }

      if (blank) {
        doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('Relevé fait par : ______________________________', left + pad, y + 6, { width: innerW });
      } else if (filled) {
        const by = [entry!.recordedBy?.firstName, entry!.recordedBy?.lastName].filter(Boolean).join(' ');
        const photos = entry!.photos?.length ?? 0;
        const parts = [
          `Observé le ${fmtDate(entry!.observedAt)}`,
          by ? `par ${by}` : '',
          photos ? `${photos} photo${photos > 1 ? 's' : ''} jointe${photos > 1 ? 's' : ''}` : '',
        ].filter(Boolean);
        doc.font('Helvetica-Oblique').fontSize(8).fillColor(MUTED).text(parts.join(' · '), left + pad, y + 4, { width: innerW });
      }

      doc.y = y0 + boxH + 10;
    }

    // ── Pied de page sur toutes les pages ────────────────────────────────────
    const range = doc.bufferedPageRange();
    const stamp = fmtDate(input.generatedAt ?? new Date());
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      // marge basse mise à 0 le temps d'écrire le pied de page : sinon pdfkit ajoute une page par appel text()
      doc.page.margins.bottom = 0;
      const fy = doc.page.height - 38;
      doc.moveTo(left, fy).lineTo(left + width, fy).lineWidth(0.5).strokeColor(LINE).stroke();
      doc.font('Helvetica').fontSize(8).fillColor(MUTED)
        .text(`${input.associationName} — édité le ${stamp}`, left, fy + 6, { width: width - 70, lineBreak: false });
      doc.text(`Page ${i - range.start + 1} / ${range.count}`, left + width - 70, fy + 6, { width: 70, align: 'right', lineBreak: false });
      doc.page.margins.bottom = 56;
    }

    doc.end();
  });
}
