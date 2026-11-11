//backend/src/config/vapid.config.ts
import { setVapidDetails } from 'web-push';

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
// 🔥 CORRIGÉ : le sujet VAPID doit être un vrai mailto:/https: (Apple et certains
// services push refusent les valeurs factices) → repli sur l'adresse d'expédition
// du serveur plutôt que sur « admin@tondomaine.com ».
function resolveVapidSubject(): string {
  if (process.env.VAPID_SUBJECT) return process.env.VAPID_SUBJECT;
  const mail = (process.env.MAIL_FROM || process.env.SMTP_FROM || process.env.SMTP_USER || '').match(/[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+/);
  return mail ? `mailto:${mail[0]}` : 'mailto:admin@tondomaine.com';
}
const VAPID_SUBJECT = resolveVapidSubject();

export function configureVapid(): boolean {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    console.warn('⚠️  Clés VAPID manquantes - les notifications push seront désactivées');
    return false;
  }

  try {
    setVapidDetails(
      VAPID_SUBJECT,
      VAPID_PUBLIC_KEY,
      VAPID_PRIVATE_KEY,
    );
    console.log('✅  VAPID configuré avec succès');
    return true;
  } catch (error) {
    console.error('❌  Erreur configuration VAPID:', error);
    return false;
  }
}