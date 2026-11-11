// backend/src/common/utils/ics.util.ts
//
// v1.0 — 🆕 NOUVEAU : génération d'un fichier calendrier iCalendar (.ics, RFC 5545)
//   sans dépendance. Les heures sont écrites en UTC (suffixe Z) : l'application
//   de calendrier du membre (Google, Apple, Outlook) les convertit toute seule
//   dans SON fuseau — c'est ce qui garantit la même heure partout, où que soit
//   le membre. Deux alarmes par défaut (24 h et 1 h avant).
//

export type IcsEventInput = {
  /** Identifiant stable de l'événement (reste identique à chaque mise à jour). */
  uid: string;
  title: string;
  description?: string | null;
  startsAt: Date;
  /** Fin de l'événement ; sinon début + `defaultDurationMinutes`. */
  endsAt?: Date | null;
  defaultDurationMinutes?: number;
  location?: string | null;
  url?: string | null;
  /** Doit augmenter à chaque modification pour que le calendrier remplace l'ancienne version. */
  sequence?: number;
  method?: 'PUBLISH' | 'CANCEL';
  /** Minutes avant le début pour chaque alarme (défaut : 24 h et 1 h). */
  alarmsMinutesBefore?: number[];
  productId?: string;
};

const pad = (n: number) => String(n).padStart(2, '0');

/** 2026-11-11T11:58:00Z → 20261111T115800Z */
function toIcsUtc(d: Date): string {
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

/** Échappement des valeurs TEXT (RFC 5545 §3.3.11). */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Découpe une ligne à 75 octets maximum (RFC 5545 §3.1) sans couper un caractère UTF-8. */
export function foldIcsLine(line: string): string {
  if (Buffer.byteLength(line, 'utf8') <= 75) return line;

  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75; // les lignes de continuation commencent par une espace (1 octet)

  for (const ch of line) {
    const chBytes = Buffer.byteLength(ch, 'utf8');
    if (currentBytes + chBytes > limit) {
      parts.push(current);
      current = '';
      currentBytes = 0;
      limit = 74;
    }
    current += ch;
    currentBytes += chBytes;
  }
  if (current) parts.push(current);

  return parts.join('\r\n ');
}

export function buildEventIcs(input: IcsEventInput): string {
  const method = input.method ?? 'PUBLISH';
  const start = input.startsAt;
  const duration = input.defaultDurationMinutes ?? 120;
  const end =
    input.endsAt && input.endsAt.getTime() > start.getTime()
      ? input.endsAt
      : new Date(start.getTime() + duration * 60_000);

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${input.productId ?? '-//Assograndchef//Evenements//FR'}`,
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:${input.uid}`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(start)}`,
    `DTEND:${toIcsUtc(end)}`,
    `SEQUENCE:${Math.max(0, Math.floor(input.sequence ?? 0))}`,
    `STATUS:${method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED'}`,
    `SUMMARY:${escapeIcsText(input.title)}`,
  ];

  if (input.description && input.description.trim()) {
    lines.push(`DESCRIPTION:${escapeIcsText(input.description.trim())}`);
  }
  if (input.location && input.location.trim()) {
    lines.push(`LOCATION:${escapeIcsText(input.location.trim())}`);
  }
  if (input.url && input.url.trim()) {
    lines.push(`URL:${input.url.trim()}`);
  }

  if (method === 'PUBLISH') {
    for (const minutes of input.alarmsMinutesBefore ?? [24 * 60, 60]) {
      if (!Number.isFinite(minutes) || minutes <= 0) continue;
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcsText(`Rappel : ${input.title}`)}`,
        `TRIGGER:-PT${Math.floor(minutes)}M`,
        'END:VALARM',
      );
    }
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');

  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}
