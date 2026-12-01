// backend/src/common/utils/json-secrets.util.ts
//
// v1.0 — 🔥 CORRIGÉ (sécurité) : plusieurs routes renvoyaient la fiche utilisateur brute de Prisma, EMPREINTE DU MOT DE
//   PASSE comprise (liste et actions du super admin sur les comptes…). Filet de sécurité unique, appliqué à toutes les
//   réponses JSON de l'API (réglage Express `json replacer`) : ces champs ne sortent jamais du serveur, y compris
//   depuis une future route. Aucun impact sur la connexion : la base et le code serveur gardent la valeur.
//
const SECRET_KEYS: ReadonlySet<string> = new Set(['passwordHash', 'twoFactorSecretEnc', 'backupCodesHash']);

export function hideSecretsReplacer(key: string, value: unknown): unknown {
  return SECRET_KEYS.has(key) ? undefined : value;
}
