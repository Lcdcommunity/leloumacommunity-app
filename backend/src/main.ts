//backend/src/main.ts
// v+ — 🆕 corps brut conservé pour le webhook WhatsApp (contrôle de signature).
//
// v1.5 — 🔥 CORRIGÉ (sécurité) : les empreintes de mot de passe (et secrets 2FA) ne sortent plus jamais dans une
//   réponse JSON (common/utils/json-secrets.util.ts, réglage Express `json replacer`).
//
// v1.4 — 🔥 AJOUT (sécurité / robustesse) : (1) en-têtes de sécurité sur toutes
//   les réponses (middleware isolé common/middleware/security-headers, coupe-
//   circuit SECURITY_HEADERS_ENABLED=false) ; (2) plafond/normalisation globale
//   de ?page et ?pageSize (common/middleware/pagination-guard, MAX_PAGE_SIZE) ;
//   (3) /static : tout fichier « actif » (.svg, .html, .xml, .js…) déjà présent
//   sur le disque est servi en téléchargement + sandbox, et X-Content-Type-
//   Options: nosniff partout. Aucun changement de route ni de contrat d'API.
//
// v1.1 — 🔥 CORRIGÉ (sécurité / fiabilité) :
//   • CORS : `hostname.endsWith('leloumacommunity.com')` acceptait aussi
//     « evilleloumacommunity.com » (aucun point devant). Désormais le domaine
//     exact ou un vrai sous-domaine (`.leloumacommunity.com`).
//   • `trust proxy` était figé à 1. Il est maintenant réglable via
//     TRUST_PROXY_HOPS (défaut 1 = comportement inchangé) : nécessaire pour que
//     req.ip (limitation de débit, IP des sessions) soit exact selon le nombre
//     de proxys devant l'API (ex. Cloudflare + Render = 2).
//
// v1.2 — 🔥 CORRIGÉ (sécurité) : Swagger (/docs) était activé par défaut, donc
//   public en production si SWAGGER_ENABLED n'était pas explicitement défini
//   (toute la cartographie de l'API exposée). Défaut : désactivé quand
//   NODE_ENV=production, activé sinon. SWAGGER_ENABLED=true/false reste
//   prioritaire dans les deux cas.
//
// v1.3 — 🔥 AJOUT (CORS) : l'acceptation de TOUT sous-domaine `.vercel.app`
//   (n'importe qui peut déployer un site sur vercel.app) est désormais
//   désactivable via CORS_ALLOW_VERCEL_APP=false, une fois les domaines clients
//   propres en place. Défaut inchangé (true) : rien ne casse sans action de ta
//   part. Les origines utiles restent listées dans CORS_ORIGINS / FRONTEND_URL.
//
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import * as path from 'path';
import * as express from 'express';
import cookieParser = require('cookie-parser');
import { AppModule } from './app.module';
import { PrismaService } from './prisma/prisma.service';
import { paginationGuard } from './common/middleware/pagination-guard.middleware';
import { hideSecretsReplacer } from './common/utils/json-secrets.util';
import { securityHeaders, staticFileHeaders } from './common/middleware/security-headers.middleware';

// VAPID (push notifications)
import { configureVapid } from './config/vapid.config';
import { PushService } from './modules/notifications/push.service';

// ─────────────────────────────────────────────────────────────
// BIGINT JSON FIX (Prisma)
// ─────────────────────────────────────────────────────────────
declare global {
  interface BigInt {
    toJSON(): string;
  }
}

if (typeof BigInt !== 'undefined' && !(BigInt.prototype as any).toJSON) {
  BigInt.prototype.toJSON = function () {
    return this.toString();
  };
}

// ─────────────────────────────────────────────────────────────
// UTILS CORS
// ─────────────────────────────────────────────────────────────
function normalizeOrigins(values: string[]): string[] {
  return values
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => v.replace(/\/+$/, ''));
}

function getAllowedOrigins(): string[] {
  const raw =
    process.env.CORS_ORIGINS ||
    process.env.FRONTEND_URL ||
    '';

  return normalizeOrigins([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    ...raw.split(','),
  ]);
}

// 🔥 Cache mémoire des domaines personnalisés vérifiés en base — évite de
// taper Prisma à chaque requête CORS, tout en laissant un nouveau domaine
// provisionné devenir valide en moins d'une minute (pas besoin de redéployer).
const customDomainCache = new Map<string, { valid: boolean; expiresAt: number }>();
const CUSTOM_DOMAIN_CACHE_TTL_MS = 60_000;

async function isCustomDomainRegistered(
  hostnameRaw: string,
  prisma: PrismaService,
): Promise<boolean> {
  // 🔥 CORRIGÉ : Association.domainName est toujours stocké SANS "www."
  // (ex. "ajvk.site"), comme partout ailleurs dans le code (getLoginUrl,
  // isAllowedOrigin::leloumacommunity/dkmoney via endsWith, etc.). Cette
  // fonction comparait le hostname brut par égalité stricte — une origine
  // "www.ajvk.site" ne matchait donc jamais "ajvk.site" en base, et CORS
  // bloquait silencieusement tout appel /public/theme (et le reste de
  // l'API) émis depuis le sous-domaine www d'un domaine client. Normalisé
  // ici, dès l'entrée de la fonction, pour que la clé de cache et la
  // requête Prisma utilisent systématiquement la forme sans www — un seul
  // point de normalisation, quel que soit l'appelant.
  const hostname = hostnameRaw.replace(/^www\./, '');

  const cached = customDomainCache.get(hostname);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.valid;
  }

  const association = await prisma.association.findFirst({
    where: { domainName: hostname, isActive: true },
    select: { id: true },
  });

  const valid = !!association;
  customDomainCache.set(hostname, {
    valid,
    expiresAt: Date.now() + CUSTOM_DOMAIN_CACHE_TTL_MS,
  });
  return valid;
}

async function isAllowedOrigin(
  origin: string | undefined,
  allowed: string[],
  prisma: PrismaService,
): Promise<boolean> {
  if (!origin) return true;

  const clean = origin.replace(/\/+$/, '');

  if (allowed.includes(clean)) return true;

  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return false;
  }

  const hostname = parsed.hostname.toLowerCase();

  if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
  if (hostname.endsWith('.vercel.app') && process.env.CORS_ALLOW_VERCEL_APP !== 'false') return true;

  // 🔥 domaine prod historique
  if (hostname === 'leloumacommunity.com' || hostname.endsWith('.leloumacommunity.com')) return true;

  // 🔥 CORRECTION : domaine de la console Grand Chef (system-admin) elle-même
  // — n'est rattaché à aucune Association en base (ce n'est pas un domaine
  // client), donc isCustomDomainRegistered() ne peut jamais le trouver, quoi
  // que contiennent CORS_ORIGINS/FRONTEND_URL. Couvre dkmoney.store ET tous
  // ses sous-domaines (www. inclus) en un seul check.
  if (hostname === 'dkmoney.store' || hostname.endsWith('.dkmoney.store')) return true;

  // 🔥 domaines personnalisés des clients (ex: ajvk.site) — vérifiés en
  // base plutôt que dans une liste statique, sinon chaque nouveau domaine
  // provisionné casse le CORS tant qu'on n'a pas redéployé. La normalisation
  // du "www." se fait désormais à l'intérieur de isCustomDomainRegistered().
  return isCustomDomainRegistered(hostname, prisma);
}

// ─────────────────────────────────────────────────────────────
// BOOTSTRAP
// ─────────────────────────────────────────────────────────────
async function bootstrap() {
  const app = await NestFactory.create(AppModule, { cors: false });

  const prisma = app.get(PrismaService);

  // VAPID
  const vapidEnabled = configureVapid();
  const pushService = app.get(PushService);
  pushService.setVapidEnabled(vapidEnabled);

  // Prefix API
  app.setGlobalPrefix('api'); 

  // Aucune empreinte de mot de passe / secret ne doit apparaître dans une réponse.
  app.getHttpAdapter().getInstance().set('json replacer', hideSecretsReplacer);

  // Middlewares
  app.use(securityHeaders);
  app.use(cookieParser());
  // Webhook WhatsApp : la signature de Meta se vérifie sur le corps brut.
  app.use(json({
    limit: '10mb',
    verify: (req, _res, buf) => {
      if (req.url?.startsWith('/api/whatsapp/webhook')) (req as unknown as { rawBody?: Buffer }).rawBody = buf;
    },
  }));
  app.use(urlencoded({ extended: true, limit: '10mb' }));
  app.use(paginationGuard);

  const allowedOrigins = getAllowedOrigins();
  console.log('🌍 CORS ORIGINS:', allowedOrigins);

  // ─────────────────────────────────────────────────────────────
  // ✅ CORS CONFIG FINAL (domaines personnalisés vérifiés dynamiquement)
  // ─────────────────────────────────────────────────────────────
  app.enableCors({
    origin: (origin, callback) => {
      isAllowedOrigin(origin, allowedOrigins, prisma)
        .then((ok) => {
          if (ok) {
            callback(null, true);
          } else {
            console.error('❌ CORS BLOCKED:', origin);
            callback(null, false);
          }
        })
        .catch((err) => {
          console.error('❌ CORS CHECK ERROR:', err);
          callback(null, false);
        });
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Accept',
      'Authorization',
      'x-tenant-id',
      'x-tenant-domain',
    ],
    exposedHeaders: ['set-cookie'],
    optionsSuccessStatus: 204,
  });

  // ─────────────────────────────────────────────────────────────
  // VALIDATION
  // ─────────────────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const server = app.getHttpAdapter().getInstance();

  // Proxy (Render / Vercel / Nginx)
  const trustProxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS ?? '1', 10);
  server.set('trust proxy', Number.isInteger(trustProxyHops) && trustProxyHops >= 0 ? trustProxyHops : 1);

  // ─────────────────────────────────────────────────────────────
  // SWAGGER
  // ─────────────────────────────────────────────────────────────
  const swaggerDefault = process.env.NODE_ENV === 'production' ? 'false' : 'true';
  const swaggerEnabled = (process.env.SWAGGER_ENABLED || swaggerDefault) === 'true';

  if (swaggerEnabled) {
    const config = new DocumentBuilder()
      .setTitle('Association Community API')
      .setDescription('API multi-tenant')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, config);

    SwaggerModule.setup(
      process.env.SWAGGER_PATH || 'docs',
      app,
      document,
      {
        swaggerOptions: { persistAuthorization: true },
      },
    );
  }

  // ─────────────────────────────────────────────────────────────
  // STATIC FILES
  // ─────────────────────────────────────────────────────────────
  server.use(
    '/static',
    express.static(
      path.resolve(process.env.LOCAL_UPLOAD_DIR || './uploads'),
      { setHeaders: (res, filePath) => staticFileHeaders(res as any, filePath) },
    ),
  );

  // ─────────────────────────────────────────────────────────────
  // START SERVER
  // ─────────────────────────────────────────────────────────────
  const port = Number(process.env.PORT || 3001);
  await app.listen(port);

  console.log(`🚀 API READY → http://localhost:${port}/api`);
}

void bootstrap();