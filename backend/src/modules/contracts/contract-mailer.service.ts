// backend/src/modules/contracts/contract-mailer.service.ts
//
// v1.0 — 🆕 NOUVEAU : e-mails du contrat Grand Chef ⇄ association (même SMTP que le reste de l'appli).
//   1. sendWelcomeWithContract : UN SEUL message à la création de l'association — identifiant,
//      lien pour choisir son mot de passe, lien de connexion, résumé du contrat, bouton
//      « Lire et signer le contrat » et PDF joint.
//   2. sendContractLink       : renvoi du contrat (nouveau lien) depuis la console Grand Chef.
//   3. sendSigningCode        : code de signature à 4 chiffres.
//   4. sendSignedConfirmation : contrat signé + certificat (PDF joint) au gérant et au Prestataire.
//   Toutes les valeurs dynamiques sont échappées (HTML) avant insertion.
//
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface ContractMailSummaryRow {
  label: string;
  value: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Injectable()
export class ContractMailerService {
  private readonly logger = new Logger(ContractMailerService.name);
  private readonly transporter: nodemailer.Transporter;

  constructor(private readonly config: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: this.config.get<string>('SMTP_HOST'),
      port: Number(this.config.get<string>('SMTP_PORT')),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      auth: {
        user: this.config.get<string>('SMTP_USER'),
        pass: this.config.get<string>('SMTP_PASS'),
      },
    });
  }

  private mailFrom(appName: string, label: string): string {
    const smtpUser = this.config.get<string>('SMTP_USER') ?? '';
    return this.config.get<string>('MAIL_FROM') || `"${label} ${appName}" <${smtpUser}>`;
  }

  private shell(appName: string, heading: string, inner: string, preheader: string): string {
    const e = escapeHtml;
    return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background-color:#F3F4F6;color:#111827;-webkit-font-smoothing:antialiased;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(preheader)}</span>
<table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color:#F3F4F6;padding:32px 16px;">
<tr><td align="center">
<table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color:#FFFFFF;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.06);max-width:620px;width:100%;">
<tr><td style="background:#1448C8;padding:28px 32px;">
<div style="color:#DBEAFE;font-size:12px;letter-spacing:.08em;text-transform:uppercase;font-weight:600;">${e(appName)}</div>
<h1 style="margin:6px 0 0;font-size:22px;line-height:1.25;font-weight:700;color:#FFFFFF;">${e(heading)}</h1>
</td></tr>
<tr><td style="padding:28px 32px 8px;">${inner}</td></tr>
<tr><td style="padding:20px 32px 28px;background-color:#F8FAFC;border-top:1px solid #E5E7EB;">
<p style="margin:0;font-size:12px;line-height:1.5;color:#6B7280;text-align:center;">Message automatique — merci de ne pas y répondre directement.<br/>&copy; ${new Date().getFullYear()} ${e(appName)}. Tous droits réservés.</p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
  }

  private button(url: string, label: string, color = '#2563EB'): string {
    return `<table border="0" cellspacing="0" cellpadding="0" style="margin:6px auto 4px;"><tr><td align="center" style="border-radius:12px;background:${color};">
<a href="${escapeHtml(url)}" style="display:inline-block;padding:15px 28px;font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:12px;">${escapeHtml(label)}</a>
</td></tr></table>`;
  }

  private summaryTable(rows: ContractMailSummaryRow[]): string {
    const body = rows
      .map(
        (r) => `<tr>
<td style="padding:8px 12px;font-size:13px;color:#6B7280;border-bottom:1px solid #E5E7EB;width:42%;vertical-align:top;">${escapeHtml(r.label)}</td>
<td style="padding:8px 12px;font-size:14px;color:#111827;font-weight:600;border-bottom:1px solid #E5E7EB;vertical-align:top;">${escapeHtml(r.value)}</td></tr>`,
      )
      .join('');
    return `<table width="100%" border="0" cellspacing="0" cellpadding="0" style="background:#F8FAFC;border:1px solid #E5E7EB;border-radius:12px;margin:12px 0 4px;">${body}</table>`;
  }

  private section(title: string, content: string): string {
    return `<div style="margin:22px 0 0;"><div style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#1448C8;margin-bottom:8px;">${escapeHtml(title)}</div>${content}</div>`;
  }

  /** E-mail unique : accès (identifiant + mot de passe + lien de connexion) + contrat à signer. */
  async sendWelcomeWithContract(params: {
    to: string;
    firstName: string;
    associationName: string;
    appName: string;
    loginUrl: string;
    setPasswordUrl: string;
    contractUrl: string;
    reference: string;
    deadlineDays: number;
    summary: ContractMailSummaryRow[];
    pdf: Buffer;
  }): Promise<void> {
    const e = escapeHtml;
    const inner = `
<p style="margin:0 0 12px;font-size:16px;line-height:1.6;color:#374151;">Bonjour ${e(params.firstName)},</p>
<p style="margin:0 0 4px;font-size:15px;line-height:1.6;color:#4B5563;">L'espace de <strong>${e(params.associationName)}</strong> est déployé et vous en êtes l'administrateur principal. Ce message regroupe <strong>vos accès</strong> et <strong>votre contrat à signer</strong>.</p>
${this.section('1 · Vos accès', `
<table width="100%" border="0" cellspacing="0" cellpadding="0" style="background:#F8FAFC;border:1px solid #E5E7EB;border-radius:12px;">
<tr><td style="padding:12px 14px;font-size:13px;color:#6B7280;">Identifiant de connexion</td><td style="padding:12px 14px;font-size:15px;font-weight:700;color:#111827;word-break:break-all;">${e(params.to)}</td></tr>
<tr><td style="padding:0 14px 12px;font-size:13px;color:#6B7280;">Mot de passe</td><td style="padding:0 14px 12px;font-size:14px;color:#111827;">à définir par vous-même (lien sécurisé ci-dessous, valable 7 jours)</td></tr>
</table>
<div style="padding:14px 0 2px;">${this.button(params.setPasswordUrl, 'Définir mon mot de passe')}</div>
<p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:#6B7280;text-align:center;">Puis connectez-vous ici : <a href="${e(params.loginUrl)}" style="color:#2563EB;word-break:break-all;">${e(params.loginUrl)}</a></p>
<p style="margin:10px 0 0;font-size:12px;line-height:1.5;color:#9CA3AF;">Pour votre sécurité, aucun mot de passe n'est jamais envoyé par e-mail : vous choisissez le vôtre.</p>`)}
${this.section('2 · Votre contrat à signer', `
<p style="margin:0 0 4px;font-size:14px;line-height:1.6;color:#4B5563;">Le contrat entre ${e(params.associationName)} et la plateforme (réf. <strong>${e(params.reference)}</strong>) est joint en PDF. Lisez-le, puis signez-le en ligne : cliquez sur « Signer le contrat », demandez le <strong>code à 4 chiffres</strong> qui vous sera envoyé par e-mail, et saisissez-le.</p>
${this.summaryTable(params.summary)}
<div style="padding:14px 0 2px;">${this.button(params.contractUrl, 'Lire et signer le contrat', '#047857')}</div>
<p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:#6B7280;text-align:center;">Lien personnel — ne le transférez pas :<br/><a href="${e(params.contractUrl)}" style="color:#047857;word-break:break-all;">${e(params.contractUrl)}</a></p>
<p style="margin:10px 0 0;font-size:12px;line-height:1.5;color:#9CA3AF;">Merci de signer sous ${params.deadlineDays} jour(s). Passé ce délai, l'accès à l'espace peut être suspendu jusqu'à signature.</p>`)}`;
    await this.send({
      from: this.mailFrom(params.appName, 'Bienvenue'),
      to: params.to,
      subject: `Bienvenue sur ${params.associationName} — vos accès et votre contrat à signer`,
      html: this.shell(params.appName, `Bienvenue ${params.firstName} !`, inner, 'Vos accès et votre contrat à signer, dans un seul message.'),
      attachments: [{ filename: `Contrat-${params.reference}.pdf`, content: params.pdf, contentType: 'application/pdf' }],
    }, `bienvenue+contrat -> ${params.to}`);
  }

  /** Renvoi du contrat seul (nouveau lien personnel). */
  async sendContractLink(params: {
    to: string;
    firstName: string;
    associationName: string;
    appName: string;
    contractUrl: string;
    reference: string;
    deadlineDays: number;
    summary: ContractMailSummaryRow[];
    pdf: Buffer;
  }): Promise<void> {
    const e = escapeHtml;
    const inner = `
<p style="margin:0 0 12px;font-size:16px;line-height:1.6;color:#374151;">Bonjour ${e(params.firstName)},</p>
<p style="margin:0 0 4px;font-size:15px;line-height:1.6;color:#4B5563;">Le contrat de <strong>${e(params.associationName)}</strong> (réf. <strong>${e(params.reference)}</strong>) est prêt à être signé. Il est joint en PDF. Pour le signer : cliquez sur le bouton, demandez le <strong>code à 4 chiffres</strong> envoyé par e-mail, puis saisissez-le.</p>
${this.summaryTable(params.summary)}
<div style="padding:14px 0 2px;">${this.button(params.contractUrl, 'Lire et signer le contrat', '#047857')}</div>
<p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:#6B7280;text-align:center;">Lien personnel — il remplace tout lien précédent :<br/><a href="${e(params.contractUrl)}" style="color:#047857;word-break:break-all;">${e(params.contractUrl)}</a></p>
<p style="margin:10px 0 0;font-size:12px;line-height:1.5;color:#9CA3AF;">Merci de signer sous ${params.deadlineDays} jour(s).</p>`;
    await this.send({
      from: this.mailFrom(params.appName, 'Contrat'),
      to: params.to,
      subject: `Contrat à signer — ${params.associationName} (${params.reference})`,
      html: this.shell(params.appName, 'Votre contrat est prêt à être signé', inner, `Contrat ${params.reference} à signer en ligne.`),
      attachments: [{ filename: `Contrat-${params.reference}.pdf`, content: params.pdf, contentType: 'application/pdf' }],
    }, `contrat -> ${params.to}`);
  }

  async sendSigningCode(params: {
    to: string;
    firstName: string;
    appName: string;
    code: string;
    minutes: number;
    reference: string;
  }): Promise<void> {
    const e = escapeHtml;
    const digits = params.code
      .split('')
      .map((d) => `<td style="width:52px;height:64px;text-align:center;font-size:34px;font-weight:800;color:#1448C8;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:12px;">${e(d)}</td><td style="width:8px;"></td>`)
      .join('');
    const inner = `
<p style="margin:0 0 12px;font-size:16px;line-height:1.6;color:#374151;">Bonjour ${e(params.firstName)},</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4B5563;">Voici votre code pour signer le contrat <strong>${e(params.reference)}</strong> :</p>
<table border="0" cellspacing="0" cellpadding="0" style="margin:0 auto 18px;"><tr>${digits}</tr></table>
<p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#4B5563;text-align:center;">Ce code est valable <strong>${params.minutes} minutes</strong> et ne fonctionne qu'une fois.</p>
<p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#B45309;text-align:center;background:#FFFBEB;border:1px solid #FCD34D;border-radius:10px;padding:10px 12px;">Ne communiquez ce code à personne. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : le contrat ne sera pas signé.</p>`;
    await this.send({
      from: this.mailFrom(params.appName, 'Sécurité'),
      to: params.to,
      subject: `Votre code de signature : ${params.code}`,
      html: this.shell(params.appName, 'Code de signature du contrat', inner, `Votre code : ${params.code}`),
    }, `code signature -> ${params.to}`);
  }

  async sendSignedConfirmation(params: {
    to: string[];
    firstName: string;
    associationName: string;
    appName: string;
    reference: string;
    signedAtText: string;
    signedName: string;
    documentHash: string;
    pdf: Buffer;
  }): Promise<void> {
    const e = escapeHtml;
    const inner = `
<p style="margin:0 0 12px;font-size:16px;line-height:1.6;color:#374151;">Bonjour,</p>
<p style="margin:0 0 4px;font-size:15px;line-height:1.6;color:#4B5563;">Le contrat <strong>${e(params.reference)}</strong> de <strong>${e(params.associationName)}</strong> a été <strong style="color:#047857;">signé électroniquement</strong>. L'exemplaire signé, avec son certificat de signature, est joint à ce message : conservez-le.</p>
${this.summaryTable([
      { label: 'Signataire', value: params.signedName },
      { label: 'Date de signature', value: params.signedAtText },
      { label: 'Empreinte SHA-256', value: params.documentHash.slice(0, 32) + '…' },
    ])}
<p style="margin:14px 0 0;font-size:12px;line-height:1.5;color:#9CA3AF;">Cet e-mail et le PDF joint constituent votre exemplaire du contrat.</p>`;
    await this.send({
      from: this.mailFrom(params.appName, 'Contrat'),
      to: params.to,
      subject: `Contrat signé — ${params.associationName} (${params.reference})`,
      html: this.shell(params.appName, 'Contrat signé ✔', inner, `Contrat ${params.reference} signé.`),
      attachments: [{ filename: `Contrat-signe-${params.reference}.pdf`, content: params.pdf, contentType: 'application/pdf' }],
    }, `contrat signé -> ${params.to.join(',')}`);
  }

  private async send(options: nodemailer.SendMailOptions, label: string): Promise<void> {
    try {
      await this.transporter.sendMail(options);
    } catch (error: unknown) {
      this.logger.error(`❌ Échec envoi e-mail (${label})`, error);
      throw error;
    }
  }
}
