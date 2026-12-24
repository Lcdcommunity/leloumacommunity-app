// src/prisma/prisma.service.ts
// ─────────────────────────────────────────────────────────────
// v1.1 — 🔥 CORRIGÉ (24/12/2026) : quand la base était injoignable (quota
//   Neon épuisé, erreur P1001), $connect() faisait tomber tout le serveur
//   au démarrage. Chaque déploiement échouait, même un simple changement de
//   variable d'environnement. Désormais, seule une base INJOIGNABLE est
//   tolérée : le serveur démarre et Prisma se reconnecte à la première
//   requête. Les autres erreurs (identifiants, base inexistante…) bloquent
//   toujours. DB_BOOT_REQUIRED=true rétablit l'ancien comportement.
// ─────────────────────────────────────────────────────────────
import { INestApplication, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/** Codes Prisma « serveur injoignable / connexion perdue » (temporaires). */
const UNREACHABLE_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017']);

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      datasources: {
        db: {
          url: process.env.DATABASE_URL,
        },
      },
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
    } catch (error) {
      const { errorCode, code } = error as { errorCode?: string; code?: string };
      const reason = errorCode ?? code ?? '';

      if (process.env.DB_BOOT_REQUIRED === 'true' || !UNREACHABLE_CODES.has(reason)) {
        throw error;
      }

      this.logger.error(
        `Base de données injoignable (${reason}) : le serveur démarre quand même, ` +
          'la connexion sera retentée à la prochaine requête.',
      );
    }
  }

  async enableShutdownHooks(app: INestApplication): Promise<void> {
    process.on('beforeExit', async () => {
      await app.close();
    });
  }
}
