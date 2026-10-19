//backend/src/common/middleware/security-headers.middleware.ts
//
// v1.0 — 🔥 NOUVEAU (sécurité) : l'API n'envoyait aucun en-tête de sécurité
//   (ni helmet). Ajout, sans dépendance nouvelle, des en-têtes essentiels :
//     • X-Content-Type-Options: nosniff  (le navigateur ne « devine » plus le type)
//     • X-Frame-Options: DENY            (anti-clickjacking)
//     • Referrer-Policy: no-referrer
//     • Permissions-Policy               (caméra / micro / géolocalisation coupés)
//     • Cross-Origin-Resource-Policy: cross-origin (les images /static restent
//       affichables depuis les sites clients)
//     • Strict-Transport-Security        (uniquement si la requête arrive en HTTPS,
//       via X-Forwarded-Proto derrière Render/Cloudflare)
//     • Content-Security-Policy « default-src 'none' » sur les réponses JSON de
//       /api (jamais sur /docs ni /static, pour ne pas casser Swagger ni les PDF).
//   Désactivable en urgence : SECURITY_HEADERS_ENABLED=false. Fichier isolé.
//
import type { NextFunction, Request, Response } from 'express';

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  if (process.env.SECURITY_HEADERS_ENABLED === 'false') return next();

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  const proto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim();
  if (req.secure || proto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }

  if (req.path.startsWith('/api')) {
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  }

  next();
}

/** Extensions interprétables par un navigateur : jamais affichées « en ligne ». */
const FORCE_DOWNLOAD_EXTENSIONS = new Set([
  '.svg', '.svgz', '.html', '.htm', '.xhtml', '.shtml', '.mhtml', '.xml', '.js', '.mjs',
]);

/** `setHeaders` d'express.static : neutralise tout fichier actif déjà présent sur le disque. */
export function staticFileHeaders(res: Response, filePath: string): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const dot = filePath.lastIndexOf('.');
  const ext = dot >= 0 ? filePath.slice(dot).toLowerCase() : '';
  if (FORCE_DOWNLOAD_EXTENSIONS.has(ext)) {
    res.setHeader('Content-Disposition', 'attachment');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
  }
}
