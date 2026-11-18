// web/app/(public)/confidentialite/page.tsx
//
// v2.0 — 🔥 CORRIGÉ (multi-associations) : la politique était écrite en dur pour « L.C.D. » et s'affichait
//   chez TOUTES les associations clientes (chaque nouvel adhérent acceptait la politique d'une autre
//   association). Elle affiche désormais le MODÈLE UNIQUE de la plateforme avec les variables de
//   l'association du domaine courant (module backend legal-profile). Pour LCD, le texte reste identique.
//
// v1.1 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
import React from 'react';
import { LegalPublicPage } from '../../../components/legal/LegalPublicPage';

export default function PolitiqueConfidentialitePage() {
  return <LegalPublicPage kind="privacy" />;
}
