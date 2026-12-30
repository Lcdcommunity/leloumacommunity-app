// web/lib/login-prefill.ts
//
// v1.0 — 🆕 Identifiant transmis de l'inscription refusée vers « Se connecter » ou « Mot de passe oublié ».
//   Gardé dans l'onglet (sessionStorage), jamais dans l'adresse de la page ; lu une seule fois.
//
const KEY = 'loginPrefill';

export function rememberIdentifier(value: string): void {
  try {
    sessionStorage.setItem(KEY, value);
  } catch {
    /* stockage indisponible : la personne ressaisit */
  }
}

export function takeIdentifier(): string {
  try {
    const value = sessionStorage.getItem(KEY) ?? '';
    sessionStorage.removeItem(KEY);
    return value;
  } catch {
    return '';
  }
}
