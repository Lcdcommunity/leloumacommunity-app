// web/app/login/page.tsx
// v+ — 🆕 Identifiant prérempli quand on arrive d'une inscription refusée.
//
// v1.6 — 🆕 CONNEXION PAR E-MAIL OU TÉLÉPHONE ; avec un mot de passe provisoire (donné par un admin), on choisit
//   et confirme le sien avant d'entrer.
//
// v1.5 — 📱 FORMULAIRE SANS DÉFILEMENT SUR MOBILE : bandeau compact (PageHero `compact`), carte et
//   champs resserrés, sélecteur de langue replacé en haut à droite de la carte (ne prend plus de
//   ligne), logo 72 px, pied de page et aide plus serrés. Bureau (> 640 px) : seul le logo passe de
//   88 à 72 px. Fonctionnement, champs et traductions inchangés.
//
// v1.4 — 🌙 MODE SOMBRE (page de connexion) : la page avait sa propre palette (--text-deep, --text-muted,
//   --floa-*, dégradé de fond en bleus clairs) qui ne suivait pas le mode sombre : titres et libellés
//   sombres sur la carte sombre, champs clairs au texte illisible. Ajout d'une palette .dark locale
//   (textes clairs, champs translucides, fond sombre, remplissage automatique lisible). Mode clair inchangé.
//
// v1.3 — 🌍 LANGUES : fr · en · pt · ff (espagnol et arabe retirés, plus de mode RTL). Le choix
//   passe par changeAppLanguage() (mémorisé sur l'appareil, appliqué à toute l'application,
//   saisies conservées) ; liste des langues centralisée dans lib/languages.ts.
//
// v1.2 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
//
// v1.1 — 🔒 Message « déconnecté pour inactivité » : /login?reason=idle (redirection
//   de la déconnexion automatique) affiche un avis dans le bandeau d'erreur existant.
//
'use client';

import { FormEvent, useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { AdaptiveLogo } from '../../components/AdaptiveLogo';
import PageHero from '../../components/PageHero';
import { login, firstPassword, needsNewPassword } from '../../lib/auth';
import { api } from '../../lib/api-client';
import { useTranslation } from 'react-i18next';
import i18n, { changeAppLanguage } from '../../lib/i18n';
import { LANGUAGES } from '../../lib/languages';
import { takeIdentifier } from '../../lib/login-prefill';

export const dynamic = 'force-dynamic';


const FOLDS_TOTAL = 14;

export default function LoginPage() {
  const router = useRouter();
  const { t } = useTranslation();

  const [email, setEmail]           = useState('');
  const [password, setPassword]     = useState('');
  const [error, setError]           = useState<string | null>(null);
  // Mot de passe provisoire (donné par un admin) : on demande le nouveau avant d'ouvrir la session.
  const [mustChange, setMustChange] = useState<{ firstName: string } | null>(null);
  const [newPwd, setNewPwd]         = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');

  // Arrivée depuis une inscription refusée : l'identifiant est déjà rempli.
  useEffect(() => {
    const identifier = takeIdentifier();
    if (identifier) queueMicrotask(() => setEmail(identifier));
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('reason') === 'idle') {
      queueMicrotask(() =>
        setError("Tu as été déconnecté(e) après une période d'inactivité. Reconnecte-toi pour continuer."),
      );
    }
  }, []);
  const [loading, setLoading]       = useState(false);
  const [mounted, setMounted]       = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showCurtain, setShowCurtain]   = useState(false);
  const [curtainOpen, setCurtainOpen]   = useState(false);
  const [helpOpen, setHelpOpen]     = useState(false);
  const timerRef = useRef<number | null>(null);

  const [currentLang, setCurrentLang] = useState<string>('fr');
  const isRTL = false; // 🌍 RTL retiré avec l'arabe (langues : fr · en · pt · ff)

  const [theme, setTheme] = useState<{
    name: string; legalName: string | null; code: string | null; logoUrl: string | null;
    primary: string; secondary: string; fontFamily: string;
    phone: string | null; email: string | null; websiteUrl: string | null;
    addressLine1: string | null; addressLine2: string | null; postalCode: string | null;
    city: string | null; country: string | null;
  }>({
    name: 'Console Grand Chef',
    legalName: null,
    code: null,
    // Valeur par défaut avant résolution du thème (ou si aucune association
    // ne correspond au domaine, ex. dkmoney.store lui-même) : le logo
    // AssoGlobal plutôt qu'un cercle vide/placeholder cassé.
    logoUrl: 'https://res.cloudinary.com/gltn9eo4/image/upload/c_crop,g_north,w_700,h_700/v1787347750/logo.png',
    primary: '#1A56DB', secondary: '#1E40AF',
    fontFamily: "'DM Sans', sans-serif",
    phone: null, email: null, websiteUrl: null,
    addressLine1: null, addressLine2: null, postalCode: null,
    city: null, country: null,
  });

  useEffect(() => {
    queueMicrotask(() => setMounted(true));
    if (i18n.isInitialized) {
      const detectedLang =
        i18n.language ||
        (typeof localStorage !== 'undefined' ? localStorage.getItem('i18nextLng') : null) ||
        'fr';
      queueMicrotask(() => setCurrentLang(detectedLang));
    }
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  const handleLanguageChanged = useCallback((lng: string) => {
    setCurrentLang(lng);
    document.documentElement.lang = lng;
    document.documentElement.dir = 'ltr';
  }, []);

  useEffect(() => {
    i18n.on('languageChanged', handleLanguageChanged);
    return () => { i18n.off('languageChanged', handleLanguageChanged); };
  }, [handleLanguageChanged]);

  useEffect(() => {
    const fetchTheme = async () => {
      const urlParams = new URLSearchParams(window.location.search);
      const codeParam   = urlParams.get('code')   || undefined;
      const domainParam = urlParams.get('domain') || undefined;
      const currentDomain = !codeParam && !domainParam ? window.location.hostname : undefined;
      if (currentDomain === 'localhost' || currentDomain === 'votre-domaine-principal.com') return;

      try {
        const data = await api.getPublicTheme(domainParam || currentDomain, codeParam);
        if (data) {
          setTheme({
            name: data.name,
            legalName: data.legalName || null,
            code: data.code || null,
            logoUrl: data.logoUrl || null,
            primary: data.themeColors?.primary || '#1A56DB',
            secondary: data.themeColors?.secondary || '#1E40AF',
            fontFamily: data.fontFamily || "'DM Sans', sans-serif",
            phone: data.phone,
            email: data.email,
            websiteUrl: data.websiteUrl,
            addressLine1: data.addressLine1,
            addressLine2: data.addressLine2,
            postalCode: data.postalCode,
            city: data.city,
            country: data.country,
          });
        }
      } catch (err) {
        // Aucune association ne correspond à ce domaine (Grand Chef, ou
        // instance sans domaine configuré) — identité neutre conservée.
        console.warn('Thème personnalisé non trouvé.', err);
      }
      // 🔥 RETIRÉ : chargement des documents publics (api.getPublicDocuments).
      // Les documents ne sont désormais accessibles qu'une fois connecté,
      // via /member/documents — plus aucune fuite sur la page de connexion.
    };
    fetchTheme();
  }, []);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.lang = currentLang;
    document.documentElement.dir  = isRTL ? 'rtl' : 'ltr';
  }, [currentLang, isRTL, mounted]);

  const handleLanguageChange = async (lang: string) => {
    try {
      await changeAppLanguage(lang, { byUser: true });
    } catch (err) { console.error('Erreur changement langue:', err); }
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res  = await login(email, password);
      if (needsNewPassword(res)) {
        setMustChange({ firstName: res.firstName });
        setLoading(false);
        return;
      }
      enter(res.user?.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('login.error', 'Identifiants incorrects.'));
      setLoading(false);
    }
  }

  /** Rideau d'accueil puis redirection vers l'espace du rôle. */
  function enter(role?: string) {
    setShowCurtain(true);
    setCurtainOpen(false);
    let target = '/dashboard';
    if      (role === 'SYSTEM_ADMIN')  target = '/system-admin';
    else if (role === 'SUPER_ADMIN')   target = '/super-admin';
    else if (role === 'ANTENNA_ADMIN') target = '/admin';
    else if (role === 'MEMBER')        target = '/member';
    timerRef.current = window.setTimeout(() => setCurtainOpen(true),        1500) as unknown as number;
    timerRef.current = window.setTimeout(() => router.replace(target),      4500) as unknown as number;
  }

  async function onSubmitNewPassword(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPwd.length < 8) { setError(t('login.passwordTooShort', '8 caractères au minimum.')); return; }
    if (newPwd !== confirmPwd) { setError(t('login.passwordMismatch', 'Les deux mots de passe ne sont pas identiques.')); return; }
    setLoading(true);
    try {
      const res = await firstPassword(email, password, newPwd);
      enter(res.user?.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('login.error', 'Identifiants incorrects.'));
      setLoading(false);
    }
  }

  const curtainFolds = Array.from({ length: FOLDS_TOTAL }, (_, i) => {
    const goLeft     = i < FOLDS_TOTAL / 2;
    const distCenter = Math.abs(i - (FOLDS_TOTAL / 2 - 0.5));
    return { id: i, goLeft, openDelay: distCenter * 0.12 };
  });

  const fullAddress = [theme.addressLine1, theme.addressLine2, theme.postalCode, theme.city, theme.country]
    .filter(Boolean)
    .join(', ');

  const hasContactInfo = Boolean(
    theme.email || theme.phone || fullAddress || theme.websiteUrl || theme.code ||
    (theme.legalName && theme.legalName !== theme.name)
  );

  // Grand Chef n'est pas une association à "rejoindre" — le CTA d'inscription
  // ne concerne que les vraies associations utilisant la plateforme.
  const isGrandChefDomain = mounted && typeof window !== 'undefined' &&
    ['dkmoney.store', 'www.dkmoney.store'].includes(window.location.hostname);

  if (!mounted) return null;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@400;500;700&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        :root {
          --floa-blue:   ${theme.primary};
          --floa-dark:   ${theme.secondary};
          --floa-mid:    color-mix(in srgb, ${theme.primary} 70%, white);
          --floa-sky:    color-mix(in srgb, ${theme.primary} 25%, white);
          --floa-bg:     color-mix(in srgb, ${theme.primary} 18%, white);
          --floa-light:  color-mix(in srgb, ${theme.primary} 8%, white);
          --floa-accent:       var(--floa-blue);
          --floa-accent-hover: var(--floa-dark);
          --font-main:   ${theme.fontFamily};
          --text-deep:   #1E3A8A;
          --text-muted:  #64748B;
          --error:       #DC2626;
          --gold-accent: #D4AF37;
        }

        .lp-root {
          font-family: var(--font-main);
          min-height: 70svh;
          background: linear-gradient(160deg, var(--floa-sky) 0%, var(--floa-bg) 35%, #BFDBFE 65%, #93C5FD 100%);
          display: flex; align-items: flex-start; justify-content: center;
          position: relative; overflow: hidden; padding: 3rem 1.5rem 3rem;
        }

        .lp-orb { position: absolute; border-radius: 50%; filter: blur(90px); pointer-events: none; z-index: 0; }
        .lp-orb-1 { width: 500px; height: 500px; background: radial-gradient(circle, rgba(59,130,246,0.28) 0%, transparent 70%); top: -180px; right: -120px; }
        .lp-orb-2 { width: 380px; height: 380px; background: radial-gradient(circle, rgba(30,64,175,0.18) 0%, transparent 70%); bottom: -120px; left: -60px; }
        .lp-orb-3 { width: 260px; height: 260px; background: radial-gradient(circle, rgba(147,197,253,0.35) 0%, transparent 70%); top: 40%; left: 10%; }

        .lp-card {
          position: relative; z-index: 10;
          width: 100%; max-width: 480px;
          background: var(--bgw-96, rgba(255,255,255,0.96));
          backdrop-filter: blur(28px);
          border-radius: 32px;
          padding: clamp(2rem, 5vw, 3.5rem);
          box-shadow: 0 32px 64px rgba(30,58,138,0.18), 0 4px 16px rgba(59,130,246,0.12), 0 0 0 1px rgba(255,255,255,0.8) inset;
          opacity: 0; transform: translateY(20px);
          transition: all 0.7s cubic-bezier(.22,1,.36,1);
        }
        .lp-card.visible { opacity: 1; transform: translateY(0); }

        .lp-lang-corner {
          display: flex;
          justify-content: ${isRTL ? 'flex-start' : 'flex-end'};
          margin-bottom: 1.25rem;
        }
        .lp-lang-select {
          appearance: none;
          background: rgba(239,246,255,0.9);
          border: 1.5px solid rgba(59,130,246,0.25);
          border-radius: 12px;
          padding: 0.45rem 1.8rem 0.45rem 0.6rem;
          font-size: 0.75rem; font-weight: 700; color: var(--text-deep);
          cursor: pointer; direction: ltr; transition: border-color .2s;
        }
        .lp-lang-select:hover { border-color: var(--floa-mid); }

        .lp-logo-wrap { display: flex; flex-direction: column; align-items: center; margin-bottom: 2rem; gap: 1.5rem; }
        .lp-logo-box {
          width: 88px; height: 88px; padding: 4px;
          background: linear-gradient(135deg, var(--floa-mid), var(--floa-dark));
          border-radius: 50%;
          box-shadow: 0 8px 24px rgba(59,130,246,0.35);
        }
        .lp-logo-inner { width: 100%; height: 100%; background: var(--bg-ffffff, white); border-radius: 50%; overflow: hidden; position: relative; }

        .lp-title {
          font-family: 'Cormorant Garamond', serif;
          font-size: clamp(1.9rem, 4vw, 2.3rem);
          font-weight: 700; color: var(--text-deep); text-align: center; line-height: 1.25;
        }
        .lp-title span { display: block; color: var(--floa-accent); font-size: 0.9em; margin-top: 0.4rem; font-weight: 600; font-family: var(--font-main); }

        .lp-newpwd { animation: lp-newpwd-in .45s cubic-bezier(.22,1,.36,1); }
        @keyframes lp-newpwd-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        .lp-newpwd-intro { text-align: center; color: var(--text-deep); font-size: 0.95rem; margin-bottom: 1rem; line-height: 1.5; }
        .lp-newpwd-intro span { display: block; color: var(--text-muted); font-size: 0.8rem; margin-top: 0.3rem; }
        .lp-field { margin-bottom: 1.25rem; }
        .lp-label {
          display: block; font-size: 0.72rem; font-weight: 700;
          text-transform: uppercase; letter-spacing: 0.07em;
          color: var(--text-deep); margin-bottom: 0.5rem;
          text-align: ${isRTL ? 'right' : 'left'};
        }
        .lp-input-wrap { position: relative; }
        .lp-input {
          width: 100%; height: 54px;
          background: var(--floa-light);
          border: 1.5px solid rgba(59,130,246,0.18);
          border-radius: 14px; padding: 0 1.25rem;
          font-size: 0.95rem; color: var(--text-deep); outline: none;
          text-align: ${isRTL ? 'right' : 'left'};
          direction: ${isRTL ? 'rtl' : 'ltr'};
          transition: border-color .2s, box-shadow .2s;
        }
        .lp-input:focus { border-color: var(--floa-mid); box-shadow: 0 0 0 4px rgba(59,130,246,0.1); background: var(--bg-ffffff, white); }
        .lp-input::placeholder { color: var(--fg-94a3b8, #94A3B8); }
        .lp-toggle-btn {
          position: absolute; top: 50%; transform: translateY(-50%);
          ${isRTL ? 'left: 1rem;' : 'right: 1rem;'}
          background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1.2rem;
        }

        .lp-forgot { text-align: ${isRTL ? 'left' : 'right'}; margin-top: 0.5rem; }
        .lp-forgot a { font-size: 0.75rem; color: var(--floa-accent); text-decoration: none; font-weight: 600; }
        .lp-forgot a:hover { text-decoration: underline; }

        .lp-btn {
          width: 100%; height: 54px;
          background: linear-gradient(135deg, var(--floa-blue), var(--floa-dark));
          color: white; border: none; border-radius: 14px;
          font-size: 1rem; font-weight: 700; cursor: pointer; margin-top: 1.5rem;
          display: flex; align-items: center; justify-content: center;
          box-shadow: 0 6px 20px rgba(26,86,219,0.35);
          transition: all .2s; letter-spacing: 0.01em;
        }
        .lp-btn:hover:not(:disabled) { filter: brightness(0.92); box-shadow: 0 8px 28px rgba(26,86,219,0.45); transform: translateY(-1px); }
        .lp-btn:active:not(:disabled) { transform: scale(0.99); }
        .lp-btn:disabled { opacity: 0.7; cursor: not-allowed; }

        .lp-error {
          background: var(--bg-fef2f2, #FEF2F2); border: 1px solid var(--bd-fecaca, #FECACA); padding: 0.8rem 1rem;
          color: var(--error); font-size: 0.82rem; border-radius: 12px; margin-bottom: 1.5rem;
          display: flex; align-items: center; gap: 0.6rem;
        }

        .lp-footer {
          margin-top: 2rem; padding-top: 1.5rem;
          border-top: 1px solid rgba(59,130,246,0.12);
          text-align: center;
        }
        .lp-footer p { font-size: 0.85rem; color: var(--text-muted); margin-bottom: 0.8rem; }
        .lp-signup-link {
          display: inline-flex; align-items: center; gap: 0.5rem;
          color: var(--floa-accent); font-weight: 700; text-decoration: none;
          font-size: 0.92rem; transition: color .15s;
        }
        .lp-signup-link:hover { color: var(--floa-accent-hover); }

        .lp-help-section {
          margin-top: 1.5rem;
          padding-top: 1.25rem;
          border-top: 1px solid rgba(59,130,246,0.07);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.85rem;
        }

        .lp-help-toggle {
          display: inline-flex; align-items: center; gap: 7px;
          padding: 0.5rem 1rem; border-radius: 99px;
          background: rgba(59,130,246,0.06);
          border: 1px solid rgba(59,130,246,0.15);
          color: var(--text-deep);
          font-family: var(--font-main); font-size: 0.78rem; font-weight: 700;
          cursor: pointer; transition: background .15s, border-color .15s, box-shadow .15s;
          outline: none;
        }
        .lp-help-toggle:hover {
          background: rgba(59,130,246,0.1);
          border-color: rgba(59,130,246,0.3);
          box-shadow: 0 2px 10px rgba(59,130,246,0.12);
        }
        .lp-help-toggle.open {
          background: rgba(59,130,246,0.1);
          border-color: rgba(59,130,246,0.3);
          color: var(--floa-accent);
        }
        .lp-help-chevron {
          transition: transform 0.25s cubic-bezier(0.4,0,0.2,1);
        }
        .lp-help-toggle.open .lp-help-chevron {
          transform: rotate(180deg);
        }

        .lp-help-panel {
          width: 100%;
          overflow: hidden;
          max-height: 0;
          opacity: 0;
          transition: max-height 0.3s ease, opacity 0.25s ease;
        }
        .lp-help-panel.open {
          max-height: 340px;
          opacity: 1;
        }
        .lp-help-panel-inner {
          display: flex; flex-direction: column; gap: 6px;
          background: rgba(59,130,246,0.04);
          border: 1px solid rgba(59,130,246,0.1);
          border-radius: 16px;
          padding: 0.9rem 1rem;
        }
        .lp-contact-row {
          display: flex; align-items: center; gap: 8px;
          font-size: 0.78rem; color: var(--text-muted);
        }
        .lp-contact-icon {
          width: 26px; height: 26px; border-radius: 8px; flex-shrink: 0;
          background: rgba(59,130,246,0.1);
          display: flex; align-items: center; justify-content: center;
          color: var(--floa-accent);
        }
        .lp-contact-link {
          color: var(--text-deep); font-weight: 600; text-decoration: none;
          font-size: 0.78rem;
          transition: color .15s;
        }
        .lp-contact-link:hover { color: var(--floa-accent); }

        .spinner {
          width: 20px; height: 20px;
          border: 2.5px solid rgba(255,255,255,0.3); border-top-color: #fff;
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }

        .tc-container { position: fixed; inset: 0; z-index: 9999; pointer-events: none; overflow: hidden; }
        .tc-emblem {
          position: fixed; inset: 0; z-index: 10000;
          display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.5rem;
          opacity: 1; transform: scale(1);
          transition: opacity 0.8s ease, transform 0.8s ease;
        }
        .tc-emblem--fade { opacity: 0; transform: scale(1.15); }
        .tc-logo-wrap {
          width: 140px; height: 140px;
          background: var(--bg-ffffff, white); border-radius: 50%; padding: 12px;
          box-shadow: 0 15px 40px rgba(0,0,0,0.5), inset 0 0 10px rgba(0,0,0,0.1);
          border: 4px solid var(--gold-accent); position: relative;
        }
        .tc-text {
          font-family: 'Cormorant Garamond', serif; font-size: 3rem; font-weight: 700;
          color: var(--gold-accent); letter-spacing: 0.18em; text-transform: uppercase;
          text-shadow: 0 4px 15px rgba(0,0,0,0.6);
          animation: tc-pulse 2s ease-in-out infinite alternate;
        }
        @keyframes tc-pulse {
          from { opacity: 0.85; text-shadow: 0 4px 10px rgba(0,0,0,0.4); }
          to   { opacity: 1;    text-shadow: 0 6px 20px rgba(0,0,0,0.7); }
        }
        .tc-fold {
          position: absolute; top: -10px; bottom: 0;
          transform-origin: top center;
          box-shadow: 4px 0 20px rgba(0,0,0,0.4);
          will-change: transform, opacity;
        }
        .tc-fabric {
          position: absolute; inset: 0;
          background: linear-gradient(90deg, var(--floa-dark) 0%, var(--floa-blue) 30%, var(--floa-mid) 65%, var(--floa-dark) 100%);
          box-shadow: inset 5px 0 15px rgba(0,0,0,0.4), inset -5px 0 15px rgba(0,0,0,0.4);
          border-bottom: 15px solid var(--gold-accent);
        }
        .tc-fabric::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(255,255,255,0.08) 0%, transparent 100%); }
        .tc-fold--open[data-go="left"]  { animation: tc-open-left  2.6s cubic-bezier(0.65,0,0.25,1) both; }
        .tc-fold--open[data-go="right"] { animation: tc-open-right 2.6s cubic-bezier(0.65,0,0.25,1) both; }
        @keyframes tc-open-left {
          0%   { transform: scaleX(1) translateX(0) skewX(0);             opacity: 1; }
          15%  { transform: scaleX(1.03) translateX(2px) skewX(0);        opacity: 1; }
          45%  { transform: scaleX(0.4) translateX(-15vw) skewX(8deg);    opacity: 0.9; }
          100% { transform: scaleX(0.04) translateX(-120vw) skewX(15deg); opacity: 0; }
        }
        @keyframes tc-open-right {
          0%   { transform: scaleX(1) translateX(0) skewX(0);             opacity: 1; }
          15%  { transform: scaleX(1.03) translateX(-2px) skewX(0);       opacity: 1; }
          45%  { transform: scaleX(0.4) translateX(15vw) skewX(-8deg);    opacity: 0.9; }
          100% { transform: scaleX(0.04) translateX(120vw) skewX(-15deg); opacity: 0; }
        }


        /* ── 🌙 MODE SOMBRE : palette locale de la page (la classe .dark est posée sur <html>) ── */
        .dark {
          --floa-sky:    color-mix(in srgb, ${theme.primary} 30%, #0B1220);
          --floa-bg:     color-mix(in srgb, ${theme.primary} 20%, #0B1220);
          --floa-light:  rgba(255,255,255,0.07);
          --floa-accent:       color-mix(in srgb, ${theme.primary} 30%, #9EC5FF);
          --floa-accent-hover: color-mix(in srgb, ${theme.primary} 15%, #D3E5FF);
          --text-deep:   #E8EEFB;
          --text-muted:  #A5B1C8;
          --error:       #F87171;
        }
        .dark .lp-root { background: linear-gradient(160deg, var(--floa-sky) 0%, var(--floa-bg) 45%, #0B1220 100%); }
        .dark .lp-orb-1 { background: radial-gradient(circle, rgba(59,130,246,0.18) 0%, transparent 70%); }
        .dark .lp-orb-2 { background: radial-gradient(circle, rgba(30,64,175,0.22) 0%, transparent 70%); }
        .dark .lp-orb-3 { background: radial-gradient(circle, rgba(147,197,253,0.10) 0%, transparent 70%); }
        .dark .lp-lang-select { background: rgba(255,255,255,0.08); border-color: rgba(147,197,253,0.3); }
        .dark .lp-input { border-color: rgba(147,197,253,0.25); caret-color: var(--text-deep); }
        .dark .lp-input:focus { border-color: var(--floa-accent); box-shadow: 0 0 0 4px rgba(147,197,253,0.15); }
        /* Remplissage automatique du navigateur : texte lisible (sinon texte clair sur fond clair) */
        .dark .lp-input:-webkit-autofill,
        .dark .lp-input:-webkit-autofill:hover,
        .dark .lp-input:-webkit-autofill:focus {
          -webkit-text-fill-color: var(--text-deep);
          box-shadow: 0 0 0 1000px #1B2438 inset;
          transition: background-color 9999s ease-out 0s;
        }
        /* vague du bandeau (PageHero) : se fond dans le fond sombre */
        .dark path[fill="#EFF6FF"] { fill: var(--floa-sky); }

        @media (max-width: 480px) {
          .lp-root { padding: 2rem 0 3rem; background: linear-gradient(160deg, var(--floa-sky) 0%, #BFDBFE 50%, #93C5FD 100%); }
          .lp-card { border-radius: 28px; background: var(--bgw-95, rgba(255,255,255,0.95)); box-shadow: none; margin: 0 1rem; }
          .lp-orb { display: none; }
          .tc-logo-wrap { width: 110px; height: 110px; }
          .tc-text { font-size: 2.2rem; }
        }

        /* ── 📱 Compact : tout le formulaire visible sans défiler (téléphones) ── */
        @media (max-width: 640px) {
          .lp-root { min-height: calc(100svh - 150px); padding: 0.9rem 0 1.4rem; }
          .lp-card { padding: 1.1rem 1.15rem 1rem; border-radius: 24px; margin: 0 0.85rem; }
          .lp-lang-corner { position: absolute; top: 0.7rem; ${isRTL ? 'left' : 'right'}: 0.8rem; margin: 0; z-index: 3; }
          .lp-lang-select { padding: 0.3rem 1.5rem 0.3rem 0.5rem; font-size: 0.7rem; border-radius: 10px; }
          .lp-logo-wrap { margin-bottom: 0.85rem; gap: 0.55rem; }
          .lp-title { font-size: 1.5rem; line-height: 1.15; }
          .lp-title span { margin-top: 0.1rem; }
          .lp-title small { margin-top: 0.25rem !important; }
          .lp-field { margin-bottom: 0.8rem; }
          .lp-label { margin-bottom: 0.3rem; font-size: 0.68rem; }
          .lp-input { height: 46px; font-size: 0.92rem; border-radius: 12px; }
          .lp-forgot { margin-top: 0.3rem; }
          .lp-btn { height: 48px; margin-top: 0.85rem; font-size: 0.95rem; }
          .lp-error { margin-bottom: 0.8rem; padding: 0.6rem 0.8rem; }
          .lp-footer { margin-top: 0.9rem; padding-top: 0.75rem; }
          .lp-footer p { margin-bottom: 0.3rem; font-size: 0.8rem; }
          .lp-help-section { margin-top: 0.7rem; padding-top: 0.7rem; gap: 0.6rem; }
          .lp-help-toggle { padding: 0.4rem 0.85rem; }
        }
      `}</style>

      <PageHero
        crumbs={[{ label: 'Accueil', href: '/' }, { label: 'Connexion' }]}
        title={t('login.heroTitle', 'Bienvenue')}
        description={t('login.heroDesc', `Accédez à votre espace sécurisé ${theme.name}.`)}
        primaryColor={theme.primary}
        secondaryColor={theme.secondary}
        waveColor="#EFF6FF"
        logoUrl={theme.logoUrl}
        compact
      />

      {showCurtain && (
        <div className="tc-container" aria-hidden>
          <div className={`tc-emblem ${curtainOpen ? 'tc-emblem--fade' : ''}`}>
            {theme.logoUrl && (
              <div className="tc-logo-wrap">
                <Image src={theme.logoUrl} alt="Emblème" fill style={{ objectFit: 'contain', padding: '8px' }} unoptimized />
              </div>
            )}
            <div className="tc-text">BIENVENUE</div>
          </div>
          {curtainFolds.map((fold) => (
            <div
              key={fold.id}
              className={`tc-fold ${curtainOpen ? 'tc-fold--open' : ''}`}
              data-go={fold.goLeft ? 'left' : 'right'}
              style={{
                left: `${(fold.id / FOLDS_TOTAL) * 100}%`,
                width: `${100 / FOLDS_TOTAL + 0.5}%`,
                animationDelay: curtainOpen ? `${fold.openDelay}s` : '0s',
              }}
            >
              <div className="tc-fabric" />
            </div>
          ))}
        </div>
      )}

      <div className="lp-root" dir={isRTL ? 'rtl' : 'ltr'}>
        <div className="lp-orb lp-orb-1" />
        <div className="lp-orb lp-orb-2" />
        <div className="lp-orb lp-orb-3" />

        <div className={`lp-card ${mounted ? 'visible' : ''}`}>

          <div className="lp-lang-corner">
            <select translate="no" className="lp-lang-select" value={currentLang} onChange={(e) => handleLanguageChange(e.target.value)}>
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>{lang.flag} {lang.label}</option>
              ))}
            </select>
          </div>

          <div className="lp-logo-wrap">
  <AdaptiveLogo src={theme.logoUrl} alt={`Logo ${theme.name}`} size={72} />
  <h1 className="lp-title">
    {t('login.welcome', 'Bienvenue dans votre')}
    <span>{t('login.secureSpace', 'Espace sécurisé')}</span>
    <small style={{ display: 'block', fontSize: '0.6em', marginTop: '0.5rem', fontWeight: 500, opacity: 0.75, color: 'var(--text-muted)' }}>
      {theme.name.toUpperCase()}
    </small>
  </h1>
</div>

          {error && (
            <div className="lp-error">
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
                <circle cx="12" cy="12" r="10" /><path strokeLinecap="round" d="M12 8v4m0 4h.01" />
              </svg>
              {error}
            </div>
          )}

          {mustChange ? (
          <form onSubmit={onSubmitNewPassword} className="lp-newpwd">
            <p className="lp-newpwd-intro">
              <strong>{mustChange.firstName}</strong> — {t('login.newPasswordTitle', 'Choisissez votre mot de passe')}
              <span>{t('login.newPasswordText', 'Le mot de passe reçu est provisoire. Choisissez le vôtre pour continuer.')}</span>
            </p>
            <div className="lp-field">
              <label className="lp-label">{t('login.newPassword', 'Nouveau mot de passe')}</label>
              <div className="lp-input-wrap">
                <input className="lp-input" type={showPassword ? 'text' : 'password'} value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)} required minLength={8} autoComplete="new-password" autoFocus />
                <button type="button" className="lp-toggle-btn" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? '🙈' : '👁️'}
                </button>
              </div>
            </div>
            <div className="lp-field">
              <label className="lp-label">{t('login.confirmPassword', 'Confirmez le mot de passe')}</label>
              <div className="lp-input-wrap">
                <input className="lp-input" type={showPassword ? 'text' : 'password'} value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)} required autoComplete="new-password" />
              </div>
            </div>
            <button type="submit" className="lp-btn" disabled={loading}>
              {loading ? <div className="spinner" /> : t('login.saveAndContinue', 'Enregistrer et continuer')}
            </button>
          </form>
          ) : (
          <form onSubmit={onSubmit}>
            <div className="lp-field">
              <label className="lp-label">{t('login.identifierLabel', 'E-mail ou téléphone')}</label>
              <div className="lp-input-wrap">
                <input
                  className="lp-input" type="text" value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('login.identifierPlaceholder', 'votre@email.com ou +33 6 12 34 56 78')}
                  required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                />
              </div>
            </div>
            <div className="lp-field">
              <label className="lp-label">{t('login.passwordLabel', 'Mot de passe')}</label>
              <div className="lp-input-wrap">
                <input
                  className="lp-input" type={showPassword ? 'text' : 'password'}
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••" required autoComplete="current-password"
                />
                <button type="button" className="lp-toggle-btn" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? '🙈' : '👁️'}
                </button>
              </div>
              <div className="lp-forgot">
                <Link href="/forgot-password">{t('login.forgotPassword', 'Mot de passe oublié ?')}</Link>
              </div>
            </div>
            <button type="submit" className="lp-btn" disabled={loading}>
              {loading ? <div className="spinner" /> : t('login.submitBtn', 'Accéder à mon espace')}
            </button>
          </form>
          )}

          {!isGrandChefDomain && (
            <footer className="lp-footer">
              <p>{t('login.notMember', 'Pas encore membre ?')}</p>
              <Link href="/signup" className="lp-signup-link">
                {t('login.joinCommunity', 'Rejoindre la communauté')}
              </Link>
            </footer>
          )}

          {hasContactInfo && (
            <div className="lp-help-section">
              <button
                className={`lp-help-toggle ${helpOpen ? 'open' : ''}`}
                onClick={() => setHelpOpen(v => !v)}
                aria-expanded={helpOpen}
                aria-label="Aide et assistance"
              >
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"/>
                  <path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3M12 17h.01"/>
                </svg>
                {t('login.helpBtn', 'Aide & Assistance')}
                <svg className="lp-help-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <path d="M19 9l-7 7-7-7"/>
                </svg>
              </button>

              <div className={`lp-help-panel ${helpOpen ? 'open' : ''}`} aria-hidden={!helpOpen}>
                <div className="lp-help-panel-inner">

                  {theme.legalName && theme.legalName !== theme.name && (
                    <div className="lp-contact-row">
                      <span className="lp-contact-icon">
                        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M5 21V7l7-4 7 4v14M9 9h.01M9 13h.01M15 9h.01M15 13h.01"/>
                        </svg>
                      </span>
                      <span style={{ color: 'var(--text-deep)', fontWeight: 600 }}>{theme.legalName}</span>
                    </div>
                  )}

                  {theme.code && (
                    <div className="lp-contact-row">
                      <span className="lp-contact-icon">
                        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M7 20l4-16m2 16l4-16M6 9h14M4 15h14"/>
                        </svg>
                      </span>
                      <span style={{ color: 'var(--text-deep)', fontWeight: 600 }}>{theme.code}</span>
                    </div>
                  )}

                  {theme.email && (
                    <div className="lp-contact-row">
                      <span className="lp-contact-icon">
                        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
                        </svg>
                      </span>
                      <a href={`mailto:${theme.email}`} className="lp-contact-link">{theme.email}</a>
                    </div>
                  )}

                  {theme.phone && (
                    <div className="lp-contact-row">
                      <span className="lp-contact-icon">
                        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498A1 1 0 0121 15.72V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/>
                        </svg>
                      </span>
                      <a href={`tel:${theme.phone}`} className="lp-contact-link">{theme.phone}</a>
                    </div>
                  )}

                  {theme.websiteUrl && (
                    <div className="lp-contact-row">
                      <span className="lp-contact-icon">
                        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                          <circle cx="12" cy="12" r="10"/><path strokeLinecap="round" strokeLinejoin="round" d="M2 12h20M12 2a15.3 15.3 0 010 20M12 2a15.3 15.3 0 000 20"/>
                        </svg>
                      </span>
                      <a href={theme.websiteUrl} target="_blank" rel="noopener noreferrer" className="lp-contact-link">
                        {theme.websiteUrl.replace(/^https?:\/\//, '')}
                      </a>
                    </div>
                  )}

                  {fullAddress && (
                    <div className="lp-contact-row">
                      <span className="lp-contact-icon">
                        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0zM15 11a3 3 0 11-6 0 3 3 0 016 0z"/>
                        </svg>
                      </span>
                      <span style={{ color: 'var(--text-deep)', fontWeight: 500 }}>{fullAddress}</span>
                    </div>
                  )}

                </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </>
  );
}