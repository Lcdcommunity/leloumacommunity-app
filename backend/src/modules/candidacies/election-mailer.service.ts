// backend/src/modules/candidacies/election-mailer.service.ts
//
// v1.0 — 🆕 E-mails des élections : candidature acceptée / refusée, félicitations aux élus, réconfort aux autres.
//   Transport SMTP identique aux autres e-mails. Toute valeur saisie par un utilisateur est échappée.
//
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface ElectionMail {
  to: string;
  subject: string;
  appName: string;
  /** Grand emoji et couleur du bandeau. */
  icon: string;
  color: string;
  title: string;
  paragraphs: string[];
  button?: { label: string; url: string };
}

const escapeHtml = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

@Injectable()
export class ElectionMailerService {
  private readonly logger = new Logger(ElectionMailerService.name);
  private readonly transporter: nodemailer.Transporter;

  constructor(private readonly config: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: this.config.get<string>('SMTP_HOST'),
      port: Number(this.config.get<string>('SMTP_PORT')),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      auth: { user: this.config.get<string>('SMTP_USER'), pass: this.config.get<string>('SMTP_PASS') },
    });
  }

  /** Ne lève jamais : un e-mail en échec ne doit pas annuler une décision déjà enregistrée. */
  async send(mail: ElectionMail): Promise<boolean> {
    const from =
      this.config.get<string>('MAIL_FROM') || `"${mail.appName}" <${this.config.get<string>('SMTP_USER') ?? ''}>`;
    const button = mail.button
      ? `<p style="text-align:center;margin:28px 0 0"><a href="${escapeHtml(mail.button.url)}" style="display:inline-block;background:${mail.color};color:#fff;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:12px">${escapeHtml(mail.button.label)}</a></p>`
      : '';
    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#F3F4F6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#111827">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:18px;overflow:hidden">
<div style="background:${mail.color};color:#fff;text-align:center;padding:32px 24px">
<div style="font-size:48px;line-height:1">${mail.icon}</div>
<h1 style="margin:14px 0 0;font-size:22px">${escapeHtml(mail.title)}</h1></div>
<div style="padding:24px;font-size:16px;line-height:1.65;color:#374151">${mail.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}${button}
<p style="margin-top:28px;color:#9CA3AF;font-size:13px;text-align:center">${escapeHtml(mail.appName)}</p></div></div></body></html>`;

    try {
      await this.transporter.sendMail({ from, to: mail.to, subject: mail.subject, html });
      return true;
    } catch (error) {
      this.logger.error(`Échec e-mail élection -> ${mail.to} : ${(error as Error).message}`);
      return false;
    }
  }
}
