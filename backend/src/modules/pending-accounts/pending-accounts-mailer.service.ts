// backend/src/modules/pending-accounts/pending-accounts-mailer.service.ts
//
// v1.0 — 🆕 NOUVEAU : envoi SMTP du rappel (mêmes variables SMTP_* / MAIL_FROM que les autres e-mails).
//   SMTP absent ou en erreur ⇒ retourne false, jamais d'exception.
//
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class PendingAccountsMailerService {
  private readonly logger = new Logger(PendingAccountsMailerService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    return !!this.config.get<string>('SMTP_HOST');
  }

  async send(params: { to: string; fromName: string; subject: string; html: string; text: string }): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      this.transporter ??= nodemailer.createTransport({
        host: this.config.get<string>('SMTP_HOST'),
        port: Number(this.config.get<string>('SMTP_PORT')),
        secure: this.config.get<string>('SMTP_SECURE') === 'true',
        auth: { user: this.config.get<string>('SMTP_USER'), pass: this.config.get<string>('SMTP_PASS') },
      });
      const from =
        this.config.get<string>('MAIL_FROM') ||
        `"${params.fromName.replace(/"/g, '')}" <${this.config.get<string>('SMTP_USER') ?? ''}>`;
      await this.transporter.sendMail({ from, to: params.to, subject: params.subject, html: params.html, text: params.text });
      return true;
    } catch (e) {
      this.logger.error(`Rappel non envoyé à ${params.to} : ${(e as Error).message}`);
      return false;
    }
  }
}
