//web/app/(protected)/super-admin/profile/page.tsx
//
// v1.3 — 🔥 CORRIGÉ (« le numéro de téléphone ne s'enregistre pas ») :
//   • le message de réussite ou d'erreur s'affichait en haut de page, hors écran sur téléphone : il est maintenant
//     fixé au-dessus du menu du bas et reste visible ; la réponse du serveur est comparée au numéro saisi ;
//   • un champ vidé n'était pas transmis (l'ancienne valeur revenait) : il est désormais réellement effacé ;
//   • profil et association sont enregistrés séparément : une erreur sur l'un n'est plus confondue avec l'autre ;
//   • le « Site web » n'était jamais enregistré (mauvais nom de champ) ;
//   • « Square Jean Macé » n'est plus coupé en « N° Square » ;
//   • champs verrouillés visuellement distincts, bouton « Modifier » aussi en haut de chaque fiche ;
//   • indicatif choisi d'après le pays, avertissement si le numéro est partagé, vérification par WhatsApp.
//
// v1.2 — 🔥 CORRIGÉ (multi-association) : fonctions, communes d'origine et pays viennent des listes de l'association
//   au lieu d'être écrits en dur ; ajout du village d'origine. La fonction officielle est désormais réellement
//   enregistrée par le serveur : plus de valeur par défaut « Super Administrateur » injectée dans le formulaire.
//
// 🌙 MODE SOMBRE (correctif) : fonds clairs oubliés (dégradés, rgba quasi blancs, palettes locales) convertis en variables --bg-*/--bgc-* (palette dans app/theme-dark.css). Mode clair strictement identique.
//
// v1.1 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
'use client';

import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { AppShell } from '../../../../components/layout/AppShell';
import { api, type FullUserProfile } from '../../../../lib/api-client';
import type { Association } from '../../../../types/association';
import { ListSelect } from '../../../../components/form-lists/ListSelect';
import { useFormLists } from '../../../../hooks/useFormLists';
import { PhoneInput } from '../../../../components/phone/PhoneInput';
import { PhoneStatus } from '../../../../components/phone/PhoneStatus';

type FlashMessage = { text: string; ok: boolean } | null;

const CURRENCIES = [
  { value: 'GNF', label: 'GNF — Franc guinéen' },
  { value: 'XOF', label: 'XOF — Franc CFA (UEMOA)' },
  { value: 'EUR', label: 'EUR — Euro' },
  { value: 'USD', label: 'USD — Dollar américain' },
];

/** Sépare « 12 bis … » en N° + voie, uniquement si l'adresse commence vraiment par un numéro. */
function splitAddress(line: string): [string, string] {
  const match = line.match(/^(\d+\S*)\s+(.*)/);
  return match ? [match[1], match[2]] : ['', line];
}

/** Chiffres significatifs d'un numéro : « +33… », « 0033… » et les espaces désignent le même. */
function phoneDigits(value?: string | null): string {
  return (value ?? '').replace(/\D/g, '').replace(/^00/, '');
}

function resolveMediaUrl(url?: string | null): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) return url;
  const fromEnv = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  const apiBase = fromEnv
    ? fromEnv.replace(/\/$/, '')
    : typeof window !== 'undefined'
      ? `http://${window.location.hostname}:3001/api`
      : 'http://localhost:3001/api';
  const base = apiBase.replace(/\/api$/, '');
  return url.startsWith('/') ? `${base}${url}` : `${base}/${url}`;
}

export default function SuperAdminProfilePage() {
  const [me, setMe] = useState<FullUserProfile | null>(null);
  const [association, setAssociation] = useState<Association | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isEditingAssoc, setIsEditingAssoc] = useState(false);
  const [savingAssoc, setSavingAssoc] = useState(false);
  const [message, setMessage] = useState<FlashMessage>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  // — Champs profil —
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  
  const [associationTitle, setAssociationTitle] = useState('');

  const [addrNum, setAddrNum] = useState('');
  const [addrLabel, setAddrLabel] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [city, setCity] = useState('');
  
  const [country, setCountry] = useState('');

  const [originSubPrefecture, setOriginSubPrefecture] = useState('');
  const [originVillage, setOriginVillage] = useState('');
  const { labelOf } = useFormLists();

  // — Champs association —
  const [assocName, setAssocName] = useState('');
  const [assocLegalName, setAssocLegalName] = useState('');
  const [assocRegNumber, setAssocRegNumber] = useState('');
  const [assocEmail, setAssocEmail] = useState('');
  const [assocPhone, setAssocPhone] = useState('');
  const [assocAddrNum, setAssocAddrNum] = useState('');
  const [assocAddrLabel, setAssocAddrLabel] = useState('');
  const [assocPostalCode, setAssocPostalCode] = useState('');
  const [assocCity, setAssocCity] = useState('');
  const [assocCountry, setAssocCountry] = useState('');
  const [assocCurrency, setAssocCurrency] = useState('GNF');
  const [assocWebsite, setAssocWebsite] = useState('');
  const [assocDescription, setAssocDescription] = useState('');

  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const [user, assocData] = await Promise.all([
          api.getMyProfile(),
          api.getAssociation().catch(() => null),
        ]);
        if (!isMounted) return;
        setMe(user);
        setAssociation(assocData);
        populateUserFields(user);
        populateAssocFields(assocData);
      } catch {
        if (!isMounted) return;
        setMessage({ text: 'Erreur lors du chargement des informations', ok: false });
      } finally {
        if (isMounted) setLoading(false);
      }
    })();
    return () => { isMounted = false; };
  }, []);

  useEffect(() => {
    return () => { if (avatarPreview?.startsWith('blob:')) URL.revokeObjectURL(avatarPreview); };
  }, [avatarPreview]);

  // Une réussite disparaît seule ; une erreur reste jusqu'à ce qu'on la ferme.
  useEffect(() => {
    if (!message?.ok) return;
    const timer = window.setTimeout(() => setMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [message]);

  function populateUserFields(user: FullUserProfile | null) {
    if (!user) return;
    setFirstName(user.firstName || '');
    setLastName(user.lastName || '');
    setPhone(user.phone || '');
    
    setAssociationTitle(user.associationTitle || user.function || '');

    const [num, label] = splitAddress(user.addressLine1 || '');
    setAddrNum(num);
    setAddrLabel(label);
    
    setPostalCode(user.postalCode || '');
    setCity(user.city || '');

    setCountry(user.country || '');
    setOriginSubPrefecture(user.originSubPrefecture || '');
    setOriginVillage(user.originVillage || '');
  }

  function populateAssocFields(assoc: Association | null) {
    if (!assoc) return;
    setAssocName(assoc.name || '');
    setAssocLegalName(assoc.legalName || assoc.name || '');
    setAssocRegNumber(assoc.registrationNumber || '');
    setAssocEmail(assoc.email || '');
    setAssocPhone(assoc.phone || '');
    const [num, label] = splitAddress(assoc.addressLine1 || '');
    setAssocAddrNum(num);
    setAssocAddrLabel(label);
    setAssocPostalCode(assoc.postalCode || '');
    setAssocCity(assoc.city || '');
    setAssocCountry(assoc.country || '');
    setAssocCurrency(assoc.defaultCurrency || 'GNF');
    setAssocWebsite(assoc.websiteUrl || '');
    setAssocDescription(assoc.description || '');
  }

  function startProfileEdit() {
    setMessage(null);
    setIsEditing(true);
  }

  function cancelProfileEdit() {
    populateUserFields(me);
    setIsEditing(false);
    setMessage(null);
    setAvatarPreview(null);
  }

  function startAssocEdit() {
    setMessage(null);
    setIsEditingAssoc(true);
  }

  function cancelAssocEdit() {
    populateAssocFields(association);
    setIsEditingAssoc(false);
    setMessage(null);
  }

  async function uploadAvatar(file: File) {
    setAvatarUploading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const res = await api.uploadAvatar(formData);
      const newUrl = res.avatarUrl ?? res.profilePhotoUrl ?? res.user?.avatarUrl ?? null;
      setMe(prev => prev ? { ...prev, avatarUrl: newUrl } : prev);
      setAvatarPreview(null);
      setMessage({ text: 'Photo de profil mise à jour !', ok: true });
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Échec du téléchargement.';
      setMessage({ text: errorMsg, ok: false });
      setAvatarPreview(null);
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleQuickAvatarChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { e.target.value = ''; setMessage({ text: 'Image trop volumineuse (max 5 Mo).', ok: false }); return; }
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) { e.target.value = ''; setMessage({ text: 'Format non supporté.', ok: false }); return; }
    if (avatarPreview?.startsWith('blob:')) URL.revokeObjectURL(avatarPreview);
    setAvatarPreview(URL.createObjectURL(file));
    await uploadAvatar(file);
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (!isEditing) return;
    setSaving(true);
    setMessage(null);

    try {
      const sentPhone = phone.trim();
      // Les chaînes vides sont transmises : elles effacent la valeur enregistrée.
      const userPayload: Partial<FullUserProfile> = {
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        phone: sentPhone,
        associationTitle: associationTitle.trim(),
        addressLine1: [addrNum.trim(), addrLabel.trim()].filter(Boolean).join(' '),
        postalCode: postalCode.trim(),
        city: city.trim(),
        country: country.trim(),
        originSubPrefecture: originSubPrefecture.trim(),
        originVillage: originVillage.trim(),
      };

      const updatedUser = await api.updateMyProfile(userPayload);
      setMe(updatedUser);
      populateUserFields(updatedUser);

      // Le serveur peut avoir ajouté l'indicatif : on compare la fin du numéro.
      const kept = sentPhone ? phoneDigits(updatedUser.phone).endsWith(phoneDigits(sentPhone).replace(/^0+/, '')) : !updatedUser.phone;
      if (!kept) {
        setMessage({ text: `Le serveur a gardé le numéro « ${updatedUser.phone || 'vide'} » au lieu de « ${sentPhone || 'vide'} ».`, ok: false });
        return;
      }
      setIsEditing(false);
      setMessage({ text: updatedUser.phone ? `Profil enregistré. Téléphone : ${updatedUser.phone}` : 'Profil enregistré.', ok: true });
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Erreur de sauvegarde';
      setMessage({ text: `Profil non enregistré : ${errorMsg}`, ok: false });
    } finally {
      setSaving(false);
    }
  }

  async function saveAssociation(e: FormEvent) {
    e.preventDefault();
    if (!isEditingAssoc) return;
    if (!association?.id) {
      setMessage({ text: "Les informations de l'association n'ont pas pu être chargées. Rechargez la page.", ok: false });
      return;
    }
    setSavingAssoc(true);
    setMessage(null);

    try {
      const updatedAssoc = await api.updateAssociation({
        name: assocName.trim() || undefined,
        legalName: assocLegalName.trim(),
        registrationNumber: assocRegNumber.trim(),
        email: assocEmail.trim(),
        phone: assocPhone.trim(),
        addressLine1: [assocAddrNum.trim(), assocAddrLabel.trim()].filter(Boolean).join(' '),
        postalCode: assocPostalCode.trim(),
        city: assocCity.trim(),
        country: assocCountry.trim(),
        defaultCurrency: assocCurrency || undefined,
        websiteUrl: assocWebsite.trim(),
        description: assocDescription.trim(),
      });
      setAssociation(updatedAssoc);
      populateAssocFields(updatedAssoc);
      setIsEditingAssoc(false);
      setMessage({ text: 'Association enregistrée.', ok: true });
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Erreur de sauvegarde';
      setMessage({ text: `Association non enregistrée : ${errorMsg}`, ok: false });
    } finally {
      setSavingAssoc(false);
    }
  }

  const displayAvatar = useMemo(
    () => avatarPreview ?? resolveMediaUrl(me?.avatarUrl ?? null),
    [avatarPreview, me?.avatarUrl],
  );

  const initials = `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase();

  if (loading) {
    return (
      <AppShell title="Profil Direction">
        <style>{`@keyframes saprfspin { to { transform: rotate(360deg); } }`}</style>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4rem', color: 'var(--fg-b91c1c, #B91C1C)', fontFamily: "'DM Sans', sans-serif", gap: '0.75rem' }}>
          <div style={{ width: 22, height: 22, border: '2.5px solid rgba(185,28,28,0.15)', borderTopColor: '#B91C1C', borderRadius: '50%', animation: 'saprfspin 0.8s linear infinite' }} />
          Chargement du profil global…
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Profil Direction">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@300;400;500;600;700&family=DM+Mono:wght@500&display=swap');

        .saprf-wrap { font-family: 'DM Sans', sans-serif; padding: clamp(1.25rem, 3vw, 2rem); max-width: 960px; margin: 0 auto; }

        .saprf-header-block { margin-bottom: 1.75rem; opacity: 0; transform: translateY(12px); animation: saprfin 0.55s 0.04s cubic-bezier(.22,1,.36,1) forwards; }
        .saprf-eyebrow { font-size: 0.67rem; font-weight: 700; letter-spacing: 0.13em; text-transform: uppercase; color: var(--fg-b91c1c, #B91C1C); margin-bottom: 0.4rem; display: flex; align-items: center; gap: 0.45rem; }        .saprf-eyebrow-dot { width: 6px; height: 6px; background: #DC2626; border-radius: 50%; animation: saprfpulse 2s ease-in-out infinite; }
        @keyframes saprfpulse { 0%,100% { opacity: 1; } 50% { opacity: .25; } }
        .saprf-page-title { font-family: 'Cormorant Garamond', serif; font-size: clamp(1.6rem, 3.5vw, 2.1rem); font-weight: 600; color: var(--fg-991b1b, #991B1B); letter-spacing: -0.025em; line-height: 1.1; }
        .saprf-page-title span { color: var(--fg-dc2626, #DC2626); }

        /* Hero */
        .saprf-hero { display: flex; align-items: center; gap: 1.5rem; flex-wrap: wrap; background: var(--bgw-95, rgba(255,255,255,0.95)); backdrop-filter: blur(16px); border-radius: 22px; border: 1px solid rgba(220,38,38,0.12); box-shadow: 0 4px 24px rgba(220,38,38,0.08), 0 1px 2px rgba(0,0,0,0.04); padding: 1.75rem; margin-bottom: 1.25rem; opacity: 0; transform: translateY(12px); animation: saprfin 0.55s 0.1s cubic-bezier(.22,1,.36,1) forwards; position: relative; overflow: hidden; }
        .saprf-hero::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px; background: linear-gradient(90deg, #991B1B, #DC2626, #FCA5A5); border-radius: 22px 22px 0 0; }
        .saprf-avatar-wrap { position: relative; flex-shrink: 0; width: 96px; height: 96px; }
        .saprf-avatar { width: 96px; height: 96px; border-radius: 22px; background: linear-gradient(145deg, #991B1B, #DC2626); display: flex; align-items: center; justify-content: center; color: white; font-family: 'Cormorant Garamond', serif; font-size: 2.3rem; font-weight: 700; box-shadow: 0 6px 20px rgba(220,38,38,0.30); overflow: hidden; }
        .saprf-avatar-spinner { position: absolute; inset: 0; border-radius: 22px; background: rgba(127,29,29,0.65); display: flex; align-items: center; justify-content: center; }
        .saprf-spinner-ring { width: 28px; height: 28px; border: 3px solid rgba(255,255,255,0.2); border-top-color: white; border-radius: 50%; animation: saprfspin 0.7s linear infinite; }
        .saprf-avatar-edit-btn { position: absolute; right: -6px; bottom: -6px; width: 38px; height: 38px; border-radius: 50%; border: 2px solid var(--bd-ffffff, #ffffff); background: linear-gradient(135deg, #991B1B, #DC2626); color: #ffffff; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 6px 18px rgba(220,38,38,0.28); transition: transform 0.18s, box-shadow 0.18s; }
        .saprf-avatar-edit-btn:hover { transform: translateY(-1px) scale(1.03); box-shadow: 0 8px 22px rgba(220,38,38,0.34); }
        .saprf-hidden-file-input { display: none; }
        .saprf-hero-info { flex: 1; min-width: 0; }
        .saprf-hero-name { font-family: 'Cormorant Garamond', serif; font-size: 1.75rem; font-weight: 700; color: var(--fg-991b1b, #991B1B); margin-bottom: 0.45rem; letter-spacing: -0.02em; }
        .saprf-hero-name em { color: var(--fg-dc2626, #DC2626); font-style: italic; }
        .saprf-hero-meta { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
        .saprf-role-tag { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.63rem; font-weight: 800; background: var(--bg-fef2f2, #FEF2F2); color: var(--fg-991b1b, #991B1B); padding: 0.28rem 0.7rem; border-radius: 99px; border: 1px solid var(--bd-fecaca, #FECACA); letter-spacing: 0.05em; text-transform: uppercase; }
        .saprf-role-dot { width: 5px; height: 5px; background: #DC2626; border-radius: 50%; }
        .saprf-assoc-tag { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.63rem; font-weight: 700; background: var(--bg-fff7ed, #FFF7ED); color: var(--fg-c2410c, #C2410C); padding: 0.28rem 0.7rem; border-radius: 99px; border: 1px solid var(--bd-fed7aa, #FED7AA); letter-spacing: 0.03em; }

        /* Panel */
        .saprf-panel { background: var(--bgw-95, rgba(255,255,255,0.95)); backdrop-filter: blur(16px); border-radius: 22px; border: 1px solid rgba(220,38,38,0.09); box-shadow: 0 4px 24px rgba(220,38,38,0.06), 0 1px 2px rgba(0,0,0,0.03); overflow: hidden; opacity: 0; transform: translateY(12px); animation: saprfin 0.55s 0.2s cubic-bezier(.22,1,.36,1) forwards; margin-bottom: 1.25rem; }
        .saprf-section { padding: 1.5rem 1.75rem; border-bottom: 1px solid rgba(220,38,38,0.06); }
        .saprf-section:last-child { border-bottom: none; }
        .saprf-section-head { display: flex; align-items: center; gap: 0.7rem; margin-bottom: 1.25rem; flex-wrap: wrap; }
        .saprf-section-ico { width: 32px; height: 32px; border-radius: 9px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; background: var(--bg-fef2f2, #FEF2F2); color: var(--fg-dc2626, #DC2626); }
        .saprf-section-title { font-family: 'Cormorant Garamond', serif; font-size: 1.05rem; font-weight: 600; color: var(--fg-991b1b, #991B1B); letter-spacing: -0.01em; }
        .saprf-section-divider { flex: 1; height: 1px; background: linear-gradient(90deg, rgba(220,38,38,0.18), transparent); min-width: 12px; }

        /* Grilles */
        .saprf-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem 1.25rem; }
        .saprf-grid-num { display: grid; grid-template-columns: 90px 1fr; gap: 1rem 1.25rem; }

        .saprf-field { display: flex; flex-direction: column; gap: 0.38rem; min-width: 0; }
        .saprf-label { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--fg-b91c1c, #B91C1C); display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
        .saprf-label .opt { font-weight: 500; color: var(--fg-94a3b8, #94A3B8); text-transform: none; letter-spacing: 0; font-size: 0.63rem; }

        .saprf-input, .saprf-select {
          width: 100%; height: 46px; padding: 0 1rem; border-radius: 11px;
          border: 1.5px solid rgba(220,38,38,0.15); background: var(--bg-ffffff, #ffffff);
          font-family: 'DM Sans', sans-serif; font-size: 0.875rem; color: var(--fg-000000, #000000);
          font-weight: 500; outline: none;
          transition: border-color 0.2s, box-shadow 0.2s;
          box-sizing: border-box; -webkit-appearance: none; appearance: none;
        }
        .saprf-input:focus, .saprf-select:focus { border-color: rgba(220,38,38,0.55); box-shadow: 0 0 0 3px rgba(220,38,38,0.10); }
        .saprf-input:disabled, .saprf-select:disabled { background: var(--bg-fafafa, #FAFAFA); color: var(--fg-000000, #000000); -webkit-text-fill-color: currentColor; opacity: 1; cursor: default; border: 1.5px dashed rgba(148,163,184,0.45); }
        .saprf-input::placeholder { color: rgba(0,0,0,0.35); }
        .saprf-input-readonly { background: var(--bg-fafafa, #FAFAFA) !important; color: var(--fg-64748b, #64748B) !important; border-color: rgba(220,38,38,0.08) !important; }
        .saprf-input.mono, .saprf-select.mono { font-family: 'DM Mono', monospace; }

        .saprf-select { background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23B91C1C' stroke-width='2'><path d='m6 9 6 6 6-6'/></svg>"); background-repeat: no-repeat; background-position: right 0.85rem center; padding-right: 2.5rem; cursor: pointer; }
        .saprf-select:disabled { background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2394A3B8' stroke-width='2'><path d='m6 9 6 6 6-6'/></svg>"); cursor: default; }

        .saprf-textarea { width: 100%; min-height: 88px; padding: 0.75rem 1rem; border-radius: 11px; border: 1.5px solid rgba(220,38,38,0.15); background: var(--bg-ffffff, #ffffff); font-family: 'DM Sans', sans-serif; font-size: 0.875rem; color: var(--fg-000000, #000000); font-weight: 500; outline: none; resize: vertical; transition: border-color 0.2s, box-shadow 0.2s; box-sizing: border-box; }
        .saprf-textarea:focus { border-color: rgba(220,38,38,0.55); box-shadow: 0 0 0 3px rgba(220,38,38,0.10); }
        .saprf-textarea:disabled { background: var(--bg-fafafa, #FAFAFA); color: var(--fg-000000, #000000); -webkit-text-fill-color: currentColor; opacity: 1; cursor: default; border: 1.5px dashed rgba(148,163,184,0.45); }

        .saprf-footer { padding: 1.25rem 1.75rem; border-top: 1px solid rgba(220,38,38,0.07); display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; background: rgb(var(--bgc-254-242-242, 254 242 242) / 0.35); }
        .saprf-btn-primary { height: 46px; padding: 0 1.5rem; background: linear-gradient(135deg, #991B1B, #DC2626); border: none; border-radius: 11px; color: white; font-family: 'DM Sans', sans-serif; font-size: 0.85rem; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 0.45rem; box-shadow: 0 4px 16px rgba(220,38,38,0.28); transition: transform 0.15s, box-shadow 0.2s; white-space: nowrap; }
        .saprf-btn-primary:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 6px 22px rgba(220,38,38,0.38); }
        .saprf-btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
        .saprf-btn-secondary { height: 46px; padding: 0 1.25rem; background: var(--bg-ffffff, #ffffff); border: 1.5px solid rgba(220,38,38,0.22); border-radius: 11px; color: var(--fg-991b1b, #991B1B); font-family: 'DM Sans', sans-serif; font-size: 0.85rem; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 0.45rem; transition: background 0.15s, border-color 0.15s; white-space: nowrap; }
        .saprf-btn-secondary:hover:not(:disabled) { background: var(--bg-fef2f2, #FEF2F2); border-color: rgba(220,38,38,0.38); }
        .saprf-spinner-btn { width: 15px; height: 15px; border: 2px solid rgba(255,255,255,0.3); border-top-color: white; border-radius: 50%; animation: saprfspin 0.7s linear infinite; }

        .saprf-toast { position: fixed; z-index: 1200; right: 24px; bottom: 24px; max-width: min(440px, calc(100vw - 24px)); display: flex; align-items: flex-start; gap: 0.75rem; padding: 0.85rem 1rem; border-radius: 14px; font-size: 0.85rem; line-height: 1.4; font-weight: 700; border: 1px solid; box-shadow: 0 10px 30px rgba(0,0,0,0.18); animation: saprfpop 0.3s cubic-bezier(.22,1,.36,1); }
        .saprf-toast-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
        .saprf-toast-close { background: none; border: none; color: inherit; font-size: 1.3rem; line-height: 1; cursor: pointer; padding: 0 0.15rem; }
        .saprf-toast.ok { background: var(--bg-ecfdf5, #ECFDF5); color: var(--fg-065f46, #065F46); border-color: var(--bd-a7f3d0, #A7F3D0); }
        .saprf-toast.err { background: var(--bg-fef2f2, #FEF2F2); color: var(--fg-b91c1c, #B91C1C); border-color: var(--bd-fecaca, #FECACA); }
        @keyframes saprfpop { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }

        .saprf-pill { margin-left: auto; height: 32px; padding: 0 0.95rem; border-radius: 99px; border: 1.5px solid rgba(220,38,38,0.3); background: var(--bg-ffffff, #ffffff); color: var(--fg-991b1b, #991B1B); font-family: 'DM Sans', sans-serif; font-size: 0.75rem; font-weight: 700; cursor: pointer; }

        @keyframes saprfin { to { opacity: 1; transform: translateY(0); } }
        @keyframes saprfspin { to { transform: rotate(360deg); } }

        @media (max-width: 640px) {
          .saprf-wrap { padding: 0.85rem 0.85rem 4rem; }
          .saprf-section { padding: 1.1rem 1rem; }
          .saprf-footer { flex-direction: column; align-items: stretch; }
          .saprf-btn-primary, .saprf-btn-secondary { width: 100%; justify-content: center; }
          .saprf-avatar-wrap { width: 84px; height: 84px; }
          .saprf-avatar { width: 84px; height: 84px; }
          .saprf-avatar-edit-btn { width: 34px; height: 34px; right: -4px; bottom: -4px; }
        }
        @media (max-width: 768px) {
          .saprf-toast { left: 12px; right: 12px; margin: 0 auto; bottom: calc(96px + env(safe-area-inset-bottom, 0px)); }
        }
        @media (max-width: 430px) {
          .saprf-grid-2 { grid-template-columns: minmax(0, 1fr); }
          .saprf-input, .saprf-select { font-size: 16px; }
        }
      `}</style>

      <div className="saprf-wrap">

        {/* ── EN-TÊTE ── */}
        <div className="saprf-header-block">
          <div className="saprf-eyebrow">
            <div className="saprf-eyebrow-dot" />
            Direction globale
          </div>
          <h1 className="saprf-page-title">Mon profil <span>Super Admin</span></h1>
        </div>

        {/* ── HERO ── */}
        <div className="saprf-hero">
          <div className="saprf-avatar-wrap">
            <div className="saprf-avatar">
              {displayAvatar ? (
                <Image src={displayAvatar} alt={`${firstName} ${lastName}`} width={96} height={96}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '22px' }} unoptimized />
              ) : (
                <span>{initials || 'SA'}</span>
              )}
            </div>
            <button type="button" className="saprf-avatar-edit-btn"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Changer la photo de profil" disabled={avatarUploading}>
              <svg width="17" height="17" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.1">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
            <input ref={fileInputRef} className="saprf-hidden-file-input" type="file"
              accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleQuickAvatarChange} />
            {avatarUploading && (
              <div className="saprf-avatar-spinner"><div className="saprf-spinner-ring" /></div>
            )}
          </div>

          <div className="saprf-hero-info">
            <h2 className="saprf-hero-name">
              {firstName || lastName ? <>{firstName} <em>{lastName}</em></> : 'Super Administrateur'}
            </h2>
            <div className="saprf-hero-meta">
              <span className="saprf-role-tag"><span className="saprf-role-dot" />Super Administrateur</span>
              <span className="saprf-assoc-tag">
                <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
                {association?.name || 'Association Globale'}
              </span>
            </div>
          </div>
        </div>

        {/* ══ PANEL 1 — PROFIL PERSONNEL ══ */}
        <form onSubmit={saveProfile}>
          <div className="saprf-panel">

            {/* Identité & Contact */}
            <div className="saprf-section">
              <div className="saprf-section-head">
                <div className="saprf-section-ico">
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                </div>
                <span className="saprf-section-title">Identité &amp; Contact</span>
                <div className="saprf-section-divider" />
                {!isEditing && (
                  <button type="button" className="saprf-pill" onClick={startProfileEdit}>Modifier</button>
                )}
              </div>

              <div className="saprf-grid-2" style={{ marginBottom: '1rem' }}>
                <div className="saprf-field">
                  <label className="saprf-label">Prénom</label>
                  <input className="saprf-input" value={firstName} onChange={e => setFirstName(e.target.value)} disabled={!isEditing} required />
                </div>
                <div className="saprf-field">
                  <label className="saprf-label">Nom</label>
                  <input className="saprf-input" value={lastName} onChange={e => setLastName(e.target.value)} disabled={!isEditing} required />
                </div>
              </div>              
              
              <div className="saprf-grid-2" style={{ marginBottom: '1rem' }}>
                <div className="saprf-field">
                  <label className="saprf-label">Email <span className="opt">Non modifiable</span></label>
                  <input className="saprf-input saprf-input-readonly" value={me?.email || ''} disabled />
                </div>
                <div className="saprf-field">
                  <label className="saprf-label">Téléphone</label>
                  <PhoneInput value={phone} onChange={setPhone} country={country} disabled={!isEditing} className="saprf-input" selectClassName="saprf-select" />
                  {!isEditing && <PhoneStatus phone={me?.phone} />}
                </div>
              </div>

              <div className="saprf-field">
                <label className="saprf-label">Fonction officielle</label>
                {isEditing ? (
                  <ListSelect code="associationRole" value={associationTitle} onChange={setAssociationTitle} placeholder="Sélectionnez un poste..." selectClassName="saprf-select" inputClassName="saprf-input" />
                ) : (
                  <input className="saprf-input" value={associationTitle} disabled placeholder="Ex : Président, Secrétaire Général…" />
                )}
              </div>
            </div>

            {/* Adresse personnelle */}
            <div className="saprf-section">
              <div className="saprf-section-head">
                <div className="saprf-section-ico">
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>
                </div>
                <span className="saprf-section-title">Adresse personnelle</span>
                <div className="saprf-section-divider" />
              </div>

              <div className="saprf-grid-num" style={{ marginBottom: '1rem' }}>
                <div className="saprf-field">
                  <label className="saprf-label">N°</label>
                  <input className="saprf-input" value={addrNum} onChange={e => setAddrNum(e.target.value)} disabled={!isEditing} placeholder="12" />
                </div>
                <div className="saprf-field">
                  <label className="saprf-label">Libellé de voie</label>
                  <input className="saprf-input" value={addrLabel} onChange={e => setAddrLabel(e.target.value)} disabled={!isEditing} placeholder="Rue des Acacias…" />
                </div>
              </div>

              <div className="saprf-grid-2" style={{ marginBottom: '1rem' }}>
                <div className="saprf-field">
                  <label className="saprf-label">Code postal</label>
                  <input className="saprf-input" value={postalCode} onChange={e => setPostalCode(e.target.value)} disabled={!isEditing} placeholder="75001" />
                </div>
                <div className="saprf-field">
                  <label className="saprf-label">Ville</label>
                  <input className="saprf-input" value={city} onChange={e => setCity(e.target.value)} disabled={!isEditing} placeholder="Paris" />
                </div>
              </div>

              <div className="saprf-field">
                <label className="saprf-label">Pays</label>
                {isEditing ? (
                  <ListSelect code="country" value={country} onChange={setCountry} placeholder="Sélectionnez un pays..." selectClassName="saprf-select" inputClassName="saprf-input" />
                ) : (
                  <input className="saprf-input" value={country} disabled placeholder="France" />
                )}
              </div>
            </div>

            {/* Origine */}
            <div className="saprf-section">
              <div className="saprf-section-head">
                <div className="saprf-section-ico">
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                </div>
                <span className="saprf-section-title">Origine communautaire</span>
                <div className="saprf-section-divider" />
              </div>
              <div className="saprf-grid-2">
                <div className="saprf-field">
                  <label className="saprf-label">{labelOf('originCommune', "Commune d'origine")}</label>
                  {isEditing ? (
                    <ListSelect code="originCommune" value={originSubPrefecture} onChange={setOriginSubPrefecture} placeholder="Sélectionnez votre commune..." selectClassName="saprf-select" inputClassName="saprf-input" />
                  ) : (
                    <input className="saprf-input" value={originSubPrefecture} disabled />
                  )}
                </div>
                <div className="saprf-field">
                  <label className="saprf-label">{labelOf('originVillage', "Village d'origine")}</label>
                  {isEditing ? (
                    <ListSelect code="originVillage" value={originVillage} onChange={setOriginVillage} parentValue={originSubPrefecture} selectClassName="saprf-select" inputClassName="saprf-input" />
                  ) : (
                    <input className="saprf-input" value={originVillage} disabled />
                  )}
                </div>
              </div>
            </div>

            <div className="saprf-footer">
              {!isEditing ? (
                <button type="button" className="saprf-btn-primary" onClick={startProfileEdit}>
                  <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                  Modifier mes informations
                </button>
              ) : (
                <>
                  <button type="button" className="saprf-btn-secondary" onClick={cancelProfileEdit} disabled={saving}>Annuler</button>
                  <button type="submit" className="saprf-btn-primary" disabled={saving}>
                    {saving ? <><div className="saprf-spinner-btn" />Enregistrement…</> : <><svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>Enregistrer mon profil</>}
                  </button>
                </>
              )}
            </div>
          </div>

        </form>

        {/* ══ PANEL 2 — ASSOCIATION ══ */}
        <form onSubmit={saveAssociation}>
          <div className="saprf-panel">

            {/* Identité légale */}
            <div className="saprf-section">
              <div className="saprf-section-head">
                <div className="saprf-section-ico">
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
                </div>
                <span className="saprf-section-title">Identité légale de l&apos;association</span>
                <div className="saprf-section-divider" />
                {!isEditingAssoc && (
                  <button type="button" className="saprf-pill" onClick={startAssocEdit}>Modifier</button>
                )}
              </div>

              <div className="saprf-grid-2" style={{ marginBottom: '1rem' }}>
                <div className="saprf-field">
                  <label className="saprf-label">Nom usuel</label>
                  <input className="saprf-input" value={assocName} onChange={e => setAssocName(e.target.value)} disabled={!isEditingAssoc} placeholder="Ex : LCD" />
                </div>
                <div className="saprf-field">
                  <label className="saprf-label">Nom légal complet</label>
                  <input className="saprf-input" value={assocLegalName} onChange={e => setAssocLegalName(e.target.value)} disabled={!isEditingAssoc} placeholder="Ex : Lélouma Communauté Diaspora" />
                </div>
              </div>

              <div className="saprf-field" style={{ marginBottom: '1rem' }}>
                <label className="saprf-label">N° Enregistrement</label>
                <input className="saprf-input mono" value={assocRegNumber} onChange={e => setAssocRegNumber(e.target.value)} disabled={!isEditingAssoc} placeholder="Ex : W751234567" />
              </div>

              <div className="saprf-field">
                <label className="saprf-label">Description <span className="opt">Optionnel</span></label>
                <textarea className="saprf-textarea" value={assocDescription} onChange={e => setAssocDescription(e.target.value)} disabled={!isEditingAssoc} placeholder="Présentation de l'association, ses missions…" />
              </div>
            </div>

            {/* Contact association */}
            <div className="saprf-section">
              <div className="saprf-section-head">
                <div className="saprf-section-ico">
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
                </div>
                <span className="saprf-section-title">Contact &amp; Web</span>
                <div className="saprf-section-divider" />
              </div>

              <div className="saprf-grid-2" style={{ marginBottom: '1rem' }}>
                <div className="saprf-field">
                  <label className="saprf-label">Email officiel</label>
                  <input className="saprf-input" value={assocEmail} onChange={e => setAssocEmail(e.target.value)} disabled={!isEditingAssoc} placeholder="contact@association.org" />
                </div>
                <div className="saprf-field">
                  <label className="saprf-label">Téléphone siège</label>
                  <PhoneInput value={assocPhone} onChange={setAssocPhone} country={assocCountry} disabled={!isEditingAssoc} className="saprf-input" selectClassName="saprf-select" />
                </div>
              </div>

              <div className="saprf-field">
                <label className="saprf-label">Site web <span className="opt">Optionnel</span></label>
                <input className="saprf-input" value={assocWebsite} onChange={e => setAssocWebsite(e.target.value)} disabled={!isEditingAssoc} placeholder="https://…" />
              </div>
            </div>

            {/* Siège social */}
            <div className="saprf-section">
              <div className="saprf-section-head">
                <div className="saprf-section-ico">
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                </div>
                <span className="saprf-section-title">Siège social</span>
                <div className="saprf-section-divider" />
              </div>

              <div className="saprf-grid-num" style={{ marginBottom: '1rem' }}>
                <div className="saprf-field">
                  <label className="saprf-label">N°</label>
                  <input className="saprf-input" value={assocAddrNum} onChange={e => setAssocAddrNum(e.target.value)} disabled={!isEditingAssoc} placeholder="12" />                </div>
                <div className="saprf-field">
                  <label className="saprf-label">Libellé de voie</label>
                  <input className="saprf-input" value={assocAddrLabel} onChange={e => setAssocAddrLabel(e.target.value)} disabled={!isEditingAssoc} placeholder="Rue des Acacias…" />
                </div>
              </div>

              <div className="saprf-grid-2" style={{ marginBottom: '1rem' }}>
                <div className="saprf-field">
                  <label className="saprf-label">Code postal</label>
                  <input className="saprf-input" value={assocPostalCode} onChange={e => setAssocPostalCode(e.target.value)} disabled={!isEditingAssoc} placeholder="75001" />
                </div>
                <div className="saprf-field">
                  <label className="saprf-label">Ville</label>
                  <input className="saprf-input" value={assocCity} onChange={e => setAssocCity(e.target.value)} disabled={!isEditingAssoc} placeholder="Paris" />
                </div>
              </div>

              <div className="saprf-field">
                <label className="saprf-label">Pays</label>
                {isEditingAssoc ? (
                  <ListSelect code="country" value={assocCountry} onChange={setAssocCountry} placeholder="Sélectionnez un pays..." selectClassName="saprf-select" inputClassName="saprf-input" />
                ) : (
                  <input className="saprf-input" value={assocCountry} disabled placeholder="France" />
                )}
              </div>
            </div>

            {/* Paramètres financiers */}
            <div className="saprf-section">
              <div className="saprf-section-head">
                <div className="saprf-section-ico">
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                </div>
                <span className="saprf-section-title">Paramètres financiers</span>
                <div className="saprf-section-divider" />
              </div>

              <div className="saprf-field" style={{ maxWidth: 320 }}>
                <label className="saprf-label">Devise principale</label>
                <select className="saprf-select mono" value={assocCurrency} onChange={e => setAssocCurrency(e.target.value)} disabled={!isEditingAssoc}>
                  {CURRENCIES.map(c => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="saprf-footer">
              {!isEditingAssoc ? (
                <button type="button" className="saprf-btn-primary" onClick={startAssocEdit}>
                  <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                  Modifier l&apos;association
                </button>
              ) : (
                <>
                  <button type="button" className="saprf-btn-secondary" onClick={cancelAssocEdit} disabled={savingAssoc}>Annuler</button>
                  <button type="submit" className="saprf-btn-primary" disabled={savingAssoc}>
                    {savingAssoc ? <><div className="saprf-spinner-btn" />Enregistrement…</> : <><svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>Enregistrer l&apos;association</>}
                  </button>
                </>
              )}
            </div>
          </div>

        </form>

        {message && (
          <div className={`saprf-toast ${message.ok ? 'ok' : 'err'}`} role={message.ok ? 'status' : 'alert'}>
            <span className="saprf-toast-text">{message.text}</span>
            <button type="button" className="saprf-toast-close" onClick={() => setMessage(null)} aria-label="Fermer le message">×</button>
          </div>
        )}
      </div>
    </AppShell>
  );
}