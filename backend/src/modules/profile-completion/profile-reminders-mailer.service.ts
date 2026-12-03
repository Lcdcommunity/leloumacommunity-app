// backend/src/modules/profile-completion/profile-reminders-mailer.service.ts
//
// v1.0 — 🆕 NOUVEAU : e-mail de rappel « complétez votre profil » (bouton d'action + liste des informations manquantes).
//   Fichier neuf et isolé : n'importe ni ne modifie CommunicationsMailerService (qui n'a pas de bouton d'action) ni
//   MailService. Même transport SMTP (SMTP_HOST / PORT / SECURE / USER / PASS, MAIL_FROM) lu via ConfigService.
//   Gabarit : mêmes règles de robustesse que les e-mails de campagne (couleurs en `style` ET `bgcolor`, logo sur
//   pastille blanche). Aucun SMTP configuré ⇒ aucun envoi (retourne false), jamais d'exception.
//
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { buildReminderText, escapeHtml, type MissingField } from './profile-completion-policy';

export interface ReminderBranding {
  name: string;
  logoUrl?: string | null;
  phone?: string | null;
  email?: string | null;
  websiteUrl?: string | null;
}

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const HEADER_BG = '#0F3D2E';
const PAGE_BG = '#EEF1F6';
const CTA_BG = '#1B5E42';

@Injectable()
export class ProfileRemindersMailerService {
  private readonly logger = new Logger(ProfileRemindersMailerService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    return !!this.config.get<string>('SMTP_HOST');
  }

  private getTransporter(): nodemailer.Transporter {
    if (!this.transporter) {
      this.transporter = nodemailer.createTransport({
        host: this.config.get<string>('SMTP_HOST'),
        port: Number(this.config.get<string>('SMTP_PORT')),
        secure: this.config.get<string>('SMTP_SECURE') === 'true',
        auth: { user: this.config.get<string>('SMTP_USER'), pass: this.config.get<string>('SMTP_PASS') },
      });
    }
    return this.transporter;
  }

  private from(associationName: string): string {
    return this.config.get<string>('MAIL_FROM') || `"${associationName.replace(/"/g, '')}" <${this.config.get<string>('SMTP_USER') ?? ''}>`;
  }

  /** Construit le HTML (exposé pour pouvoir le tester / l'aperçu sans SMTP). */
  buildHtml(params: {
    firstName?: string | null;
    association: ReminderBranding;
    missing: MissingField[];
    intervalDays: number;
    url: string;
  }): { subject: string; html: string; text: string } {
    const { association: a, missing, url } = params;
    const t = buildReminderText({ associationName: a.name, firstName: params.firstName, intervalDays: params.intervalDays }, missing);
    const name = escapeHtml(a.name);

    const header = a.logoUrl
      ? `<span style="display:inline-block;background-color:#FFFFFF;border-radius:10px;padding:10px 14px;line-height:0;"><img src="${escapeHtml(a.logoUrl)}" alt="${name}" height="32" style="display:block;height:32px;width:auto;max-width:220px;" /></span>`
      : `<span style="font-family:${FONT};font-size:19px;font-weight:800;color:#FFFFFF;">${name}</span>`;

    const paragraphs = (s: string) =>
      s
        .split(/\n{2,}/)
        .map((p) => `<p style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:1.6;color:#1F2937;">${escapeHtml(p)}</p>`)
        .join('');

    const items = missing
      .map(
        (m) => `
          <tr>
            <td width="28" valign="top" style="padding:8px 0 8px 14px;font-family:${FONT};font-size:16px;color:#C89F3D;">&#9679;</td>
            <td style="padding:8px 14px 8px 4px;font-family:${FONT};font-size:15px;line-height:1.45;color:#111827;">
              <strong>${escapeHtml(m.label)}</strong><br/>
              <span style="font-size:13px;color:#6B7280;">${escapeHtml(m.usage)}</span>
            </td>
          </tr>`,
      )
      .join('');

    const footerLines = [
      a.phone ? escapeHtml(a.phone) : null,
      a.email ? `<a href="mailto:${escapeHtml(a.email)}" style="color:#4B5563;text-decoration:underline;">${escapeHtml(a.email)}</a>` : null,
      a.websiteUrl ? `<a href="${escapeHtml(a.websiteUrl)}" style="color:#4B5563;text-decoration:underline;">${escapeHtml(a.websiteUrl)}</a>` : null,
    ].filter((l): l is string => !!l);

    const safeUrl = escapeHtml(url);
    const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light">
</head>
<body style="margin:0;padding:0;background-color:${PAGE_BG};" bgcolor="${PAGE_BG}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${PAGE_BG};" bgcolor="${PAGE_BG}">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#FFFFFF;border:1px solid #E2E5EC;border-radius:16px;" bgcolor="#FFFFFF">
        <tr><td align="left" style="background-color:${HEADER_BG};padding:24px 32px;border-radius:16px 16px 0 0;" bgcolor="${HEADER_BG}">${header}</td></tr>
        <tr><td style="padding:36px 32px 8px;">
          <h1 style="margin:0 0 22px;font-family:${FONT};font-size:21px;font-weight:800;color:#111827;">${escapeHtml(t.title)}</h1>
          ${paragraphs(t.intro)}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px;background-color:#F8FAF9;border:1px solid #E2E8F0;border-radius:12px;" bgcolor="#F8FAF9">${items}</table>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
            <tr><td align="center" bgcolor="${CTA_BG}" style="background-color:${CTA_BG};border-radius:12px;">
              <a href="${safeUrl}" style="display:inline-block;padding:15px 30px;font-family:${FONT};font-size:16px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:12px;">Compléter mon profil</a>
            </td></tr>
          </table>
          ${paragraphs(t.outro)}
          <p style="margin:0 0 8px;font-family:${FONT};font-size:12px;line-height:1.5;color:#9CA3AF;">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br/><a href="${safeUrl}" style="color:#6B7280;word-break:break-all;">${safeUrl}</a></p>
        </td></tr>
        <tr><td style="padding:8px 32px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" style="background-color:#E5E7EB;font-size:0;line-height:0;" bgcolor="#E5E7EB">&nbsp;</td></tr></table></td></tr>
        <tr><td align="center" style="padding:24px 32px 32px;">
          <div style="font-family:${FONT};font-size:14px;font-weight:800;color:#111827;margin-bottom:8px;">${name}</div>
          ${footerLines.length ? `<div style="font-family:${FONT};font-size:12.5px;line-height:1.9;color:#6B7280;">${footerLines.join('<br/>')}</div>` : ''}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

    const text =
      `${t.intro}\n\n` +
      missing.map((m) => `- ${m.label} : ${m.usage}`).join('\n') +
      `\n\nCompléter mon profil : ${url}\n\n${t.outro}\n\n— ${a.name}`;

    return { subject: t.subject, html, text };
  }

  /** Envoie le rappel. Retourne true si le serveur SMTP a accepté le message. Ne lève jamais d'exception. */
  async sendReminder(params: {
    to: string;
    firstName?: string | null;
    association: ReminderBranding;
    missing: MissingField[];
    intervalDays: number;
    url: string;
  }): Promise<boolean> {
    if (!this.isConfigured()) {
      this.logger.warn('SMTP non configuré : rappel de profil non envoyé.');
      return false;
    }
    try {
      const { subject, html, text } = this.buildHtml(params);
      await this.getTransporter().sendMail({ from: this.from(params.association.name), to: params.to, subject, html, text });
      return true;
    } catch (e) {
      this.logger.error(`Rappel de profil non envoyé à ${params.to} : ${(e as Error).message}`);
      return false;
    }
  }
}
