// backend/src/modules/prior-months/prior-months-settings.ts
//
// v1.0 — 🆕 Lecture du réglage, partagée par la route et par les deux services qui enregistrent un versement.
//
import type { PrismaService } from '../../prisma/prisma.service';
import { parsePriorMonthsSettings, PRIOR_MONTHS_KEY, type PriorMonthsSettings } from './prior-months-policy';

export async function readPriorMonthsSettings(
  prisma: PrismaService,
  associationId: string,
): Promise<PriorMonthsSettings> {
  const row = await prisma.associationSetting.findUnique({
    where: { associationId_key: { associationId, key: PRIOR_MONTHS_KEY } },
    select: { value: true },
  });
  return parsePriorMonthsSettings(row?.value);
}
