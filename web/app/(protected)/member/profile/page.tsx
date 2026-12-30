// web/app/(protected)/member/profile/page.tsx
//
// v1.6 — 🔥 CORRIGÉ : un champ vidé (téléphone, ville, code postal, adresse, lieu de naissance) n'était pas transmis
//   au serveur et l'ancienne valeur revenait. Après enregistrement, le formulaire reprend les valeurs du serveur.
//   Indicatif automatique et avertissement de numéro partagé. Le message d'enregistrement reste visible sur téléphone.
//
// 🔥 MODIFIÉ : un membre sans e-mail voit son numéro et peut ajouter une adresse.
//
// v1.5 — 🆕 AJOUT (complétion du profil) : arrivé depuis l'alerte du tableau de bord (?completer=1), le formulaire s'ouvre
//   directement en modification et défile vers le premier bloc incomplet. Les informations indispensables à la carte de
//   membre qui manquent sont surlignées (« requis pour la carte ») et se valident en direct pendant la saisie ; une carte
//   de progression indique le pourcentage. Champs indispensables = réglage de l'association (GET /profile-completion/me).
//   Aucune règle d'enregistrement n'est modifiée (la sauvegarde reste inchangée).
//
// v1.4 — 🔥 CORRIGÉ (multi-tenant) : le liseré aux couleurs de la Guinée suit maintenant l'emblème de l'association
//   (masqué s'il n'y en a pas) ; avec une image, elle apparaît en médaillon en haut à droite.
//
// v1.3 — 🔥 CORRIGÉ : postes, professions et pays étaient écrits en dur, identiques pour toutes les associations.
//   Ils viennent maintenant des listes de l'association (/super-admin/form-lists), avec la commune ET le village
//   d'origine (nouveau champ). Un champ vidé est désormais bien effacé. Mobile : une colonne, champs en 16px.
//
// 🌙 MODE SOMBRE (correctif) : fonds clairs oubliés (dégradés, rgba quasi blancs, palettes locales) convertis en variables --bg-*/--bgc-* (palette dans app/theme-dark.css). Mode clair strictement identique.
//
// v1.2 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
// v1.1 - Fix: "Commune d'origine" passe d'une liste déroulante codée en dur
// à un champ texte libre ("Origine ou ville d'origine") — les membres
// saisissent eux-mêmes leur commune/secteur/district, plus de valeurs
// figées côté front. Suppression de COMMUNES_ORIGINE et de toute la
// logique "Autre" associée (customOriginSubPrefecture), devenue inutile.
'use client';

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { AppShell } from '../../../../components/layout/AppShell';
import { api, type FullUserProfile, type VirtualCardData } from '../../../../lib/api-client';
import { VirtualCardWidget } from '../../../../components/member/VirtualCardWidget';
import { DownloadCardPdfButton } from '../../../../components/member/DownloadCardPdfButton';
import { ListSelect } from '../../../../components/form-lists/ListSelect';
import { useFormLists } from '../../../../hooks/useFormLists';
import { useEmblem } from '../../../../hooks/useEmblem';
import { EmblemFlag, emblemGradient } from '../../../../components/emblem/EmblemFlag';
import { profileCompletionApi, type ProfileCompletion } from '../../../../lib/profile-completion-api';
import { PhoneInput } from '../../../../components/phone/PhoneInput';
import { PhoneStatus } from '../../../../components/phone/PhoneStatus';

type FlashMessage = { text: string; ok: boolean } | null;

export default function MemberProfilePage() {
  const [me, setMe] = useState<FullUserProfile | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [cardVisible, setCardVisible] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');

  const [originSubPrefecture, setOriginSubPrefecture] = useState('');
  const [originVillage, setOriginVillage] = useState('');

  const [birthDate, setBirthDate] = useState('');
  const [placeOfBirth, setPlaceOfBirth] = useState('');

  const [birthCountry, setBirthCountry] = useState('');

  const [city, setCity] = useState('');

  const [country, setCountry] = useState('');

  const [postalCode, setPostalCode] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [profession, setProfession] = useState('');

  const [associationRole, setAssociationRole] = useState('');

  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [message, setMessage] = useState<FlashMessage>(null);
  const [photoMessage, setPhotoMessage] = useState<FlashMessage>(null);
  const [loading, setLoading] = useState(true);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [completion, setCompletion] = useState<ProfileCompletion | null>(null);
  const [guided, setGuided] = useState(false);
  const scrolledRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { labelOf } = useFormLists();
  const emblem = useEmblem();
  const emblemStripe = emblemGradient(emblem, 'bottom');

  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const user = await api.getMyProfile();
        if (!isMounted) return;
        setMe(user);
        populateFields(user);
        // Complétion du profil : champs indispensables (réglage de l'association) ; ?completer=1 = arrivée depuis l'alerte.
        const fromAlert = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('completer') === '1';
        void profileCompletionApi
          .me()
          .then((c) => {
            if (!isMounted) return;
            setCompletion(c);
            if (fromAlert && !c.complete) { setGuided(true); setIsEditing(true); }
          })
          .catch(() => {
            if (isMounted && fromAlert) { setGuided(true); setIsEditing(true); }
          });
      } catch (err) {
        if (!isMounted) return;
        setMessage({ text: err instanceof Error ? err.message : 'Erreur chargement profil', ok: false });
      } finally {
        if (isMounted) setLoading(false);
      }
    })();
    return () => { isMounted = false; };
  }, []);

  useEffect(() => {
    if (loading || !guided || !completion || scrolledRef.current) return;
    scrolledRef.current = true;
    const hash = typeof window !== 'undefined' ? window.location.hash.replace('#', '') : '';
    const first = completion.missing[0]?.section;
    const target = (hash && document.getElementById(hash)) || (first ? document.getElementById(`pf-${first}`) : null);
    if (target) window.setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
  }, [loading, guided, completion]);

  function populateFields(user: FullUserProfile) {
    setFirstName(user.firstName || '');
    setLastName(user.lastName || '');
    setPhone(user.phone || '');
    setPlaceOfBirth(user.placeOfBirth || '');
    setCity(user.city || '');
    setPostalCode(user.postalCode || '');
    setAddressLine1(user.addressLine1 || '');
    setProfession(user.professionalStatus || '');

    setOriginSubPrefecture(user.originSubPrefecture || '');
    setOriginVillage(user.originVillage || '');
    setBirthCountry(user.countryOfBirth || user.birthCountry || '');
    setCountry(user.country || '');
    setAssociationRole(user.function || '');

    if (user.birthDate) {
      const d = new Date(user.birthDate);
      if (!isNaN(d.getTime())) {
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        setBirthDate(`${day}/${month}/${year}`);
      } else {
        setBirthDate('');
      }
    } else {
      setBirthDate('');
    }
  }

  function handleCancel() {
    if (me) populateFields(me);
    setIsEditing(false);
    setMessage(null);
  }

  const handleBirthDateChange = (e: ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 8) value = value.slice(0, 8);
    let formatted = value;
    if (value.length > 2) formatted = `${value.slice(0, 2)}/${value.slice(2)}`;
    if (value.length > 4) formatted = `${value.slice(0, 2)}/${value.slice(2, 4)}/${value.slice(4)}`;
    setBirthDate(formatted);
  };

  const convertDateToISO = (dateStr: string): string | undefined => {
    if (!dateStr || dateStr.length !== 10) return undefined;
    const [day, month, year] = dateStr.split('/');
    const d = new Date(`${year}-${month}-${day}T00:00:00Z`);
    if (isNaN(d.getTime())) return undefined;
    return d.toISOString();
  };

  async function handlePhotoUpload(file: File) {
    setUploadingPhoto(true);
    setPhotoMessage(null);
    try {
      const result = await api.uploadProfilePhoto(file);
      if (result?.user) setMe(result.user as FullUserProfile);
      setPhotoMessage({ text: 'Photo mise à jour.', ok: true });
    } catch (err) {
      setPhotoMessage({ text: err instanceof Error ? err.message : 'Erreur upload photo', ok: false });
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleQuickPhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoPreviewUrl(URL.createObjectURL(file));
    await handlePhotoUpload(file);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      const formattedDate = convertDateToISO(birthDate);

      const payload: Record<string, string | undefined> = {
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        // Chaînes vides transmises : elles effacent la valeur enregistrée.
        phone: phone.trim(),
        // Uniquement pour un compte sans adresse : on peut en ajouter une.
        email: !me?.email && newEmail.trim() ? newEmail.trim() : undefined,
        originSubPrefecture: originSubPrefecture.trim(),
        originVillage: originVillage.trim(),
        birthDate: formattedDate,
        placeOfBirth: placeOfBirth.trim(),
        countryOfBirth: birthCountry.trim(),
        city: city.trim(),
        country: country.trim(),
        postalCode: postalCode.trim(),
        addressLine1: addressLine1.trim(),
        function: associationRole.trim(),
        professionalStatus: profession.trim(),
      };

      Object.keys(payload).forEach(key => payload[key] === undefined && delete payload[key]);

      const nextUser = await api.updateMyProfile(payload);
      setMe(nextUser as FullUserProfile);
      populateFields(nextUser as FullUserProfile);
      setIsEditing(false);
      setMessage({ text: 'Profil mis à jour avec succès.', ok: true });
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Erreur sauvegarde';
      setMessage({ text: `Erreur : ${errorMsg}`, ok: false });
    } finally {
      setSaving(false);
    }
  }

  const isLocked = me?.virtualCard?.isLocked ?? me?.isCardLocked ?? true;
  const isExpired = me?.virtualCard?.expiresAt
    ? new Date(me.virtualCard.expiresAt) < new Date()
    : false;
  const currentPhoto = photoPreviewUrl || me?.avatarUrl || me?.profilePhotoUrl || '';

  const liveCardData: VirtualCardData | null = me ? {
    cardNumber: me.virtualCard?.cardNumber || me.cardNumber || 'EN ATTENTE',
    isLocked: isLocked,
    expiresAt: me.virtualCard?.expiresAt || me.cardExpiresAt || null,
    qrToken: me.virtualCard?.qrToken || me.qrToken || 'preview-token',
    antennaName: me.antenna?.name || me.antennaName || 'Antenne non assignée',
    user: {
      firstName,
      lastName,
      birthDate: convertDateToISO(birthDate) || null,
      placeOfBirth: placeOfBirth || null,
      birthCountry: birthCountry || null,
      originSubPrefecture: originSubPrefecture || null,
      originCommune: originSubPrefecture || null,
      originVillage: originSubPrefecture || null,
      country: country || null,
      city: city || null,
      postalCode: postalCode || null,
      profilePhotoUrl: currentPhoto,
      function: associationRole || profession || null,
    },
  } : null;

  const initials = `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase();

  // Validation EN DIRECT des informations indispensables (la liste vient de l'association, pas du code).
  const filledNow: Record<string, boolean> = {
    photo: !!currentPhoto,
    birthDate: !!convertDateToISO(birthDate),
    originSubPrefecture: !!originSubPrefecture.trim(),
    originVillage: !!originVillage.trim(),
    city: !!city.trim(),
    country: !!country.trim(),
    addressLine1: !!addressLine1.trim(),
    phone: !!phone.trim(),
    placeOfBirth: !!placeOfBirth.trim(),
    countryOfBirth: !!birthCountry.trim(),
    occupation: !!(associationRole.trim() || profession.trim()),
  };
  const requiredFields = completion?.required ?? [];
  const liveMissing = requiredFields.filter((f) => !filledNow[f.code]);
  const isMissing = (code: string) => liveMissing.some((f) => f.code === code);
  const livePct = requiredFields.length ? Math.round(((requiredFields.length - liveMissing.length) / requiredFields.length) * 100) : 100;
  const fcls = (code: string) => `mpr-field${isMissing(code) ? ' mpr-missing' : ''}`;
  const req = (code: string) => (isMissing(code) ? <span className="mpr-req">requis pour la carte</span> : null);

  if (loading) {
    return (
      <AppShell title="Mon profil">
        <div style={{ padding: '4rem', textAlign: 'center' }}>
          <div style={{
            width: 48, height: 48, borderRadius: '50%',
            border: '3px solid var(--bd-e2e8f0, #E2E8F0)', borderTopColor: '#2D6A4F',
            animation: 'mpr-spin 0.8s linear infinite', margin: '0 auto 1rem',
          }} />
          <p style={{ color: 'var(--fg-64748b, #64748B)', fontFamily: "'DM Sans', sans-serif", fontWeight: 600, fontSize: '0.85rem' }}>
            Chargement de votre profil…
          </p>
          <style>{`@keyframes mpr-spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Mon profil">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=DM+Sans:wght@400;500;600;700&family=DM+Mono:wght@500&display=swap');

        .mpr-wrap { font-family: 'DM Sans', sans-serif; padding: 1.25rem 1rem 3rem; max-width: 680px; margin: 0 auto; }        .mpr-hero {
          position: relative; overflow: hidden;
          background: linear-gradient(135deg, #0f3d2e 0%, #1b5e42 55%, #c89f3d 130%);
          border-radius: 24px; padding: 2rem 1.75rem; margin-bottom: 1.25rem;
          display: flex; align-items: center; gap: 1.5rem;
          box-shadow: 0 20px 48px rgba(15,61,46,0.25), 0 0 0 1px rgba(200,159,61,0.15);
        }
        .mpr-hero::before {
          content: ''; position: absolute; inset: 0;
          background: url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200"><path fill="rgba(255,255,255,0.03)" d="M0,100 C150,160 350,40 600,100 L600,200 L0,200Z"/><path fill="rgba(255,255,255,0.03)" d="M0,130 C200,70 400,170 600,110 L600,200 L0,200Z"/></svg>') no-repeat bottom;
          background-size: cover; pointer-events: none;
        }
        .mpr-emblem-stripe { position: absolute; top: 0; right: 0; bottom: 0; width: 6px; }
        .mpr-emblem-image {
          position: absolute; top: 10px; right: 10px; width: 34px; height: 34px;
          border-radius: 10px; background: rgba(255,255,255,0.92); padding: 3px; z-index: 1;
        }

        .mpr-avatar-wrap { position: relative; flex-shrink: 0; }
        .mpr-avatar {
          width: 88px; height: 88px; border-radius: 20px;
          background: rgba(255,255,255,0.12); border: 2px solid rgba(255,255,255,0.25);
          display: flex; align-items: center; justify-content: center;
          color: white; font-family: 'Cormorant Garamond', serif;
          font-size: 2.2rem; font-weight: 700; overflow: hidden;
          box-shadow: 0 8px 24px rgba(0,0,0,0.2);
        }
        .mpr-avatar-img { width: 100%; height: 100%; object-fit: cover; }
        .mpr-edit-photo {
          position: absolute; bottom: -8px; right: -8px;
          width: 32px; height: 32px; border-radius: 50%;
          border: 2.5px solid #0f3d2e; background: var(--bg-fcd116, #FCD116);
          color: var(--fg-0f3d2e, #0f3d2e); display: flex; align-items: center; justify-content: center;
          cursor: pointer; box-shadow: 0 4px 12px rgba(0,0,0,0.2);
          transition: transform 0.2s ease, box-shadow 0.2s ease;
        }
        .mpr-edit-photo:hover { transform: scale(1.1); box-shadow: 0 6px 16px rgba(0,0,0,0.3); }

        .mpr-hero-info { flex: 1; min-width: 0; position: relative; z-index: 1; }
        .mpr-hero-name {
          font-family: 'Cormorant Garamond', serif;
          font-size: 1.85rem; font-weight: 700; line-height: 1;
          color: #fffdf6; margin-bottom: 0.15rem;
        }
        .mpr-hero-name em { font-style: normal; color: var(--fg-fcd116, #FCD116); }
        
        .mpr-hero-id {
          font-family: 'DM Mono', monospace;
          font-size: 0.75rem;
          color: var(--fg-fcd116, #FCD116);
          font-weight: 600;
          letter-spacing: 0.05em;
          margin-bottom: 0.25rem;
        }
        
        .mpr-hero-role {
          display: inline-flex; align-items: center; gap: 0.4rem;
          background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.2);
          color: rgba(255,255,255,0.9); border-radius: 99px;
          font-size: 0.65rem; font-weight: 800; text-transform: uppercase;
          letter-spacing: 0.1em; padding: 0.22rem 0.7rem; margin-bottom: 0.5rem;
        }
        .mpr-hero-email { font-size: 0.75rem; color: rgba(255,255,255,0.55); font-weight: 500; }

        .mpr-card-lock-banner {
          position: relative; overflow: hidden;
          background: var(--bg-f8fafc, #F8FAFC); border: 1px solid var(--bd-e2e8f0, #E2E8F0);
          border-radius: 20px; margin-bottom: 1.25rem;
          box-shadow: 0 8px 24px rgba(15,23,42,0.06);
        }
        .mpr-lock-bg {
          position: absolute; inset: 0;
          background: linear-gradient(135deg, var(--bg-f1f5f9, #F1F5F9) 0%, var(--bg-e2e8f0, #E2E8F0) 100%);
          z-index: 0;
        }
        .mpr-lock-overlay {
          position: relative; z-index: 1;
          padding: 1.75rem 1.5rem;
          display: flex; flex-direction: column; align-items: center;
          gap: 0.75rem; text-align: center;
          background: var(--bgw-70, rgba(255,255,255,0.7));
          backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
        }
        .mpr-lock-icon-wrap {
          width: 56px; height: 56px; border-radius: 50%;
          background: var(--bg-ffffff, #FFFFFF); border: 1px solid var(--bd-e2e8f0, #E2E8F0);
          box-shadow: 0 8px 20px rgba(0,0,0,0.06);
          display: flex; align-items: center; justify-content: center;
        }
        .mpr-lock-title {
          font-family: 'Cormorant Garamond', serif;
          font-size: 1.3rem; font-weight: 600; color: var(--fg-0f172a, #0F172A); line-height: 1.2;
        }
        .mpr-lock-sub {
          max-width: 280px; font-size: 0.76rem;
          line-height: 1.55; color: var(--fg-475569, #475569); font-weight: 500;
        }
        .mpr-lock-cta {
          display: inline-flex; align-items: center; gap: 0.5rem;
          padding: 0.72rem 1.4rem; border-radius: 12px;
          background: #0F172A; color: #FFFFFF; text-decoration: none;
          font-size: 0.8rem; font-weight: 700; letter-spacing: 0.04em;
          box-shadow: 0 4px 14px rgba(15,23,42,0.35);
          transition: transform 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
        }
        .mpr-lock-cta:hover {
          transform: translateY(-2px); background: #1E293B;
          box-shadow: 0 8px 24px rgba(15,23,42,0.45);
        }

        .mpr-card-btn {
          display: flex; align-items: center; justify-content: center; gap: 0.55rem;
          width: 100%; padding: 0.9rem; border: none; cursor: pointer;
          border-radius: 16px; font-family: 'DM Sans', sans-serif;
          font-size: 0.88rem; font-weight: 700; margin-bottom: 1.25rem;
          background: linear-gradient(135deg, #0f3d2e 0%, #1b5e42 50%, #c89f3d 100%);
          color: #fffdf6; box-shadow: 0 8px 24px rgba(15,61,46,0.25);
          transition: transform 0.2s ease, box-shadow 0.2s ease; position: relative; overflow: hidden;
        }
        .mpr-card-btn::before {
          content: ''; position: absolute; inset: 0;
          background: linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.08) 50%, transparent 100%);
          transform: translateX(-100%); transition: transform 0.5s ease;
        }
        .mpr-card-btn:hover::before { transform: translateX(100%); }
        .mpr-card-btn:hover { transform: translateY(-2px); box-shadow: 0 14px 32px rgba(15,61,46,0.3); }

        .mpr-panel {
          background: var(--bg-ffffff, white); border-radius: 20px; padding: 1.5rem;
          box-shadow: 0 2px 16px rgba(15,23,42,0.05); margin-bottom: 1rem;
          border: 1px solid rgba(226,232,240,0.8);
          transition: box-shadow 0.2s ease;
        }
        .mpr-panel:hover { box-shadow: 0 4px 24px rgba(15,23,42,0.08); }

        .mpr-section-title {
          font-size: 0.65rem; font-weight: 800; color: var(--fg-1d4ed8, #1D4ED8);
          text-transform: uppercase; letter-spacing: 0.1em;
          margin-bottom: 1.1rem;
          display: flex; align-items: center; gap: 0.6rem;
        }
        .mpr-section-icon {
          width: 28px; height: 28px; border-radius: 8px;
          background: var(--bg-eff6ff, #EFF6FF); display: flex; align-items: center; justify-content: center;
          color: var(--fg-1d4ed8, #1D4ED8); flex-shrink: 0;
        }
        .mpr-section-title::after { content: ''; flex: 1; height: 1px; background: var(--bg-dbeafe, #DBEAFE); }

        .mpr-grid-2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0.85rem; margin-bottom: 0.85rem; }
        .mpr-grid-1 { display: grid; grid-template-columns: 1fr; gap: 0.85rem; margin-bottom: 0.85rem; }
        .mpr-grid-num { display: grid; grid-template-columns: 90px 1fr; gap: 0.85rem; margin-bottom: 0.85rem; }
        .mpr-field { display: flex; flex-direction: column; gap: 0.35rem; min-width: 0; }
        .mpr-label {
          font-size: 0.63rem; font-weight: 700; color: var(--fg-94a3b8, #94A3B8);
          text-transform: uppercase; letter-spacing: 0.06em;
        }
        .mpr-label .opt {
          font-weight: 500; text-transform: none; font-size: 0.6rem; letter-spacing: 0; margin-left: 0.25rem;
        }
        .mpr-input, .mpr-select {
          width: 100%; height: 44px; border-radius: 12px;
          border: 1.5px solid var(--bd-e2e8f0, #E2E8F0); padding: 0 0.85rem;
          font-size: 0.875rem; font-family: 'DM Sans', sans-serif;
          color: var(--fg-0f172a, #0F172A); outline: none; background: var(--bg-fafafa, #FAFAFA);
          transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
          -webkit-appearance: none; appearance: none;
        }
        .mpr-input:focus, .mpr-select:focus {
          border-color: #2D6A4F; background: var(--bg-ffffff, white);
          box-shadow: 0 0 0 3px rgba(45,106,79,0.1);
        }
        .mpr-input:disabled, .mpr-select:disabled {
          background: var(--bg-f8fafc, #F8FAFC); color: var(--fg-94a3b8, #94A3B8);
          cursor: not-allowed; border-color: var(--bd-f1f5f9, #F1F5F9);
        }
        .mpr-select { background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2394A3B8' stroke-width='2'><path d='m6 9 6 6 6-6'/></svg>"); background-repeat: no-repeat; background-position: right 0.75rem center; padding-right: 2.5rem; }

        .mpr-actions { display: flex; gap: 0.75rem; margin-top: 1.5rem; }
        .mpr-btn-primary {
          flex: 1; height: 48px;
          background: linear-gradient(135deg, #1A4731, #2D6A4F);
          color: white; border: none; border-radius: 14px;
          font-weight: 700; font-size: 0.9rem; cursor: pointer;
          display: flex; align-items: center; justify-content: center; gap: 0.5rem;
          box-shadow: 0 4px 14px rgba(26,71,49,0.3);
          transition: transform 0.2s ease, box-shadow 0.2s ease;
        }
        .mpr-btn-primary:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 8px 20px rgba(26,71,49,0.35); }
        .mpr-btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
        .mpr-btn-cancel {
          flex: 1; height: 48px;
          background: var(--bg-f1f5f9, #F1F5F9); color: var(--fg-475569, #475569); border: none; border-radius: 14px;
          font-weight: 700; font-size: 0.9rem; cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          transition: background 0.15s ease;
        }
        .mpr-btn-cancel:hover { background: var(--bg-e2e8f0, #E2E8F0); }

        .mpr-hero, .mpr-panel { scroll-margin-top: 84px; }
        .mpr-missing .mpr-input, .mpr-missing .mpr-select { border-color: #F59E0B; background: rgba(245,158,11,0.10); box-shadow: 0 0 0 3px rgba(245,158,11,0.12); }
        .mpr-missing .mpr-label { color: #D97706; }
        .mpr-req { display: inline-block; margin-left: 0.4rem; padding: 0.05rem 0.5rem; border-radius: 99px; background: rgba(245,158,11,0.18); color: #D97706; font-size: 0.58rem; font-weight: 800; letter-spacing: 0; text-transform: none; vertical-align: middle; }
        .mpr-missing-photo .mpr-edit-photo { animation: mpr-pulse 1.8s ease-out infinite; }
        @keyframes mpr-pulse { 0%,100% { box-shadow: 0 0 0 0 rgba(252,209,22,0.7); } 60% { box-shadow: 0 0 0 12px rgba(252,209,22,0); } }
        .mpr-comp { background: var(--bg-ffffff, white); border: 1px solid rgba(245,158,11,0.5); border-radius: 20px; padding: 1.1rem 1.2rem; margin-bottom: 1.25rem; box-shadow: 0 8px 24px rgba(245,158,11,0.10); animation: mpr-fadein 0.35s ease; }
        .mpr-comp.done { border-color: rgba(16,185,129,0.45); box-shadow: 0 8px 24px rgba(16,185,129,0.10); }
        .mpr-comp-head { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; font-size: 0.92rem; font-weight: 800; color: var(--fg-0f172a, #0F172A); }
        .mpr-comp-pct { font-family: 'DM Mono', monospace; font-size: 0.85rem; color: #D97706; }
        .mpr-comp.done .mpr-comp-pct { color: #059669; }
        .mpr-comp-bar { height: 8px; border-radius: 99px; background: rgba(148,163,184,0.25); overflow: hidden; margin: 0.65rem 0 0.7rem; }
        .mpr-comp-bar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #F59E0B, #FCD116); transition: width 0.5s ease; }
        .mpr-comp.done .mpr-comp-bar i { background: linear-gradient(90deg, #10B981, #34D399); }
        .mpr-comp-sub { margin: 0 0 0.6rem; font-size: 0.78rem; line-height: 1.5; color: var(--fg-475569, #475569); font-weight: 500; }
        .mpr-comp-chips { display: flex; flex-wrap: wrap; gap: 0.4rem; }
        .mpr-comp-chip { padding: 0.28rem 0.7rem; border-radius: 99px; background: rgba(245,158,11,0.15); color: #D97706; font-size: 0.72rem; font-weight: 700; }
        .mpr-comp-go { margin-top: 0.85rem; width: 100%; height: 44px; border: none; border-radius: 12px; cursor: pointer; font-weight: 800; font-size: 0.85rem; background: linear-gradient(135deg, #1A4731, #2D6A4F); color: #fff; }
        .mpr-flash {
          margin-top: 1rem; padding: 0.9rem 1rem; border-radius: 14px;
          font-weight: 700; font-size: 0.8rem; text-align: center;
          display: flex; align-items: center; justify-content: center; gap: 0.5rem;
          animation: mpr-fadein 0.25s ease;
        }
        .mpr-flash.ok { background: var(--bg-ecfdf5, #ECFDF5); color: var(--fg-065f46, #065F46); border: 1px solid var(--bd-a7f3d0, #A7F3D0); }
        .mpr-flash.err { background: var(--bg-fef2f2, #FEF2F2); color: var(--fg-b91c1c, #B91C1C); border: 1px solid var(--bd-fecaca, #FECACA); }
        /* Sur téléphone, le message reste visible au-dessus du menu, où que l'on soit dans la page. */
        @media (max-width: 768px) { .mpr-flash { position: fixed; left: 12px; right: 12px; bottom: calc(96px + env(safe-area-inset-bottom, 0px)); z-index: 1200; box-shadow: 0 10px 28px rgba(0,0,0,.16); } }
        @keyframes mpr-fadein { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }

        @media (max-width: 520px) {
          .mpr-hero { gap: 1rem; padding: 1.5rem 1.25rem; }
          .mpr-avatar { width: 72px; height: 72px; border-radius: 16px; font-size: 1.8rem; }
          .mpr-hero-name { font-size: 1.45rem; }
          .mpr-panel { padding: 1.25rem; }
          .mpr-lock-overlay { padding: 1.5rem 1.25rem; }
          .mpr-grid-2 { grid-template-columns: minmax(0, 1fr); gap: 0.7rem; }
          .mpr-input, .mpr-select { font-size: 16px; }
          .mpr-grid-num { gap: 0.55rem; }
        }
      `}</style>

      <div className="mpr-wrap">

        {/* ── HERO ── */}
        <div className="mpr-hero" id="pf-photo">
          {emblemStripe && <div className="mpr-emblem-stripe" style={{ background: emblemStripe }} aria-hidden="true" />}
          {emblem?.mode === 'IMAGE' && <EmblemFlag emblem={emblem} className="mpr-emblem-image" />}

          <div className={`mpr-avatar-wrap${isMissing('photo') ? ' mpr-missing-photo' : ''}`}>
            <div className="mpr-avatar">
              {currentPhoto ? (
                <Image src={currentPhoto} alt="Profil" width={88} height={88} className="mpr-avatar-img" unoptimized />
              ) : initials}
            </div>
            <label className="mpr-edit-photo" title="Changer la photo">
              <input
                type="file" ref={fileInputRef} hidden accept="image/*"
                onChange={handleQuickPhotoChange} disabled={uploadingPhoto}
              />
              {uploadingPhoto ? (
                <svg width="13" height="13" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" fill="none" style={{ animation: 'mpr-spin 0.8s linear infinite' }}>
                  <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />                </svg>
              ) : (
                <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <path d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              )}
            </label>
          </div>

          <div className="mpr-hero-info">
            <div className="mpr-hero-role">
              <svg width="10" height="10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Membre Officiel
            </div>
            <h2 className="mpr-hero-name">
              {firstName} <em>{lastName}</em>
            </h2>

            <div className="mpr-hero-id">
              ID: {me?.id ? me.id.substring(0, 8) : '—'}
            </div>

            <p className="mpr-hero-email">{me?.email || me?.phone}</p>
          </div>
        </div>

        {/* ── COMPLÉTION DU PROFIL ── */}
        {requiredFields.length > 0 && (
          <div className={`mpr-comp${liveMissing.length === 0 ? ' done' : ''}`} role="status" aria-live="polite">
            <div className="mpr-comp-head">
              <span>{liveMissing.length === 0 ? '🎉 Profil complet' : 'Complétez votre profil'}</span>
              <span className="mpr-comp-pct">{livePct}%</span>
            </div>
            <div className="mpr-comp-bar"><i style={{ width: `${livePct}%` }} /></div>
            {liveMissing.length === 0 ? (
              <p className="mpr-comp-sub" style={{ margin: 0 }}>Votre carte de membre est bien remplie. Merci !</p>
            ) : (
              <>
                <p className="mpr-comp-sub">
                  {liveMissing.length === 1 ? 'Il manque 1 information' : `Il manque ${liveMissing.length} informations`} pour que votre carte de membre soit bien remplie :
                </p>
                <div className="mpr-comp-chips">
                  {liveMissing.map((f) => <span key={f.code} className="mpr-comp-chip">{f.label}</span>)}
                </div>
                {!isEditing && (
                  <button type="button" className="mpr-comp-go" onClick={() => setIsEditing(true)}>Compléter maintenant</button>
                )}
              </>
            )}
          </div>
        )}

        {/* ── CARTE VERROUILLÉE ── */}
        {(isLocked || isExpired) && (
          <div className="mpr-card-lock-banner">
            <div className="mpr-lock-bg" />
            <div className="mpr-lock-overlay">
              <div className="mpr-lock-icon-wrap">
                <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="var(--fg-0f172a, #0F172A)" strokeWidth="1.8">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              </div>
              <div className="mpr-lock-title">Carte verrouillée</div>
              <p className="mpr-lock-sub">
                {isExpired
                  ? "Votre carte a expiré. Veuillez la renouveler pour continuer à l'utiliser."
                  : "Réglez votre adhésion annuelle pour débloquer votre carte membre."}
              </p>
              <Link href="/member/contributions/new" className="mpr-lock-cta">
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                </svg>
                {isExpired ? 'Renouveler ma carte' : 'Régulariser ma cotisation'}
              </Link>
            </div>
          </div>
        )}

        {/* ── TOGGLE CARTE ── */}
        {!isLocked && !isExpired && (
          <button
            type="button"
            className="mpr-card-btn"
            onClick={() => setCardVisible(!cardVisible)}
          >
            <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
            </svg>
            {cardVisible ? 'Masquer ma carte' : 'Afficher ma carte membre'}
          </button>
        )}

        {cardVisible && !isLocked && !isExpired && (
          <div style={{ marginBottom: '1.5rem' }}>
            <VirtualCardWidget card={liveCardData} />
          </div>
        )}

        {/* ── TÉLÉCHARGEMENT PDF DE LA CARTE ── */}
        {!isLocked && !isExpired && (
          <DownloadCardPdfButton card={liveCardData} />
        )}

        {/* ── FORMULAIRE ── */}
        <form onSubmit={handleSubmit}>

          {/* IDENTITÉ & CONTACT */}
          <div className="mpr-panel" id="pf-identite">
            <h3 className="mpr-section-title">
              <span className="mpr-section-icon">
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z" /></svg>
              </span>
              Identité &amp; Contact
            </h3>
            <div className="mpr-grid-2">
              <div className="mpr-field">
                <label className="mpr-label">Prénom</label>
                <input className="mpr-input" value={firstName} onChange={e => setFirstName(e.target.value)} disabled={!isEditing} required />
              </div>
              <div className="mpr-field">
                <label className="mpr-label">Nom</label>
                <input className="mpr-input" value={lastName} onChange={e => setLastName(e.target.value)} disabled={!isEditing} required />
              </div>
            </div>
            <div className="mpr-grid-2" style={{ marginBottom: 0 }}>
              <div className={fcls('phone')}>
                <label className="mpr-label">Téléphone{req('phone')}</label>
                <PhoneInput value={phone} onChange={setPhone} country={country} disabled={!isEditing} className="mpr-input" />
                {!isEditing && <PhoneStatus phone={me?.phone} />}
              </div>
              <div className="mpr-field">
                <label className="mpr-label">{me?.email ? 'Email (fixe)' : 'Email (facultatif)'}</label>
                {me?.email ? (
                  <input className="mpr-input" value={me.email} disabled />
                ) : (
                  <input className="mpr-input" type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} disabled={!isEditing} placeholder="Aucune adresse enregistrée" />
                )}
              </div>
            </div>
          </div>

          {/* NAISSANCE & ORIGINE */}
          <div className="mpr-panel" id="pf-naissance">
            <h3 className="mpr-section-title">
              <span className="mpr-section-icon">
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zM2 12h20" /></svg>
              </span>
              Naissance &amp; Origine
            </h3>
            <div className="mpr-grid-2">
              <div className={fcls('birthDate')}>
                <label className="mpr-label">Date (JJ/MM/AAAA){req('birthDate')}</label>
                <input className="mpr-input" value={birthDate} onChange={handleBirthDateChange} disabled={!isEditing} placeholder="01/01/1990" />
              </div>
              <div className={fcls('placeOfBirth')}>
                <label className="mpr-label">Lieu de naissance{req('placeOfBirth')}</label>
                <input className="mpr-input" value={placeOfBirth} onChange={e => setPlaceOfBirth(e.target.value)} disabled={!isEditing} />
              </div>
            </div>
            <div className="mpr-grid-1">
              <div className={fcls('countryOfBirth')}>
                <label className="mpr-label">Pays de naissance{req('countryOfBirth')}</label>
                {isEditing ? (
                  <ListSelect code="country" value={birthCountry} onChange={setBirthCountry} selectClassName="mpr-select" inputClassName="mpr-input" placeholder="Sélectionnez un pays..." freePlaceholder="Précisez votre pays" />
                ) : (
                  <input className="mpr-input" value={birthCountry} disabled />
                )}
              </div>
            </div>

            <div className="mpr-grid-2" style={{ marginBottom: 0 }}>
              <div className={fcls('originSubPrefecture')}>
                <label className="mpr-label">{labelOf('originCommune', "Commune d'origine")}{req('originSubPrefecture')}</label>
                {isEditing ? (
                  <ListSelect code="originCommune" value={originSubPrefecture} onChange={setOriginSubPrefecture} selectClassName="mpr-select" inputClassName="mpr-input" placeholder="Sélectionnez une commune..." freePlaceholder="Commune, secteur, district..." />
                ) : (
                  <input className="mpr-input" value={originSubPrefecture} disabled />
                )}
              </div>
              <div className={fcls('originVillage')}>
                <label className="mpr-label">{labelOf('originVillage', "Village d'origine")}{req('originVillage')}</label>
                {isEditing ? (
                  <ListSelect code="originVillage" value={originVillage} onChange={setOriginVillage} parentValue={originSubPrefecture} selectClassName="mpr-select" inputClassName="mpr-input" placeholder="Sélectionnez un village..." freePlaceholder="Village ou quartier d'origine" />
                ) : (
                  <input className="mpr-input" value={originVillage} disabled />
                )}
              </div>
            </div>
          </div>

          {/* POSTE & PROFESSION */}
          <div className="mpr-panel" id="pf-poste">
            <h3 className="mpr-section-title">
              <span className="mpr-section-icon">
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
              </span>
              Poste &amp; Profession
            </h3>
            <div className="mpr-grid-2" style={{ marginBottom: 0 }}>
              <div className={fcls('occupation')}>
                <label className="mpr-label">{labelOf('associationRole', "Poste dans l'association")}{req('occupation')}</label>
                {isEditing ? (
                  <ListSelect code="associationRole" value={associationRole} onChange={setAssociationRole} selectClassName="mpr-select" inputClassName="mpr-input" placeholder="Sélectionnez un poste…" freePlaceholder="Précisez le poste" />
                ) : (
                  <input className="mpr-input" value={associationRole} disabled />
                )}
              </div>
              <div className={fcls('occupation')}>
                <label className="mpr-label">{labelOf('profession', "Profession / Situation")}{req('occupation')}</label>
                {isEditing ? (
                  <ListSelect code="profession" value={profession} onChange={setProfession} selectClassName="mpr-select" inputClassName="mpr-input" placeholder="Sélectionnez une profession…" freePlaceholder="Précisez votre profession" />
                ) : (
                  <input className="mpr-input" value={profession} disabled />
                )}
              </div>
            </div>
          </div>

          {/* ADRESSE DE RÉSIDENCE */}
          <div className="mpr-panel" id="pf-adresse">
            <h3 className="mpr-section-title">
              <span className="mpr-section-icon">
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
              </span>
              Adresse de résidence
            </h3>

            <div className="mpr-grid-1">
              <div className={fcls('addressLine1')}>
                <label className="mpr-label">Adresse de résidence{req('addressLine1')}</label>
                <input className="mpr-input" value={addressLine1} onChange={e => setAddressLine1(e.target.value)} disabled={!isEditing} placeholder="N° et nom de rue" />
              </div>
            </div>

            <div className="mpr-grid-2">
              <div className="mpr-field">
                <label className="mpr-label">Code postal <span className="opt">(Optionnel)</span></label>
                <input className="mpr-input" value={postalCode} onChange={e => setPostalCode(e.target.value)} disabled={!isEditing} />
              </div>
              <div className={fcls('city')}>
                <label className="mpr-label">Ville{req('city')}</label>
                <input className="mpr-input" value={city} onChange={e => setCity(e.target.value)} disabled={!isEditing} />
              </div>
            </div>

            <div className="mpr-grid-1" style={{ marginBottom: 0 }}>
              <div className={fcls('country')}>
                <label className="mpr-label">{labelOf('country', "Pays")}{req('country')}</label>
                {isEditing ? (
                  <ListSelect code="country" value={country} onChange={setCountry} selectClassName="mpr-select" inputClassName="mpr-input" placeholder="Sélectionnez un pays..." freePlaceholder="Précisez votre pays" />
                ) : (
                  <input className="mpr-input" value={country} disabled />
                )}
              </div>
            </div>
          </div>

          {/* ACTIONS */}
          <div className="mpr-actions">
            {!isEditing ? (
              <button type="button" className="mpr-btn-primary" onClick={() => setIsEditing(true)}>
                <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.3">
                  <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                Modifier mes informations
              </button>
            ) : (
              <>
                <button type="button" className="mpr-btn-cancel" onClick={handleCancel}>
                  Annuler
                </button>
                <button type="submit" className="mpr-btn-primary" disabled={saving}>
                  {saving ? (
                    <>
                      <svg width="14" height="14" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" fill="none" style={{ animation: 'mpr-spin 0.8s linear infinite' }}>
                        <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
                      </svg>
                      Sauvegarde…
                    </>
                  ) : (
                    <>
                      <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.3">
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                      Enregistrer
                    </>
                  )}
                </button>
              </>
            )}
          </div>

          {/* MESSAGES */}
          {(message || photoMessage) && (
            <div className={`mpr-flash ${(message?.ok || photoMessage?.ok) ? 'ok' : 'err'}`}>
              {(message?.ok || photoMessage?.ok) ? (
                <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              ) : (
                <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
              )}
              {message?.text || photoMessage?.text}
            </div>
          )}
        </form>
      </div>
    </AppShell>
  );
}