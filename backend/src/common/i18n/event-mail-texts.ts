// backend/src/common/i18n/event-mail-texts.ts
//
// v1.0 — 🆕 NOUVEAU (fichier isolé) : textes des emails / notifications
//   d'événements dans la langue du membre (fr · en · pt · ff).
//
//   • La langue vient de UserPreference.language (déjà synchronisée par l'appli
//     via PATCH /member/preferences) : AUCUNE migration de base de données.
//   • Toute valeur inconnue ou absente (ancien compte, « es », « ar »…) retombe
//     sur le français → le comportement actuel est strictement conservé.
//   • Le français reproduit à l'identique les textes qui existaient déjà dans
//     mail.service.ts / events.service.ts / event-notifications.service.ts.
//   • Pular (ff) : traduction de travail, à faire relire par un locuteur natif.
//
export type MailLang = 'fr' | 'en' | 'pt' | 'ff';

export const MAIL_LANGS: readonly MailLang[] = ['fr', 'en', 'pt', 'ff'];

/** 'EN', 'en-GB', 'pt_BR', 'ar', null… → langue supportée (défaut : fr). */
export function normalizeMailLang(raw?: string | null): MailLang {
  const base = (raw ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return (MAIL_LANGS as readonly string[]).includes(base) ? (base as MailLang) : 'fr';
}

/** Langue Intl utilisée pour les chiffres / dates (le Pular n'a pas de locale Intl : format français). */
export function intlLocaleFor(lang: MailLang): string {
  return { fr: 'fr-FR', en: 'en-GB', pt: 'pt-PT', ff: 'fr-FR' }[lang];
}

export type EventTypeKey = 'GENERAL_ASSEMBLY' | 'ANTENNA_MEETING' | 'FUNDRAISER' | 'OTHER';

export type EventMailTexts = {
  dateJoiner: string; // « 11/11/2026 à 11:58 »
  zoneLabel: (city: string, offset: string) => string; // « (heure de Conakry, UTC) »
  typeLabel: Record<EventTypeKey, string>;
  typeArticle: Record<EventTypeKey, string>; // « à une » / « à un »
  typeDef: Record<EventTypeKey, string>; // avec article défini : « la réunion », « l'assemblée générale »
  online: string;
  inPerson: string;
  colon: string; // « : » précédé d'une espace en français uniquement
  quotes: [string, string]; // guillemets autour du titre
  hello: (name: string) => string;
  agenda: string;
  signOff: string; // « Bien cordialement, »
  boardOf: (association: string) => string; // « Le bureau de la coordination de X »
  invitation: {
    subject: (title: string) => string;
    intro: (association: string, phrase: string, modality: string, date: string) => string; // `modality`/`date` déjà prêts
    p1: string;
    p2: string;
    p3: string;
    confirmNote: string;
    button: string;
  };
  notice: {
    subjectReminder: (label: string, title: string) => string;
    subjectUpdate: (title: string) => string;
    introReminder: (type: string, title: string, association: string, label: string) => string;
    soon: string;
    introUpdate: (association: string, type: string, title: string) => string;
    headingReminder: string;
    headingUpdate: string;
    previous: string;
    date: string;
    place: string;
    calendarNote: string;
    button: string;
    onlineLine: (link?: string | null) => string;
    inPersonLine: (place?: string | null) => string;
  };
  reminderLabel: {
    hours: (h: number) => string; // « dans 24 h »
    days: (d: number) => string; // « dans 2 jours »
  };
  ics: { meetingLink: string; online: string };
  notif: {
    publishedTitle: string;
    publishedMessage: (title: string) => string;
    publishedPushTitle: string;
    publishedPushBody: (title: string) => string;
    updatedTitle: string;
    updatedMessage: (what: string, title: string) => string;
    updatedPushTitle: string;
    updatedPushBody: (title: string, whatLower: string) => string;
    whatBoth: string;
    whatTime: string;
    whatPlace: string;
    reminderTitle: string;
    reminderMessage: (title: string, label: string) => string;
    reminderPushTitle: string;
    reminderPushBody: (title: string, label: string) => string;
  };
};

const FR: EventMailTexts = {
  dateJoiner: ' à ',
  zoneLabel: (city, offset) => `(heure de ${city}${offset ? `, ${offset}` : ''})`,
  typeLabel: { GENERAL_ASSEMBLY: 'assemblée générale', ANTENNA_MEETING: 'réunion', FUNDRAISER: 'collecte de fonds', OTHER: 'événement' },
  typeArticle: { GENERAL_ASSEMBLY: 'à une', ANTENNA_MEETING: 'à une', FUNDRAISER: 'à une', OTHER: 'à un' },
  typeDef: { GENERAL_ASSEMBLY: "l'assemblée générale", ANTENNA_MEETING: 'la réunion', FUNDRAISER: 'la collecte de fonds', OTHER: "l'événement" },
  online: 'en ligne',
  inPerson: 'en présentiel',
  colon: ' :',
  quotes: ['« ', ' »'],
  hello: (n) => `Bonjour ${n},`,
  agenda: 'Ordre du jour',
  signOff: 'Bien cordialement,',
  boardOf: (a) => `Le bureau de la coordination de ${a}`,
  invitation: {
    subject: (t) => `Invitation : ${t}`,
    intro: (a, phrase, modality, date) =>
      `Le bureau de la coordination de ${a} a le plaisir de vous convier ${phrase}, ${modality}, le ${date}.`,
    p1: "Votre présence compte plus que vous ne l'imaginez. C'est ensemble, autour d'échanges comme celui-ci, que nous faisons avancer les projets qui nous tiennent à cœur et que notre communauté continue de grandir.",
    p2: "Compte tenu de l'importance de l'ordre du jour, votre participation est vivement souhaitée.",
    p3: 'Nous vous remercions du fond du cœur pour tout le sacrifice et le dévouement que vous accordez, jour après jour, à notre communauté.',
    confirmNote: 'Veuillez confirmer votre participation en vous connectant à votre espace membre (onglet « Événements »).',
    button: 'Confirmer ma participation',
  },
  notice: {
    subjectReminder: (l, t) => `Rappel ${l} : ${t}`,
    subjectUpdate: (t) => `Mise à jour : ${t}`,
    introReminder: (type, t, a, l) => `Nous vous rappelons que ${type} « ${t} » de ${a} a lieu ${l}.`,
    soon: 'bientôt',
    introUpdate: (a, type, t) =>
      `Le bureau de la coordination de ${a} vous informe d'une modification concernant ${type} « ${t} ».`,
    headingReminder: '⏰ Rappel',
    headingUpdate: '🔔 Événement modifié',
    previous: 'Ancien horaire',
    date: 'Date',
    place: 'Lieu',
    calendarNote:
      "Un fichier calendrier est joint à cet email : ouvrez-le pour ajouter ou mettre à jour l'événement dans votre agenda, à votre heure locale.",
    button: "Voir l'événement",
    onlineLine: (l) => `En ligne${l ? ` : ${l}` : ''}`,
    inPersonLine: (p) => `En présentiel${p ? ` : ${p}` : ''}`,
  },
  reminderLabel: { hours: (h) => `dans ${h} h`, days: (d) => `dans ${d} jours` },
  ics: { meetingLink: 'Lien de la réunion', online: 'En ligne' },
  notif: {
    publishedTitle: 'Nouvel événement publié',
    publishedMessage: (t) => `L'événement "${t}" a été publié. Vous pouvez dès à présent confirmer votre présence !`,
    publishedPushTitle: '📅 Nouvel événement',
    publishedPushBody: (t) => `${t} - Vérifiez votre espace pour confirmer votre présence.`,
    updatedTitle: 'Événement modifié',
    updatedMessage: (w, t) => `${w} de l'événement « ${t} » a changé. Consultez les nouvelles informations dans votre espace.`,
    updatedPushTitle: '🔔 Événement modifié',
    updatedPushBody: (t, w) => `${t} — ${w} a changé.`,
    whatBoth: "L'horaire et le lieu",
    whatTime: "L'horaire",
    whatPlace: 'Le lieu',
    reminderTitle: "Rappel d'événement",
    reminderMessage: (t, l) => `« ${t} » a lieu ${l}. Pensez à confirmer votre présence.`,
    reminderPushTitle: "⏰ Rappel d'événement",
    reminderPushBody: (t, l) => `${t} — ${l}.`,
  },
};

const EN: EventMailTexts = {
  dateJoiner: ' at ',
  zoneLabel: (city, offset) => `(${city} time${offset ? `, ${offset}` : ''})`,
  typeLabel: { GENERAL_ASSEMBLY: 'general assembly', ANTENNA_MEETING: 'meeting', FUNDRAISER: 'fundraiser', OTHER: 'event' },
  typeArticle: { GENERAL_ASSEMBLY: 'to a', ANTENNA_MEETING: 'to a', FUNDRAISER: 'to a', OTHER: 'to an' },
  typeDef: { GENERAL_ASSEMBLY: 'the general assembly', ANTENNA_MEETING: 'the meeting', FUNDRAISER: 'the fundraiser', OTHER: 'the event' },
  online: 'online',
  inPerson: 'in person',
  colon: ':',
  quotes: ['“', '”'],
  hello: (n) => `Hello ${n},`,
  agenda: 'Agenda',
  signOff: 'Kind regards,',
  boardOf: (a) => `The coordination board of ${a}`,
  invitation: {
    subject: (t) => `Invitation: ${t}`,
    intro: (a, phrase, modality, date) =>
      `The coordination board of ${a} is pleased to invite you ${phrase}, ${modality}, on ${date}.`,
    p1: 'Your presence matters more than you may think. It is together, through exchanges like this one, that we move forward the projects close to our hearts and that our community keeps growing.',
    p2: 'Given the importance of the agenda, your participation is strongly encouraged.',
    p3: 'We thank you from the bottom of our hearts for all the sacrifice and dedication you give, day after day, to our community.',
    confirmNote: 'Please confirm your attendance by logging in to your member area (“Events” tab).',
    button: 'Confirm my attendance',
  },
  notice: {
    subjectReminder: (l, t) => `Reminder ${l}: ${t}`,
    subjectUpdate: (t) => `Update: ${t}`,
    introReminder: (type, t, a, l) => `This is a reminder that ${type} “${t}” of ${a} takes place ${l}.`,
    soon: 'soon',
    introUpdate: (a, type, t) =>
      `The coordination board of ${a} informs you of a change concerning ${type} “${t}”.`,
    headingReminder: '⏰ Reminder',
    headingUpdate: '🔔 Event updated',
    previous: 'Previous time',
    date: 'Date',
    place: 'Place',
    calendarNote:
      'A calendar file is attached to this email: open it to add or update the event in your calendar, at your local time.',
    button: 'View the event',
    onlineLine: (l) => `Online${l ? `: ${l}` : ''}`,
    inPersonLine: (p) => `In person${p ? `: ${p}` : ''}`,
  },
  reminderLabel: { hours: (h) => `in ${h} h`, days: (d) => `in ${d} days` },
  ics: { meetingLink: 'Meeting link', online: 'Online' },
  notif: {
    publishedTitle: 'New event published',
    publishedMessage: (t) => `The event "${t}" has been published. You can now confirm your attendance!`,
    publishedPushTitle: '📅 New event',
    publishedPushBody: (t) => `${t} - Check your area to confirm your attendance.`,
    updatedTitle: 'Event updated',
    updatedMessage: (w, t) => `${w} of the event “${t}” has changed. See the new information in your area.`,
    updatedPushTitle: '🔔 Event updated',
    updatedPushBody: (t, w) => `${t} — ${w} has changed.`,
    whatBoth: 'The time and place',
    whatTime: 'The time',
    whatPlace: 'The place',
    reminderTitle: 'Event reminder',
    reminderMessage: (t, l) => `“${t}” takes place ${l}. Remember to confirm your attendance.`,
    reminderPushTitle: '⏰ Event reminder',
    reminderPushBody: (t, l) => `${t} — ${l}.`,
  },
};

const PT: EventMailTexts = {
  dateJoiner: ' às ',
  zoneLabel: (city, offset) => `(hora de ${city}${offset ? `, ${offset}` : ''})`,
  typeLabel: { GENERAL_ASSEMBLY: 'assembleia geral', ANTENNA_MEETING: 'reunião', FUNDRAISER: 'angariação de fundos', OTHER: 'evento' },
  typeArticle: { GENERAL_ASSEMBLY: 'para uma', ANTENNA_MEETING: 'para uma', FUNDRAISER: 'para uma', OTHER: 'para um' },
  typeDef: { GENERAL_ASSEMBLY: 'a assembleia geral', ANTENNA_MEETING: 'a reunião', FUNDRAISER: 'a angariação de fundos', OTHER: 'o evento' },
  online: 'online',
  inPerson: 'presencial',
  colon: ':',
  quotes: ['«', '»'],
  hello: (n) => `Olá ${n},`,
  agenda: 'Ordem de trabalhos',
  signOff: 'Com os melhores cumprimentos,',
  boardOf: (a) => `A direção de coordenação de ${a}`,
  invitation: {
    subject: (t) => `Convite: ${t}`,
    intro: (a, phrase, modality, date) =>
      `A direção de coordenação de ${a} tem o prazer de o(a) convidar ${phrase}, ${modality}, no dia ${date}.`,
    p1: 'A sua presença conta mais do que imagina. É juntos, através de trocas como esta, que fazemos avançar os projetos que nos são queridos e que a nossa comunidade continua a crescer.',
    p2: 'Dada a importância da ordem de trabalhos, a sua participação é vivamente desejada.',
    p3: 'Agradecemos-lhe do fundo do coração por todo o sacrifício e dedicação que oferece, dia após dia, à nossa comunidade.',
    confirmNote: 'Confirme a sua participação iniciando sessão no seu espaço de membro (separador «Eventos»).',
    button: 'Confirmar a minha participação',
  },
  notice: {
    subjectReminder: (l, t) => `Lembrete ${l}: ${t}`,
    subjectUpdate: (t) => `Atualização: ${t}`,
    introReminder: (type, t, a, l) => `Lembramos que ${type} «${t}» de ${a} realiza-se ${l}.`,
    soon: 'em breve',
    introUpdate: (a, type, t) => `A direção de coordenação de ${a} informa-o(a) de uma alteração sobre ${type} «${t}».`,
    headingReminder: '⏰ Lembrete',
    headingUpdate: '🔔 Evento alterado',
    previous: 'Horário anterior',
    date: 'Data',
    place: 'Local',
    calendarNote:
      'Um ficheiro de calendário segue em anexo: abra-o para adicionar ou atualizar o evento na sua agenda, à sua hora local.',
    button: 'Ver o evento',
    onlineLine: (l) => `Online${l ? `: ${l}` : ''}`,
    inPersonLine: (p) => `Presencial${p ? `: ${p}` : ''}`,
  },
  reminderLabel: { hours: (h) => `dentro de ${h} h`, days: (d) => `dentro de ${d} dias` },
  ics: { meetingLink: 'Ligação da reunião', online: 'Online' },
  notif: {
    publishedTitle: 'Novo evento publicado',
    publishedMessage: (t) => `O evento "${t}" foi publicado. Já pode confirmar a sua presença!`,
    publishedPushTitle: '📅 Novo evento',
    publishedPushBody: (t) => `${t} - Consulte o seu espaço para confirmar a sua presença.`,
    updatedTitle: 'Evento alterado',
    updatedMessage: (w, t) => `${w} do evento «${t}» foi alterado. Consulte as novas informações no seu espaço.`,
    updatedPushTitle: '🔔 Evento alterado',
    updatedPushBody: (t, w) => `${t} — ${w} foi alterado.`,
    whatBoth: 'O horário e o local',
    whatTime: 'O horário',
    whatPlace: 'O local',
    reminderTitle: 'Lembrete de evento',
    reminderMessage: (t, l) => `«${t}» realiza-se ${l}. Não se esqueça de confirmar a sua presença.`,
    reminderPushTitle: '⏰ Lembrete de evento',
    reminderPushBody: (t, l) => `${t} — ${l}.`,
  },
};

// Pular (ff) — traduction de travail : à relire par un locuteur natif.
const FF: EventMailTexts = {
  dateJoiner: ' e ',
  zoneLabel: (city, offset) => `(wakkati ${city}${offset ? `, ${offset}` : ''})`,
  typeLabel: { GENERAL_ASSEMBLY: 'hawtere mawnde', ANTENNA_MEETING: 'hawtere', FUNDRAISER: 'tawtugol kaalis', OTHER: 'hawtere' },
  typeArticle: { GENERAL_ASSEMBLY: 'e', ANTENNA_MEETING: 'e', FUNDRAISER: 'e', OTHER: 'e' },
  typeDef: { GENERAL_ASSEMBLY: 'hawtere mawnde', ANTENNA_MEETING: 'hawtere', FUNDRAISER: 'tawtugol kaalis', OTHER: 'hawtere' },
  online: 'e internet',
  inPerson: 'e nokku',
  colon: ':',
  quotes: ['« ', ' »'],
  hello: (n) => `Jam tan ${n},`,
  agenda: 'Ko wolwetee',
  signOff: 'Jaaraama,',
  boardOf: (a) => `Bureau ardugol ${a}`,
  invitation: {
    subject: (t) => `Ɗaɓɓitaago: ${t}`,
    intro: (a, phrase, modality, date) =>
      `Bureau ardugol ${a} yiɗi ɗaɓɓitaago ma ${phrase}, ${modality}, ñalnde ${date}.`,
    p1: 'Wara maa limetee ɓuri ko a miijata. Ko renndo, e wolde bana ndee, men ɓeydata projet\'en ɗen men yiɗi e renndo amen mawna.',
    p2: 'Ɓuri hakkunde ko wolwetee ko mawni, wallugol maa ɗon ɗaɓɓitee.',
    p3: 'Menen jaaraama ma diga ɓernde ngam fuu ko a hokkata, ñalnde kala, renndo amen.',
    confirmNote: "Tabbintin wara maa naatnde e suudu membre maa (tab « Hawtere'en »).",
    button: 'Tabbintin wara am',
  },
  notice: {
    subjectReminder: (l, t) => `Siftinoore ${l}: ${t}`,
    subjectUpdate: (t) => `Hesɗitingol: ${t}`,
    introReminder: (type, t, a, l) => `Menen siftina ma ko ${type} « ${t} » ${a} waɗetee ${l}.`,
    soon: 'bimbi',
    introUpdate: (a, type, t) => `Bureau ardugol ${a} anndini ma waylugol dow ${type} « ${t} ».`,
    headingReminder: '⏰ Siftinoore',
    headingUpdate: '🔔 Hawtere wayliraama',
    previous: 'Wakkati adannde',
    date: 'Ñalnde',
    place: 'Nokku',
    calendarNote:
      'Fayl kalendiriye hawtaama e e-mail ndee: uddit ɗum ngam ɓesdugo malla hesɗitingo hawtere e agenda maa, e wakkati maa.',
    button: 'Yi\'u hawtere',
    onlineLine: (l) => `E internet${l ? `: ${l}` : ''}`,
    inPersonLine: (p) => `E nokku${p ? `: ${p}` : ''}`,
  },
  reminderLabel: { hours: (h) => `haa ngoomu ${h}`, days: (d) => `haa ñalnde ${d}` },
  ics: { meetingLink: 'Lien hawtere', online: 'E internet' },
  notif: {
    publishedTitle: 'Hawtere hesere sottaama',
    publishedMessage: (t) => `Hawtere "${t}" sottaama. Jooni a waawi tabbintingo wara maa!`,
    publishedPushTitle: '📅 Hawtere hesere',
    publishedPushBody: (t) => `${t} - Yi'u suudu maa ngam tabbintingo wara maa.`,
    updatedTitle: 'Hawtere wayliraama',
    updatedMessage: (w, t) => `${w} hawtere « ${t} » wayliraama. Yi'u anndal heso e suudu maa.`,
    updatedPushTitle: '🔔 Hawtere wayliraama',
    updatedPushBody: (t, w) => `${t} — ${w} wayliraama.`,
    whatBoth: 'Wakkati e nokku',
    whatTime: 'Wakkati',
    whatPlace: 'Nokku',
    reminderTitle: 'Siftinoore hawtere',
    reminderMessage: (t, l) => `« ${t} » waɗetee ${l}. Hoyu tabbintingo wara maa.`,
    reminderPushTitle: '⏰ Siftinoore hawtere',
    reminderPushBody: (t, l) => `${t} — ${l}.`,
  },
};

const TEXTS: Record<MailLang, EventMailTexts> = { fr: FR, en: EN, pt: PT, ff: FF };

export function eventMailTexts(lang?: string | null): EventMailTexts {
  return TEXTS[normalizeMailLang(lang)];
}
