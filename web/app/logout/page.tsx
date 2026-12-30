// web/app/logout/page.tsx
//
// 🌙 MODE SOMBRE (correctif) : fonds clairs oubliés (dégradés, rgba quasi blancs, palettes locales) convertis en variables --bg-*/--bgc-* (palette dans app/theme-dark.css). Mode clair strictement identique.
//
// v1.2 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
//
// v1.1 — 🔥 CORRIGÉ (style) : le texte d'accessibilité « Déconnexion en cours… »
//   utilisait la classe Tailwind `sr-only` (Tailwind n'est pas installé dans ce
//   projet) : il s'affichait donc en clair derrière le rideau. Remplacé par un
//   masquage visuel inline (lisible par les lecteurs d'écran uniquement).
//
// v+ — 🆕 La plante qui sème une graine remplace le rideau (composant transitions/GrowingPlant).
// v+ — 🔒 CORRIGÉ : « Déconnexion » laissait les jetons dans le navigateur (la page appelait une route qui n'existe
//   pas côté web). La session est désormais révoquée sur le serveur et effacée.
'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../lib/api-client';
import { logout } from '../../lib/auth';
import { GrowingPlant } from '../../components/transitions/GrowingPlant';

export default function LogoutPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  const [theme, setTheme] = useState<{ name: string; logoUrl: string | null }>({
    name: 'Console Grand Chef',
    logoUrl: null,
  });
  
  const timerRef3 = useRef<number | null>(null);
  const timerRef4 = useRef<number | null>(null);

  // Marquer le montage côté client
  useEffect(() => {
    queueMicrotask(() => setMounted(true));
  }, []);

  // Charge l'identité (nom + logo) de l'association résolue par le domaine/code
  // courant — même convention que login/signup/verify-email. Grand Chef ou
  // domaine sans association correspondante : identité neutre conservée.
  useEffect(() => {
    const fetchTheme = async () => {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const codeParam = urlParams.get('code') || undefined;
        const domainParam = urlParams.get('domain') || undefined;
        const currentDomain = !codeParam && !domainParam ? window.location.hostname : undefined;

        if (currentDomain === 'localhost' || currentDomain === 'votre-domaine-principal.com') {
          return;
        }

        const data = await api.getPublicTheme(domainParam || currentDomain, codeParam);
        if (data) {
          setTheme({ name: data.name, logoUrl: data.logoUrl || null });
        }
      } catch (err) {
        console.warn('Thème personnalisé non trouvé.', err);
      }
    };
    fetchTheme();
  }, []);

  // Logique d'animation PUIS de déconnexion
  useEffect(() => {
    if (!mounted) return;
    let alive = true;

    // 🔥 La session est détruite à 3,5 s, quand l'animation couvre déjà l'écran :
    // Cela évite que les protections globales de l'app ne coupent l'animation prématurément.
    timerRef3.current = window.setTimeout(async () => {
      if (!alive) return;
      try {
        // Révoque la session sur le serveur ET efface les jetons gardés dans le navigateur.
        await logout();
      } catch (err) {
        console.warn('Erreur déconnexion réseau:', err);
      }
      document.cookie = 'accessToken=; path=/; expires=Thu, 01 Jan 1970 00:00:01 GMT;';
    }, 3500) as unknown as number;

    // Redirection finale vers la page de Login
    timerRef4.current = window.setTimeout(() => {
      if (alive) router.replace('/login');
    }, 4800) as unknown as number;

    return () => {
      alive = false;
      if (timerRef3.current) clearTimeout(timerRef3.current);
      if (timerRef4.current) clearTimeout(timerRef4.current);
    };
  }, [mounted, router]);

  if (!mounted) return <main className="min-h-screen" />;

  return (
    <main className="page-logout">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=DM+Sans:wght@500;700&display=swap');
        .page-logout { min-height: 100vh; min-height: 100dvh; background: var(--bg-f8fafc, #F8FAFC); }
      `}</style>
      <GrowingPlant variant="goodbye" name={theme.name} logoUrl={theme.logoUrl} duration={4400} />
    </main>
  );
}
