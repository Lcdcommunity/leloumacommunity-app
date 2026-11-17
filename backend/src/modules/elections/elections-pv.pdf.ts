// backend/src/modules/elections/elections-pv.pdf.ts
//
// v1.0 — 🆕 NOUVEAU : procès-verbal de scrutin (PDF A4, pdfkit — déjà utilisé ailleurs, aucune nouvelle
//   dépendance). Contenu : association, scrutin, dates, règles (vote blanc, quorum, condition d'électeur),
//   puis pour chaque poste : participation, quorum, classement des candidats (voix, % des suffrages exprimés),
//   votes blancs, résultat (élu(e) / égalité / aucun suffrage) et zone de signatures. Aucun votant n'y figure
//   (il n'existe plus de lien entre un votant et son bulletin). Police Helvetica (WinAnsi) : accents français OK.
//   Le résultat n'est déclaré « définitif » que pour un scrutin clôturé ou archivé ; sinon « provisoire ».
//
import type { PositionResultDto } from './elections.service';

export interface ElectionPvInput {
  associationName: string;
  title: string;
  description?: string | null;
  status: string;
  startsAt?: Date | null;
  endsAt?: Date | null;
  blankVoteEnabled: boolean;
  quorumPercent?: number | null;
  maxLateMonths?: number | null;
  positions: PositionResultDto[];
  generatedAt?: Date;
}

const INK = '#111827';
const MUTED = '#6B7280';
const LINE = '#D1D5DB';
const SOFT = '#F3F4F6';
const BRAND = '#166534';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit');

function fmtDateTime(v: Date | null | undefined): string {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

function pct(n: number): string {
  return `${(Math.round(n * 10) / 10).toFixed(1).replace('.', ',')} %`;
}

function statusLabel(s: string): string {
  return s === 'CLOSED' ? 'Clôturé' : s === 'ARCHIVED' ? 'Archivé' : s === 'OPEN' ? 'En cours' : 'Brouillon';
}

export function renderElectionPv(input: ElectionPvInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true, info: { Title: `PV - ${input.title}` } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = 50;
    const width = doc.page.width - 100;
    const final = input.status === 'CLOSED' || input.status === 'ARCHIVED';
    const ensure = (h: number) => {
      if (doc.y + h > doc.page.height - 80) doc.addPage();
    };

    // ── En-tête ──
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(10).text(input.associationName.toUpperCase(), left, 50, { width });
    doc.moveDown(0.3);
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(20).text('Procès-verbal de scrutin', { width });
    doc.moveDown(0.2);
    doc.font('Helvetica-Bold').fontSize(14).text(input.title, { width });
    if (input.description) {
      doc.moveDown(0.2);
      doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(input.description, { width });
    }
    doc.moveDown(0.6);

    // ── Cadre d'information ──
    const infoLines: Array<[string, string]> = [
      ['Statut', `${statusLabel(input.status)}${final ? '' : ' (résultats provisoires)'}`],
      ['Ouverture prévue', fmtDateTime(input.startsAt)],
      ['Clôture prévue', fmtDateTime(input.endsAt)],
      ['Vote blanc', input.blankVoteEnabled ? 'Autorisé' : 'Non autorisé'],
      ['Quorum', input.quorumPercent ? `${input.quorumPercent} % de participation` : 'Aucun'],
      [
        "Condition d'électeur",
        input.maxLateMonths === null || input.maxLateMonths === undefined
          ? 'Aucune'
          : input.maxLateMonths === 0
            ? 'À jour de cotisation'
            : `Retard de cotisation de ${input.maxLateMonths} mois au plus`,
      ],
    ];
    const boxTop = doc.y;
    const boxH = infoLines.length * 16 + 16;
    doc.roundedRect(left, boxTop, width, boxH, 6).fillAndStroke(SOFT, LINE);
    let y = boxTop + 8;
    for (const [k, v] of infoLines) {
      doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(k, left + 12, y, { width: 150 });
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(9).text(v, left + 170, y, { width: width - 182 });
      y += 16;
    }
    doc.y = boxTop + boxH + 14;
    doc.x = left;

    // ── Postes ──
    input.positions.forEach((p, idx) => {
      ensure(150 + p.results.length * 18);
      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(12).text(`${idx + 1}. ${p.title}`, left, doc.y, { width });
      doc.moveDown(0.3);

      doc.fillColor(INK).font('Helvetica').fontSize(9.5);
      doc.text(
        `Participation : ${p.participation.voted} votant(s) sur ${p.participation.electorate} inscrit(s) — ${pct(p.participation.percentage)}`,
        left, doc.y, { width },
      );
      if (p.quorum.requiredPercent !== null) {
        doc.text(
          `Quorum (${p.quorum.requiredPercent} %) : ${p.quorum.reached ? 'atteint' : 'NON atteint'}`,
          left, doc.y, { width },
        );
      }
      doc.text(
        `Bulletins déposés : ${p.totalVotes} — suffrages exprimés : ${p.validVotes} — votes blancs : ${p.blankVotes}`,
        left, doc.y, { width },
      );
      doc.moveDown(0.4);

      // Entête du classement
      const colRank = left;
      const colName = left + 36;
      const colVotes = left + width - 150;
      const colPct = left + width - 70;
      const headY = doc.y;
      doc.rect(left, headY - 2, width, 16).fill(SOFT);
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8.5);
      doc.text('Rang', colRank + 4, headY + 1, { width: 30 });
      doc.text('Candidat', colName, headY + 1, { width: colVotes - colName - 10 });
      doc.text('Voix', colVotes, headY + 1, { width: 60, align: 'right' });
      doc.text('% exprimés', colPct, headY + 1, { width: 70, align: 'right' });
      doc.y = headY + 18;

      if (p.results.length === 0) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(9).text('Aucun candidat.', left + 4, doc.y, { width });
        doc.moveDown(0.5);
      }
      for (const r of p.results) {
        ensure(20);
        const rowY = doc.y;
        doc.fillColor(INK).font(r.isLeader ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5);
        doc.text(String(r.rank), colRank + 4, rowY, { width: 30 });
        doc.text(r.name, colName, rowY, { width: colVotes - colName - 10 });
        doc.text(String(r.votes), colVotes, rowY, { width: 60, align: 'right' });
        doc.text(pct(r.percentage), colPct, rowY, { width: 70, align: 'right' });
        doc.moveTo(left, rowY + 14).lineTo(left + width, rowY + 14).strokeColor(LINE).lineWidth(0.5).stroke();
        doc.y = rowY + 17;
      }
      if (p.blankVotes > 0 || p.blankVoteEnabled) {
        const rowY = doc.y;
        doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(9.5);
        doc.text('—', colRank + 4, rowY, { width: 30 });
        doc.text('Votes blancs', colName, rowY, { width: colVotes - colName - 10 });
        doc.text(String(p.blankVotes), colVotes, rowY, { width: 60, align: 'right' });
        doc.y = rowY + 17;
      }

      // Conclusion
      doc.moveDown(0.2);
      ensure(40);
      const winner = p.results.find((r) => r.candidateId === p.leaderCandidateId);
      let conclusion: string;
      if (p.validVotes === 0) conclusion = 'Aucun suffrage exprimé.';
      else if (p.tie) conclusion = 'ÉGALITÉ des voix en tête : un départage est nécessaire.';
      else if (p.quorum.reached === false) conclusion = `Quorum non atteint : ${winner ? `${winner.name} est en tête` : 'résultat'} mais le scrutin n'est pas valide pour ce poste.`;
      else if (winner) conclusion = final ? `Candidat(e) élu(e) : ${winner.name}` : `Candidat(e) en tête (provisoire) : ${winner.name}`;
      else conclusion = '—';
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(10).text(conclusion, left, doc.y, { width });
      doc.moveDown(1);
    });

    // ── Signatures ──
    ensure(120);
    doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(
      'Le présent procès-verbal est établi à partir des résultats enregistrés par la plateforme. Les bulletins sont anonymes : ' +
        "aucun lien n'existe entre un votant et son vote.",
      left, doc.y, { width },
    );
    doc.moveDown(2);
    const sigY = doc.y;
    const colW = (width - 20) / 2;
    ['Le Président', 'Le Scrutateur'].forEach((label, i) => {
      const x = left + i * (colW + 20);
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(10).text(label, x, sigY, { width: colW });
      doc.moveTo(x, sigY + 60).lineTo(x + colW, sigY + 60).strokeColor(INK).lineWidth(0.7).stroke();
      doc.fillColor(MUTED).font('Helvetica').fontSize(8).text('Nom, date et signature', x, sigY + 64, { width: colW });
    });

    // ── Pied de page sur chaque page (marge basse neutralisée : sinon pdfkit ajoute des pages) ──
    const gen = input.generatedAt ?? new Date();
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(
        `${input.associationName} — PV « ${input.title} » — édité le ${fmtDateTime(gen)} — page ${i + 1}/${range.count}`,
        left, doc.page.height - 35, { width, align: 'center', lineBreak: false },
      );
      doc.page.margins.bottom = savedBottom;
    }
    doc.end();
  });
}
