// web/app/(public)/mentions-legales/page.tsx
//
// v2.0 — 🔥 CORRIGÉ (multi-associations) : la page était écrite en dur pour LCD (nom, siège, contacts,
//   présidente, logo, mission, commissions…) et s'affichait donc chez TOUTES les associations clientes.
//   Elle affiche désormais le MODÈLE UNIQUE de la plateforme (hébergeurs, crédit du Grand Chef…) complété
//   des informations et sections libres de l'association du domaine courant (module backend legal-profile).
//   Pour LCD, le texte reste identique (valeurs reprises par prisma/scripts/initialiser-mentions-legales-lcd.sql).
//
// v1.1 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
import React from 'react';
import { LegalPublicPage } from '../../../components/legal/LegalPublicPage';

export default function MentionsLegalesPage() {
  return <LegalPublicPage kind="mentions" />;
}
