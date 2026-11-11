// backend/src/common/services/mail.service.ts
//
// v1.3 — 🌍 LANGUES : sendEventInvitation() et sendEventNotice() acceptent un
//   paramètre facultatif `language` (fr · en · pt · ff — UserPreference.language
//   du destinataire) et écrivent objet, texte, date et fuseau dans cette langue
//   (textes : common/i18n/event-mail-texts.ts). Sans `language` ou langue
//   inconnue : français, rendu strictement identique à v1.2 — sauf l'article
//   des rappels (« la assemblée générale » → « l'assemblée générale »).
//   Les autres emails (invitation d'admin, bienvenue super-admin) sont inchangés.
//
// v1.2 — 🆕 sendEventInvitation() joint désormais un fichier calendrier (.ics,
//   paramètre optionnel `icsContent`, heures en UTC → converties par l'agenda du
//   membre dans son fuseau). Nouvelle méthode sendEventNotice() : emails
//   « événement modifié » (horaire / lieu) et « rappel » (24 h, 1 h avant), avec
//   l'heure dans le fuseau du destinataire et le même .ics. Les textes saisis
//   par les admins y sont échappés (HTML). Emails existants inchangés.
//
// v1.1 — 🔥 CORRIGÉ (horaires des emails d'événements) : formatEventDateTime()
//   utilisait toLocaleTimeString() sans fuseau, donc le fuseau du SERVEUR
//   (UTC chez l'hébergeur) : l'email affichait une autre heure que l'appli
//   (qui affiche l'heure locale de l'appareil du membre). L'heure est
//   désormais formatée dans le fuseau du DESTINATAIRE (nouveau paramètre
//   `timeZone` de sendEventInvitation, déduit de sa position par
//   resolveUserTimezone) et accompagnée de « (heure de Conakry, UTC) » pour
//   lever toute ambiguïté. Sans `timeZone`, repli déterministe sur
//   Europe/Paris (plus jamais le fuseau du serveur). Aucun autre email modifié.
//
import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { DEFAULT_TIMEZONE, formatDateTimeInZone } from '../utils/timezone.util';
import { eventMailTexts, intlLocaleFor, normalizeMailLang, type EventTypeKey } from '../i18n/event-mail-texts';

type SendAdminInvitationParams = {
  to: string;
  firstName: string;
  lastName: string;
  antennaName: string;
  temporaryPassword: string;
  associationTitle?: string;
  logoUrl?: string;
  associationDomain?: string | null; // 🔥 AJOUT
};

type SendSuperAdminWelcomeParams = {
  to: string;
  firstName: string;
  lastName: string;
  associationName: string;
  temporaryPassword: string;
  logoUrl?: string;
  associationDomain?: string | null; // 🔥 AJOUT (cohérence, probablement plus appelé depuis system-admin.service.ts qui utilise désormais AuthMailerService)
};

// 🔥 AJOUT : email d'invitation à un événement (convocation)
type SendEventInvitationParams = {
  to: string;
  firstName: string;
  lastName: string;
  associationName: string; // nom dynamique de l'association concernée (multi-tenant)
  eventTitle: string;
  eventType: string; // enum EventType côté Prisma, passé en string pour ne pas coupler ce service au client Prisma
  eventDescription?: string | null;
  startsAt: Date | string;
  timeZone?: string | null; // fuseau IANA du destinataire (ex. "Africa/Conakry") ; repli Europe/Paris
  isOnline: boolean;
  meetingLink?: string | null;
  locationText?: string | null;
  logoUrl?: string | null;
  associationDomain?: string | null;
  icsContent?: string | null; // fichier calendrier (.ics) joint à l'email
  language?: string | null; // 🌍 langue du destinataire (fr · en · pt · ff) ; défaut fr
};

// 🆕 email « événement modifié » / « rappel »
type SendEventNoticeParams = {
  to: string;
  firstName: string;
  lastName: string;
  associationName: string;
  eventTitle: string;
  eventType: string;
  kind: 'update' | 'reminder';
  reminderLabel?: string; // ex. « dans 24 h » (kind = reminder)
  startsAt: Date | string;
  previousStartsAt?: Date | string | null; // ancienne date (kind = update, si l'horaire a changé)
  timeZone?: string | null;
  isOnline: boolean;
  meetingLink?: string | null;
  locationText?: string | null;
  logoUrl?: string | null;
  associationDomain?: string | null;
  icsContent?: string | null;
  language?: string | null; // 🌍 langue du destinataire (fr · en · pt · ff) ; défaut fr
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  private getTransporter(): nodemailer.Transporter | null {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT || 587);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (!host || !user || !pass) {
      return null;
    }

    return nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: {
        user,
        pass,
      },
    });
  }

  private getFromAddress(): string {
    return process.env.MAIL_FROM || process.env.SMTP_FROM || 'no-reply@localhost.local';
  }

  private normalizeUrl(url: string): string {
    return url.replace(/\/+$/, '');
  }

  private getFrontendBaseUrl(): string {
    const raw = process.env.FRONTEND_URL || process.env.APP_URL;

    if (raw && raw.trim().length > 0) {
      return this.normalizeUrl(raw.trim());
    }

    if (process.env.NODE_ENV !== 'production') {
      return 'http://localhost:3000';
    }

    throw new Error(
      'Configuration manquante : FRONTEND_URL ou APP_URL est requis en production.',
    );
  }

  // 🔥 CORRECTION : accepte désormais le domaine propre de l'association —
  // sans ça, "Se connecter" pointait toujours vers dkmoney.store (console
  // Grand Chef) au lieu du site de l'association concernée, quel que soit
  // le domaine réellement configuré pour elle.
  private getLoginUrl(associationDomain?: string | null): string {
    if (associationDomain) {
      return `https://${associationDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '')}/login`;
    }
    return `${this.getFrontendBaseUrl()}/login`;
  }

  // 🔥 CORRIGÉ : formatage de date/heure en français DANS LE FUSEAU DU DESTINATAIRE
  // (et non celui du serveur), avec rappel du fuseau dans le libellé.
  private formatEventDateTime(date: Date | string, timeZone?: string | null, language?: string | null): string {
    const lang = normalizeMailLang(language);
    const T = eventMailTexts(lang);
    return formatDateTimeInZone(date, timeZone || DEFAULT_TIMEZONE, {
      withZoneLabel: true,
      locale: intlLocaleFor(lang),
      joiner: T.dateJoiner,
      zoneLabel: T.zoneLabel,
    });
  }

  // 🔥 AJOUT : construit la formule d'introduction avec le bon article selon
  // le type d'événement ("à une réunion", "à une assemblée générale", "à une
  // collecte de fonds", "à un événement"). Le titre n'est ajouté entre
  // guillemets que s'il apporte une information en plus du type — sinon
  // "vous convie à une réunion : « Réunion »" sonnerait redondant.
  private buildEventIntroPhrase(eventType: string, eventTitle: string, language?: string | null): string {
    const T = eventMailTexts(language);
    const key: EventTypeKey = (eventType in T.typeLabel ? eventType : 'OTHER') as EventTypeKey;
    const baseLabel = T.typeLabel[key];
    const article = T.typeArticle[key];
    const normalizedTitle = eventTitle.trim().toLowerCase();

    if (normalizedTitle === baseLabel.toLowerCase()) {
      return `${article} ${baseLabel}`;
    }
    return `${article} ${baseLabel}${T.colon} ${T.quotes[0]}${eventTitle}${T.quotes[1]}`;
  }

  // 🔥 AJOUT : rendu de l'ordre du jour. Si le texte saisi contient plusieurs
  // lignes (un sujet par ligne dans le formulaire), chacune devient un point
  // de liste distinct — sans ça, le HTML écrase les retours à la ligne et
  // colle tous les sujets ensemble dans un même paragraphe.
  private formatAgendaHtml(description?: string | null, language?: string | null): string {
    const { agenda: label, colon } = eventMailTexts(language);
    if (!description || !description.trim()) return '';
    const lines = description.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

    if (lines.length <= 1) {
      return `<p style="margin:0 0 14px 0;"><strong>${label}${colon}</strong> ${description.trim()}</p>`;
    }

    const items = lines.map(l => `<li style="margin-bottom:4px;">${l}</li>`).join('');
    return `<p style="margin:0 0 8px 0;"><strong>${label}${colon}</strong></p><ul style="margin:0 0 14px 0;padding-left:20px;">${items}</ul>`;
  }

  private formatAgendaText(description?: string | null, language?: string | null): string {
    const { agenda: label, colon } = eventMailTexts(language);
    if (!description || !description.trim()) return '';
    const lines = description.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

    if (lines.length <= 1) {
      return `${label}${colon} ${description.trim()}`;
    }

    return [`${label}${colon}`, ...lines.map(l => `- ${l}`)].join('\n');
  }

  async sendAntennaAdminInvitation(
    params: SendAdminInvitationParams,
  ): Promise<void> {
    const transporter = this.getTransporter();

    if (!transporter) {
      this.logger.warn(
        `SMTP non configuré. Email non envoyé à ${params.to}, mais le compte a bien été créé.`,
      );
      return;
    }

    const subject = `Invitation administrateur - ${params.antennaName}`;
    const loginUrl = this.getLoginUrl(params.associationDomain);

    const titleLine = params.associationTitle
      ? `<p style="margin:0 0 10px 0;"><strong>Fonction :</strong> ${params.associationTitle}</p>`
      : '';

    const logoHtml = params.logoUrl
      ? `<div style="text-align:center; margin-bottom: 24px;">
           <img src="${params.logoUrl}" alt="Logo" style="max-height: 80px; width: auto; border-radius: 8px;" />
         </div>`
      : '';

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;padding:24px;background:#ffffff;color:#111827; border: 1px solid #E5E7EB; border-radius: 12px;">
        ${logoHtml}
        <h2 style="margin:0 0 16px 0;color:#1D4ED8;">Bienvenue ${params.firstName} ${params.lastName}</h2>
        <p style="margin:0 0 14px 0;">Votre compte administrateur d'antenne a été créé.</p>
        <p style="margin:0 0 10px 0;"><strong>Antenne :</strong> ${params.antennaName}</p>
        ${titleLine}
        <p style="margin:0 0 10px 0;"><strong>Adresse email :</strong> ${params.to}</p>
        <p style="margin:0 0 10px 0;"><strong>Mot de passe provisoire :</strong> ${params.temporaryPassword}</p>
        <p style="margin:18px 0 0 0;">Connectez-vous ici :</p>
        <p style="margin:8px 0 20px 0;">
          <a href="${loginUrl}" style="display:inline-block;background:#1D4ED8;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px; font-weight: bold;">
            Se connecter
          </a>
        </p>
        <p style="margin:0;color:#B91C1C;font-size:14px;"><strong>Important :</strong> changez ce mot de passe dès votre première connexion.</p>
      </div>
    `;

    const text = [
      `Bonjour ${params.firstName} ${params.lastName},`,
      '',
      'Votre compte administrateur d\'antenne a été créé.',
      `Antenne : ${params.antennaName}`,
      params.associationTitle ? `Fonction : ${params.associationTitle}` : '',
      `Adresse email : ${params.to}`,
      `Mot de passe provisoire : ${params.temporaryPassword}`,
      '',
      `Connexion : ${loginUrl}`,
      '',
      'Important : changez ce mot de passe dès votre première connexion.',
    ]
      .filter(Boolean)
      .join('\n');

    await transporter.sendMail({
      from: this.getFromAddress(),
      to: params.to,
      subject,
      text,
      html,
    });
  }

  async sendSuperAdminWelcome(
    params: SendSuperAdminWelcomeParams,
  ): Promise<void> {
    const transporter = this.getTransporter();

    if (!transporter) {
      this.logger.warn(
        `SMTP non configuré. Email non envoyé à ${params.to}, mais l'association et le compte ont bien été créés.`,
      );
      return;
    }

    const subject = `Bienvenue sur AssoGlobal — vos identifiants de connexion`;
    const loginUrl = this.getLoginUrl(params.associationDomain);

    const logoHtml = params.logoUrl
      ? `<div style="text-align:center; margin-bottom: 24px;">
           <img src="${params.logoUrl}" alt="Logo ${params.associationName}" style="max-height: 80px; width: auto; border-radius: 8px;" />
         </div>`
      : '';

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;padding:32px;background:#ffffff;color:#111827; border: 1px solid #E5E7EB; border-radius: 12px; box-shadow: 0 4px 6px rgba(0,0,0,0.05);">
        ${logoHtml}
        <h2 style="margin:0 0 16px 0;color:#7C3AED;text-align:center;">Bienvenue ${params.firstName} ${params.lastName} !</h2>
        <p style="margin:0 0 14px 0;font-size:16px;text-align:center;">
          Vous avez été désigné(e) administrateur(rice) général(e) de <strong>${params.associationName}</strong>.
          Nous sommes ravis de vous accompagner dans cette mission et vous souhaitons plein succès à la tête de votre association.
        </p>
        <div style="background-color: #F3F4F6; padding: 16px; border-radius: 8px; margin-bottom: 20px;">
          <p style="margin:0 0 10px 0;font-size:15px;"><strong>Adresse email :</strong> ${params.to}</p>
          <p style="margin:0;font-size:15px;"><strong>Mot de passe provisoire :</strong> ${params.temporaryPassword}</p>
        </div>
        <p style="margin:0 0 18px 0;font-size:14px;color:#4B5563;text-align:center;">
          Pour des raisons de sécurité, nous vous recommandons de modifier ce mot de passe dès votre première connexion.
        </p>
        <p style="margin:0;text-align:center;">
          <a href="${loginUrl}" style="display:inline-block;background:#7C3AED;color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:bold;font-size:16px;">
            Accéder à mon espace
          </a>
        </p>
      </div>
    `;

    const text = [
      `Bonjour ${params.firstName} ${params.lastName},`,
      '',
      'Bienvenue sur AssoGlobal !',
      '',
      `Vous avez été désigné(e) administrateur(rice) général(e) de ${params.associationName}. Nous vous souhaitons plein succès à la tête de votre association.`,
      '',
      `Adresse email : ${params.to}`,
      `Mot de passe provisoire : ${params.temporaryPassword}`,
      '',
      `Connexion : ${loginUrl}`,
      '',
      'Pour des raisons de sécurité, nous vous recommandons de modifier ce mot de passe dès votre première connexion.',
    ].join('\n');

    await transporter.sendMail({
      from: this.getFromAddress(),
      to: params.to,
      subject,
      text,
      html,
    });
  }

  // 🔥 AJOUT : email de convocation/invitation à un événement.
  // 100% dynamique par association (nom, logo, domaine de connexion) pour
  // fonctionner correctement dans un contexte multi-tenant.
  // 🌍 Rédigé dans la langue du destinataire (`language`, défaut fr).
  async sendEventInvitation(params: SendEventInvitationParams): Promise<void> {
    const transporter = this.getTransporter();

    if (!transporter) {
      this.logger.warn(
        `SMTP non configuré. Email d'invitation non envoyé à ${params.to} pour l'événement "${params.eventTitle}".`,
      );
      return;
    }

    const T = eventMailTexts(params.language);
    const subject = T.invitation.subject(params.eventTitle);
    const dateLabel = this.formatEventDateTime(params.startsAt, params.timeZone, params.language);
    const loginUrl = this.getLoginUrl(params.associationDomain);
    const introPhrase = this.buildEventIntroPhrase(params.eventType, params.eventTitle, params.language);

    const modalityHtml = params.isOnline
      ? `${T.online}${params.meetingLink ? ` (<a href="${params.meetingLink}" style="color:#1D4ED8;">${params.meetingLink}</a>)` : ''}`
      : `${T.inPerson}${params.locationText ? ` (${params.locationText})` : ''}`;

    const modalityText = params.isOnline
      ? `${T.online}${params.meetingLink ? ` (${params.meetingLink})` : ''}`
      : `${T.inPerson}${params.locationText ? ` (${params.locationText})` : ''}`;

    const agendaHtml = this.formatAgendaHtml(params.eventDescription, params.language);
    const agendaText = this.formatAgendaText(params.eventDescription, params.language);

    const logoHtml = params.logoUrl
      ? `<div style="text-align:center; margin-bottom: 24px;">
           <img src="${params.logoUrl}" alt="${params.associationName}" style="max-height: 80px; width: auto; border-radius: 8px;" />
         </div>`
      : '';

    const fullName = `${params.firstName} ${params.lastName}`;
    const introHtml = T.invitation.intro(
      `<strong>${params.associationName}</strong>`,
      introPhrase,
      modalityHtml,
      `<strong>${dateLabel}</strong>`,
    );

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;padding:24px;background:#ffffff;color:#111827; border: 1px solid #E5E7EB; border-radius: 12px;">
        ${logoHtml}
        <h2 style="margin:0 0 16px 0;color:#1D4ED8;">${T.hello(fullName)}</h2>
        <p style="margin:0 0 14px 0;">
          ${introHtml}
        </p>
        ${agendaHtml}
        <p style="margin:0 0 14px 0;">
          ${T.invitation.p1}
        </p>
        <p style="margin:0 0 14px 0;">${T.invitation.p2}</p>
        <p style="margin:0 0 20px 0;">${T.invitation.p3}</p>
        <p style="margin:0 0 8px 0;font-size:14px;color:#4B5563;">
          ${T.invitation.confirmNote}
        </p>
        <p style="margin:8px 0 20px 0;">
          <a href="${loginUrl}" style="display:inline-block;background:#1D4ED8;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px; font-weight: bold;">
            ${T.invitation.button}
          </a>
        </p>
        <p style="margin:0;">${T.signOff}<br/>${T.boardOf(params.associationName)}</p>
      </div>
    `;

    const text = [
      T.hello(fullName),
      '',
      T.invitation.intro(params.associationName, introPhrase, modalityText, dateLabel),
      '',
      agendaText,
      '',
      T.invitation.p1,
      '',
      T.invitation.p2,
      T.invitation.p3,
      '',
      T.invitation.confirmNote,
      '',
      `${T.invitation.button}${T.colon} ${loginUrl}`,
      '',
      T.signOff,
      T.boardOf(params.associationName),
    ]
      .filter(Boolean)
      .join('\n');

    await transporter.sendMail({
      from: this.getFromAddress(),
      to: params.to,
      subject,
      text,
      html,
      ...(params.icsContent
        ? { icalEvent: { method: 'PUBLISH', filename: 'evenement.ics', content: params.icsContent } }
        : {}),
    });
  }

  // 🆕 Email « événement modifié » (horaire / lieu) ou « rappel » (24 h, 1 h avant).
  // Heures affichées dans le fuseau du destinataire ; .ics joint pour mettre
  // son agenda à jour (même UID que la convocation, SEQUENCE croissante).
  // 🌍 Rédigé dans la langue du destinataire (`language`, défaut fr).
  async sendEventNotice(params: SendEventNoticeParams): Promise<void> {
    const transporter = this.getTransporter();

    if (!transporter) {
      this.logger.warn(
        `SMTP non configuré. Email "${params.kind}" non envoyé à ${params.to} pour l'événement "${params.eventTitle}".`,
      );
      return;
    }

    const lang = normalizeMailLang(params.language);
    const T = eventMailTexts(lang);
    const tz = params.timeZone || DEFAULT_TIMEZONE;
    const dateLabel = this.formatEventDateTime(params.startsAt, tz, lang);
    const previousLabel = params.previousStartsAt
      ? this.formatEventDateTime(params.previousStartsAt, tz, lang)
      : null;
    const typeKey: EventTypeKey = (params.eventType in T.typeDef ? params.eventType : 'OTHER') as EventTypeKey;
    const typeLabel = T.typeDef[typeKey];
    const loginUrl = this.getLoginUrl(params.associationDomain);

    const safeAssociation = escapeHtml(params.associationName);
    const fullName = `${params.firstName} ${params.lastName}`.trim();

    const subject =
      params.kind === 'reminder'
        ? T.notice
            .subjectReminder(params.reminderLabel ?? '', params.eventTitle)
            .replace(/\s+:/, lang === 'fr' ? ' :' : ':')
        : T.notice.subjectUpdate(params.eventTitle);

    const intro =
      params.kind === 'reminder'
        ? T.notice.introReminder(typeLabel, params.eventTitle, params.associationName, params.reminderLabel ?? T.notice.soon)
        : T.notice.introUpdate(params.associationName, typeLabel, params.eventTitle);

    const placeLine = params.isOnline
      ? T.notice.onlineLine(params.meetingLink)
      : T.notice.inPersonLine(params.locationText);

    const showPrevious = params.kind === 'update' && previousLabel && previousLabel !== dateLabel;
    const previousHtml = showPrevious
      ? `<p style="margin:0 0 6px 0;font-size:13px;color:#6B7280;">${T.notice.previous}${T.colon} <s>${escapeHtml(previousLabel as string)}</s></p>`
      : '';
    const previousText = showPrevious ? `${T.notice.previous}${T.colon} ${previousLabel}` : '';

    const placeHtml =
      params.isOnline && params.meetingLink
        ? `${escapeHtml(T.notice.onlineLine(null))}${T.colon} <a href="${escapeHtml(params.meetingLink)}" style="color:#1D4ED8;">${escapeHtml(params.meetingLink)}</a>`
        : escapeHtml(placeLine);

    const logoHtml = params.logoUrl
      ? `<div style="text-align:center; margin-bottom: 24px;">
           <img src="${escapeHtml(params.logoUrl)}" alt="${safeAssociation}" style="max-height: 80px; width: auto; border-radius: 8px;" />
         </div>`
      : '';

    const heading = params.kind === 'reminder' ? T.notice.headingReminder : T.notice.headingUpdate;

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;padding:24px;background:#ffffff;color:#111827; border: 1px solid #E5E7EB; border-radius: 12px;">
        ${logoHtml}
        <h2 style="margin:0 0 16px 0;color:#1D4ED8;">${escapeHtml(T.hello(fullName))}</h2>
        <p style="margin:0 0 6px 0;font-size:13px;font-weight:bold;color:#1D4ED8;">${heading}</p>
        <p style="margin:0 0 14px 0;">${escapeHtml(intro)}</p>
        <div style="margin:0 0 18px 0;padding:14px 16px;background:#F3F4F6;border-radius:10px;">
          ${previousHtml}
          <p style="margin:0 0 6px 0;"><strong>${T.notice.date}${T.colon}</strong> ${escapeHtml(dateLabel)}</p>
          <p style="margin:0;"><strong>${T.notice.place}${T.colon}</strong> ${placeHtml}</p>
        </div>
        <p style="margin:0 0 8px 0;font-size:14px;color:#4B5563;">
          ${T.notice.calendarNote}
        </p>
        <p style="margin:8px 0 20px 0;">
          <a href="${escapeHtml(loginUrl)}" style="display:inline-block;background:#1D4ED8;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px; font-weight: bold;">
            ${T.notice.button}
          </a>
        </p>
        <p style="margin:0;">${T.signOff}<br/>${T.boardOf(safeAssociation)}</p>
      </div>
    `;

    const text = [
      T.hello(fullName),
      '',
      intro,
      '',
      previousText,
      `${T.notice.date}${T.colon} ${dateLabel}`,
      `${T.notice.place}${T.colon} ${placeLine}`,
      '',
      T.notice.calendarNote,
      '',
      `${T.notice.button}${T.colon} ${loginUrl}`,
      '',
      T.signOff,
      T.boardOf(params.associationName),
    ]
      .filter((line, i, arr) => line !== '' || arr[i - 1] !== '')
      .join('\n');

    await transporter.sendMail({
      from: this.getFromAddress(),
      to: params.to,
      subject,
      text,
      html,
      ...(params.icsContent
        ? { icalEvent: { method: 'PUBLISH', filename: 'evenement.ics', content: params.icsContent } }
        : {}),
    });
  }
}
