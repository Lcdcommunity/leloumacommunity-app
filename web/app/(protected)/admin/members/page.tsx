// web/app/(protected)/admin/members/page.tsx
// v+ — 🔥 CORRIGÉ (30/12/2026) : Numéros de téléphone : champ commun (indicatif automatique) ; un numéro effacé est bien envoyé au serveur.
// 🔥 MODIFIÉ : membres sans e-mail (création, affichage, confirmation de suppression, mot de passe provisoire).
//
// v1.5 — 🔁 RETOUR AUX LIGNES CLIQUABLES (choix du propriétaire) : l'annuaire en cartes est abandonné, la liste
//   redevient celle d'avant. Les boutons d'action (Appeler, WhatsApp, Email, Carte) sont désormais DANS la fiche
//   qui s'ouvre (components/admin/MemberQuickActions) ; « Voir la carte » y est déplacé. La fiche montre la photo et,
//   pour un admin de plusieurs antennes, l'antenne du membre. Le rejet d'une demande demande confirmation.
//   🔥 CORRIGÉ : seuls les 100 premiers membres étaient visibles (« Afficher plus ») ; la recherche relançait une
//   requête à chaque frappe, avec risque d'afficher une réponse périmée ; un e-mail long débordait de la fiche ;
//   la confirmation recouvrait le menu du bas sur mobile ; les champs de la fenêtre d'export n'avaient aucun style.
//
// v1.4 — 🔁 Annuaire en cartes animées (abandonné en v1.5).
//
// v1.3 — 🔥 CORRIGÉ : communes et villages d'origine, postes, professions et pays n'étaient plus acceptables « en dur »
//   (multi-association) : ils viennent des listes gérées par le super admin (<ListSelect>). Écran « Compte créé » :
//   le mot de passe ne déborde plus (composant CreatedAccountCard : copie, WhatsApp, membre suivant). Mobile :
//   barre de recherche sur sa propre ligne, champs en 16 px (plus de zoom automatique).
//
// 🌙 MODE SOMBRE (correctif) : fonds clairs oubliés (dégradés, rgba quasi blancs, palettes locales) convertis en variables --bg-*/--bgc-* (palette dans app/theme-dark.css). Mode clair strictement identique.
//
// 🌍 LANGUES : dates et montants formatés dans la langue active (appLocale()) au lieu de 'fr-FR' en dur.
//
// v1.2 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
// v1.1 - Fix: nom/email non tronqués (colonne Membre + colonne Email) + badge de statut non tronqué
'use client';

import { appLocale } from '../../../../lib/languages';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppShell } from '../../../../components/layout/AppShell';
import { api, type MyTransferAntenna } from '../../../../lib/api-client';
import { formatDate, fullName } from '../../../../lib/format';
import type { UserSummary, UserStatus } from '../../../../types/user';
import { MemberCardPreviewModal } from '../../../../components/admin/MemberCardPreviewModal';
import { CreatedAccountCard } from '../../../../components/admin/CreatedAccountCard';
import { MemberQuickActions } from '../../../../components/admin/MemberQuickActions';
import { ListSelect } from '../../../../components/form-lists/ListSelect';
import { useFormLists } from '../../../../hooks/useFormLists';
import { TemporaryPasswordButton } from '../../../../components/accounts/TemporaryPasswordButton';
import { PhoneInput } from '../../../../components/phone/PhoneInput';

/* ══════════════════════════════════════════════════════ TYPES */
type ExtendedMember = UserSummary & {
  city?: string;
  country?: string;
  postalCode?: string;
  addressLine1?: string;
  originSubPrefecture?: string;
  originVillage?: string;
  birthDate?: string | Date;
  placeOfBirth?: string;
  birthCountry?: string;
  professionalStatus?: string;
  function?: string;
  profilePhotoUrl?: string | null;
  antennaName?: string | null;
};

interface EditMemberData {
  firstName: string;
  lastName: string;
  phone: string;
  professionalStatus: string;
  function: string;
  birthDate: string;
  placeOfBirth: string;
  birthCountry: string;
  originSubPrefecture: string;
  originVillage: string;
  addressLine1: string;
  postalCode: string;
  city: string;
  country: string;
}

/* ══════════════════════════════════════════════════════ FONCTIONS UTILITAIRES GLOBALES */

function renderInfoValue(value: string | null | undefined) {
  if (!value || value.trim() === '') {
    return <span style={{ color: 'var(--fg-9ca3af, #9CA3AF)', fontStyle: 'italic', fontWeight: 500 }}>Non renseigné</span>;
  }
  return value;
}

function Initials({ name, color = '#2563EB' }: { name: string; color?: string }) {
  const parts = name.trim().split(' ');
  const txt = ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
  return (
    <div style={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0, background: `linear-gradient(135deg,${color},${color}cc)`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontFamily: "'Cormorant Garamond',serif", fontSize: '.85rem', fontWeight: 700 }}>
      {txt}
    </div>
  );
}

function BigInitials({ name, color = '#2563EB', photoUrl }: { name: string; color?: string; photoUrl?: string | null }) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const parts = name.trim().split(' ');
  const txt = ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
  return (
    <div style={{ width: 64, height: 64, borderRadius: '50%', flexShrink: 0, overflow: 'hidden', background: `linear-gradient(135deg,${color},${color}cc)`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontFamily: "'Cormorant Garamond',serif", fontSize: '1.5rem', fontWeight: 700, boxShadow: `0 8px 16px ${color}33` }}>
      {photoUrl && photoUrl !== brokenUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt="" onError={() => setBrokenUrl(photoUrl)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        txt
      )}
    </div>
  );
}

const USER_STATUS_MAP: Record<string, { label: string; color: string; bg: string; border: string }> = {
  ACTIVE:           { label: 'Actif',              color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' },
  PENDING_APPROVAL: { label: 'En attente',         color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
  EMAIL_UNVERIFIED: { label: 'Email non vérif.',   color: '#6B7280', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' },
  SUSPENDED:        { label: 'Suspendu',           color: '#DC2626', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)' },
  REJECTED:         { label: 'Rejeté',             color: '#7C3AED', bg: 'var(--bg-f5f3ff, #F5F3FF)', border: 'var(--bd-ddd6fe, #DDD6FE)' },
  DELETED:          { label: 'Supprimé',           color: '#9CA3AF', bg: 'var(--bg-f9fafb, #F9FAFB)', border: 'var(--bd-e5e7eb, #E5E7EB)' },
};

const ROLE_MAP: Record<string, string> = {
  SYSTEM_ADMIN: 'Chef',
  SUPER_ADMIN: 'S.Admin',
  ANTENNA_ADMIN: 'A.Admin',
  MEMBER: 'Membre',
};

function UserStatusBadge({ status }: { status: string }) {
  const s = USER_STATUS_MAP[status] ?? USER_STATUS_MAP['PENDING_APPROVAL'];
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.25rem', fontSize: 'clamp(0.6rem, 2vw, 0.68rem)', fontWeight: 800, color: s.color, background: s.bg, border: `1px solid ${s.border}`, borderRadius: 99, padding: '.15rem .45rem', lineHeight: 1.3 }}>
      <span style={{ width: 5, height: 5, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
      <span>{s.label}</span>
    </span>
  );
}

/* ══════════════════════════════════════════════════════ EXPORT EXCEL STYLÉ */
// 🔥 AJOUT : remplace le CSV brut précédent (aucune mise en forme à
// l'ouverture) par un vrai .xlsx mis en forme, même approche que
// super-admin/members/page.tsx::generateStyledExcel — ExcelJS chargé
// dynamiquement uniquement au clic sur "Télécharger" (n'alourdit pas le
// bundle initial), build navigateur du paquet pour éviter les soucis de
// bundler Next.js (fs/stream).
type ExportRowMember = ExtendedMember & {
  lateMonths?: number;
  antennaName?: string | null;
};

// Types minimalistes pour la portion d'ExcelJS utilisée ici
// (le sous-chemin importé dynamiquement n'a pas de déclarations de types)
type ExcelCell = Record<string, unknown>;

interface ExcelRow {
  height?: number;
  eachCell: (callback: (cell: ExcelCell) => void) => void;
  getCell: (key: string) => ExcelCell;
}

interface ExcelWorksheet {
  columns: unknown;
  autoFilter?: unknown;
  addRow: (data: Record<string, unknown>) => ExcelRow;
  getRow: (index: number) => ExcelRow;
}

interface ExcelWorkbookInstance {
  creator: string;
  created: Date;
  addWorksheet: (name: string, options?: Record<string, unknown>) => ExcelWorksheet;
  xlsx: { writeBuffer: () => Promise<ArrayBuffer> };
}

interface ExcelJSNamespace {
  Workbook: new () => ExcelWorkbookInstance;
}

async function generateStyledExcel(rows: ExportRowMember[], isLateExport: boolean) {
  // @ts-expect-error — build navigateur d'ExcelJS, sans déclarations de types pour ce sous-chemin
  const ExcelJSModule = (await import('exceljs/dist/exceljs.min.js')) as unknown as
    ExcelJSNamespace & { default?: ExcelJSNamespace };
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'AssoGlobal';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(isLateExport ? 'Retardataires' : 'Membres', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const columns = isLateExport
    ? [
        { header: 'Nom',              key: 'lastName',    width: 18 },
        { header: 'Prénom',           key: 'firstName',   width: 18 },
        { header: 'Email',            key: 'email',       width: 30 },
        { header: 'Téléphone',        key: 'phone',       width: 16 },
        { header: 'Antenne',          key: 'antennaName', width: 18 },
        { header: 'Mois de retard',   key: 'lateMonths',  width: 14 },
        { header: 'Date Inscription', key: 'createdAt',   width: 16 },
      ]
    : [
        { header: 'Nom',              key: 'lastName',  width: 18 },
        { header: 'Prénom',           key: 'firstName', width: 18 },
        { header: 'Email',            key: 'email',     width: 30 },
        { header: 'Téléphone',        key: 'phone',     width: 16 },
        { header: 'Rôle',             key: 'role',      width: 14 },
        { header: 'Statut',           key: 'status',    width: 14 },
        { header: 'Date Inscription', key: 'createdAt', width: 16 },
      ];

  sheet.columns = columns;

  const headerRow = sheet.getRow(1);
  headerRow.height = 22;
  headerRow.eachCell((cell: ExcelCell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      top:    { style: 'thin', color: { argb: 'FF1D4ED8' } },
      bottom: { style: 'thin', color: { argb: 'FF1D4ED8' } },
    };
  });

  rows.forEach((u, idx) => {
    const rowData: Record<string, unknown> = isLateExport
      ? {
          lastName: u.lastName,
          firstName: u.firstName,
          email: u.email,
          phone: u.phone || '-',
          antennaName: u.antennaName || '-',
          lateMonths: u.lateMonths ?? 0,
          createdAt: formatDate(u.createdAt),
        }
      : {
          lastName: u.lastName,
          firstName: u.firstName,
          email: u.email,
          phone: u.phone || '-',
          role: ROLE_MAP[u.role] || u.role,
          status: USER_STATUS_MAP[u.status]?.label || u.status,
          createdAt: formatDate(u.createdAt),
        };

    const row = sheet.addRow(rowData);
    const isEven = idx % 2 === 1;

    row.eachCell((cell: ExcelCell) => {
      cell.border = {
        top:    { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left:   { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right:  { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      cell.alignment = { vertical: 'middle' };
      if (isEven) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
    });

    if (isLateExport) {
      const months = u.lateMonths ?? 0;
      const severity = months >= 12 ? 'FFDC2626' : months >= 6 ? 'FFD97706' : 'FF2563EB';
      row.getCell('lateMonths').font = { bold: true, color: { argb: severity } };
    } else {
      const st = USER_STATUS_MAP[u.status];
      if (st) {
        row.getCell('status').font = { bold: true, color: { argb: `FF${st.color.replace('#', '')}` } };
      }
    }
  });

  const lastColLetter = String.fromCharCode(64 + columns.length);
  sheet.autoFilter = { from: 'A1', to: `${lastColLetter}1` };

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Export_${isLateExport ? 'Retardataires' : 'Membres'}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/* ══════════════════════════════════════════════════════ PAGE PRINCIPALE */
const PAGE_SIZE = 100;

export default function AdminMembersDirectoryPage() {
  const [members, setMembers] = useState<UserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [search, setSearch] = useState('');
  const requestRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');

  // États de modale détaillée
  const [selectedUser, setSelectedUser] = useState<ExtendedMember | null>(null);
  const [viewingCard, setViewingCard] = useState<ExtendedMember | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [saveOk, setSaveOk] = useState(false);

  // États d'édition dans la modale
  const [isEditing, setIsEditing] = useState(false);
  const [editData, setEditData] = useState<EditMemberData>({
    firstName: '', lastName: '', phone: '', professionalStatus: '', function: '',
    birthDate: '', placeOfBirth: '', birthCountry: '', originSubPrefecture: '',
    originVillage: '', addressLine1: '', postalCode: '',
    city: '', country: ''
  });
  const { labelOf } = useFormLists();

  // États pour la création de membre (TOUS LES CHAMPS DU SIGNUP)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createdPassword, setCreatedPassword] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    firstName: '', lastName: '', email: '', password: '', phone: '',
    birthDate: '', placeOfBirth: '', birthCountry: '',
    originSubPrefecture: '', originVillage: '', professionalStatus: '', function: '',
    addressLine1: '', postalCode: '', city: '', country: ''
  });

  // États pour la sélection d'antenne (multi-antenne)
  const [antennas, setAntennas] = useState<MyTransferAntenna[]>([]);
  const [antennaId, setAntennaId] = useState('');

  useEffect(() => {
    let cancelled = false;
    api.getMyTransferAntennas()
      .then((res) => { if (!cancelled) setAntennas(res); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // ⚡ ÉTATS D'EXPORTATION (NOUVEAU)
  const [exportModalType, setExportModalType] = useState<'PDF' | 'EXCEL' | null>(null);
  const [exportStartMonth, setExportStartMonth] = useState('');
  const [exportEndMonth, setExportEndMonth] = useState('');
  const [exportStatus, setExportStatus] = useState('');
  // 🔥 AJOUT : filtre "retardataires" — réutilise la route existante
  // GET /admin/late-members (admin.service.ts::listLateMembers, déjà
  // scopée sur la/les antenne(s) de cet admin, seuil 1 mois). Pas de
  // filtre devise ici : toutes les antennes d'un même admin partagent
  // obligatoirement la même devise (cf. createAntennaAdmin côté backend).
  const [exportLateOnly, setExportLateOnly] = useState(false);
  const [pdfData, setPdfData] = useState<Array<ExtendedMember & { lateMonths?: number; antennaName?: string | null }> | null>(null);
  const [pdfIsLateExport, setPdfIsLateExport] = useState(false);

  // La recherche part 350 ms après la dernière frappe.
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = q.trim();
      if (next === search) return;
      setSearch(next);
      setLimit(PAGE_SIZE);
    }, 350);
    return () => clearTimeout(timer);
  }, [q, search]);

  const loadMembers = useCallback(async () => {
    const request = ++requestRef.current;
    setError(null); 
    setLoading(true);
    try {
      const res = await api.listAntennaMembers({
        page: 1, 
        pageSize: limit,
        q: search || undefined,
        status: status || undefined,
      });
      // Seule la dernière demande a le droit d'écrire à l'écran.
      if (request !== requestRef.current) return;
      setMembers(res.items);
      setTotal(res.total ?? res.items.length);
    } catch (err) {
      if (request === requestRef.current) setError(err instanceof Error ? err.message : 'Erreur lors du chargement des membres');
    } finally { 
      if (request === requestRef.current) setLoading(false); 
    }
  }, [limit, search, status]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadMembers(); }, 0);
    return () => clearTimeout(timer);
  }, [loadMembers]);

  /** Bouton « Filtrer » / touche Entrée : sans attendre la temporisation. */
  const applySearch = () => {
    const next = q.trim();
    if (next === search) {
      void loadMembers();
      return;
    }
    setSearch(next);
    setLimit(PAGE_SIZE);
  };

  /* ── Actions ── */
  const openMemberModal = (u: UserSummary) => {
    setSelectedUser(u as ExtendedMember);
    setIsEditing(false);
  };

  const startEditMode = () => {
    if (!selectedUser) return;

    setEditData({
      firstName: selectedUser.firstName || '', 
      lastName: selectedUser.lastName || '', 
      phone: selectedUser.phone || '',
      professionalStatus: selectedUser.professionalStatus || '', 

      function: selectedUser.function || '',

      birthDate: selectedUser.birthDate ? new Date(selectedUser.birthDate).toLocaleDateString(appLocale()) : '',
      placeOfBirth: selectedUser.placeOfBirth || '', 

      birthCountry: selectedUser.birthCountry || '',
      originSubPrefecture: selectedUser.originSubPrefecture || '',

      originVillage: selectedUser.originVillage || '',
      addressLine1: selectedUser.addressLine1 || '', 
      postalCode: selectedUser.postalCode || '', 
      city: selectedUser.city || '', 

      country: selectedUser.country || '',
    });
    setIsEditing(true);
  };

  const convertDateToISO = (dateStr: string): string | undefined => {
    if (!dateStr || dateStr.length !== 10) return undefined;
    const [day, month, year] = dateStr.split('/');
    return `${year}-${month}-${day}`;
  };

  const handleUpdateStatus = async (newStatus: UserStatus) => {
    if (!selectedUser) return;
    if (newStatus === 'REJECTED' && !window.confirm(`Rejeter la demande de ${fullName(selectedUser)} ?`)) return;
    setActionLoading(newStatus);
    try {
      if (newStatus === 'ACTIVE') await api.approveMemberAccountAntenna(selectedUser.id);
      else if (newStatus === 'REJECTED') await api.rejectMemberAccountAntenna(selectedUser.id);
      await loadMembers();
      setSelectedUser(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la mise à jour.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async () => {
    if (!selectedUser) return;
    // Compte sans e-mail : on confirme avec le numéro de téléphone.
    const expected = selectedUser.email || selectedUser.phone || fullName(selectedUser);
    const typed = window.prompt(`ATTENTION : Vous êtes sur le point de supprimer définitivement le compte de ${fullName(selectedUser)}.\n\nPour confirmer, veuillez taper exactement : ${expected}`);
    if (typed !== expected) {
      if (typed !== null) alert('La saisie ne correspond pas. Suppression annulée.');
      return;
    }
    setActionLoading('DELETE');
    try {
      await api.deleteUser(selectedUser.id);
      await loadMembers();
      setSelectedUser(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la suppression.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setActionLoading('EDIT');
    setSaveOk(false);
    try {
      await api.updateAntennaMember(selectedUser.id, {
        firstName: editData.firstName.trim() || undefined, 
        lastName: editData.lastName.trim() || undefined,
        // Chaîne vide transmise : elle efface le numéro.
        phone: editData.phone.trim(), 
        professionalStatus: editData.professionalStatus || undefined,
        function: editData.function.trim() || undefined, 
        birthDate: convertDateToISO(editData.birthDate) || undefined,
        placeOfBirth: editData.placeOfBirth.trim() || undefined, 
        birthCountry: editData.birthCountry.trim() || undefined,
        originSubPrefecture: editData.originSubPrefecture.trim() || undefined, 
        // Chaîne vide transmise : permet d'effacer un village (ex. changement de commune).
        originVillage: editData.originVillage.trim(),
        addressLine1: editData.addressLine1.trim() || undefined, 
        postalCode: editData.postalCode.trim() || undefined, 
        city: editData.city.trim() || undefined, 
        country: editData.country.trim() || undefined,
      });

      setIsEditing(false);
      setSelectedUser(null);
      await loadMembers();
      setSaveOk(true);
      setTimeout(() => setSaveOk(false), 4000);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la modification du compte.");
    } finally {
      setActionLoading(null);
    }
  };  

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreating(true);
    if (antennas.length > 1 && !antennaId) {
      alert('Veuillez sélectionner une antenne.');
      setIsCreating(false);
      return;
    }
    try {
      if (!formData.email.trim() && !formData.country && !/^\s*(\+|00)/.test(formData.phone)) {
        alert("Sans e-mail, saisissez un numéro de téléphone avec l'indicatif (ex. +33, +224).");
        setIsCreating(false);
        return;
      }
      await api.createAntennaMember({
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email.trim() || undefined,
        password: formData.password,
        phone: formData.phone || undefined,
        antennaId: antennaId || undefined,
        city: formData.city || undefined,
        country: formData.country || undefined,
        originSubPrefecture: formData.originSubPrefecture || undefined,
        originVillage: formData.originVillage || undefined,
        professionalStatus: formData.professionalStatus || undefined,
        function: formData.function || undefined,
        birthDate: convertDateToISO(formData.birthDate) || undefined,
        placeOfBirth: formData.placeOfBirth || undefined,
        birthCountry: formData.birthCountry || undefined,
        addressLine1: formData.addressLine1 || undefined,
        postalCode: formData.postalCode || undefined,
      });

      setCreatedPassword(formData.password);
      await loadMembers(); 
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de la création du compte.");
    } finally {
      setIsCreating(false);
    }
  };

  /** Vide le formulaire sans fermer la fenêtre (enchaîner les créations, antenne conservée). */
  const clearCreateForm = () => {
    setCreatedPassword(null);
    setFormData({
      firstName: '', lastName: '', email: '', password: '', phone: '',
      birthDate: '', placeOfBirth: '', birthCountry: '',
      originSubPrefecture: '', originVillage: '', professionalStatus: '', function: '',
      addressLine1: '', postalCode: '', city: '', country: ''
    });
  };

  const resetCreateForm = () => {
    setIsCreateModalOpen(false);
    setAntennaId('');
    clearCreateForm();
  };

  const handleCreateBirthDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 8) value = value.slice(0, 8);
    let formatted = value;
    if (value.length > 2) formatted = `${value.slice(0, 2)}/${value.slice(2)}`;
    if (value.length > 4) formatted = `${value.slice(0, 2)}/${value.slice(2, 4)}/${value.slice(4)}`;
    setFormData({ ...formData, birthDate: formatted });
  };

  const handleEditBirthDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 8) value = value.slice(0, 8);
    let formatted = value;
    if (value.length > 2) formatted = `${value.slice(0, 2)}/${value.slice(2)}`;
    if (value.length > 4) formatted = `${value.slice(0, 2)}/${value.slice(2, 4)}/${value.slice(4)}`;
    setEditData({ ...editData, birthDate: formatted });
  };

  // ⚡ FONCTION D'EXPORTATION (NOUVEAU)
  const executeExport = async () => {
    try {
      setActionLoading('EXPORT');

      let exportData: Array<ExtendedMember & { lateMonths?: number; antennaName?: string | null }> = [];

      if (exportLateOnly) {
        // 🔥 AJOUT : export "Retardataires" — réutilise telle quelle la
        // route déjà existante GET /admin/late-members (pageSize élevé
        // pour récupérer la liste complète plutôt qu'une page).
        const lateRes = await api.listLateMembersOver3Months({ page: 1, pageSize: 10000 });
        exportData = lateRes.items as unknown as Array<ExtendedMember & { lateMonths?: number; antennaName?: string | null }>;
      } else {
        const fetchRes = await api.listAntennaMembers({
          page: 1,
          pageSize: 10000,
          status: exportStatus || undefined
        });
        exportData = fetchRes.items as ExtendedMember[];
      }

      if (exportStartMonth) {
        const start = new Date(`${exportStartMonth}-01T00:00:00Z`);
        exportData = exportData.filter(u => new Date(u.createdAt) >= start);
      }
      if (exportEndMonth) {
        const end = new Date(`${exportEndMonth}-01T00:00:00Z`);
        end.setMonth(end.getMonth() + 1);
        exportData = exportData.filter(u => new Date(u.createdAt) < end);
      }

      if (exportData.length === 0) {
        alert(exportLateOnly ? "Aucun retardataire ne correspond à ces critères." : "Aucun membre ne correspond à ces critères d'exportation.");
        return;
      }

      if (exportModalType === 'EXCEL') {
        // 🔥 AJOUT : vrai fichier .xlsx mis en forme (ExcelJS), à la place
        // du CSV brut précédent — cf. generateStyledExcel() plus haut.
        await generateStyledExcel(exportData, exportLateOnly);
        setExportModalType(null);
      } else if (exportModalType === 'PDF') {
        setPdfIsLateExport(exportLateOnly);
        setPdfData(exportData);
        setTimeout(() => {
          window.print();
          setPdfData(null);
          setExportModalType(null);
        }, 300);
      }
    } catch (err) {
      console.error(err);
      alert("Erreur lors de l'exportation des données.");
    } finally {
      setActionLoading(null);
    }
  };

  /* ── Table styles ── */
  const thStyle: React.CSSProperties = { padding: '.65rem .9rem', fontSize: '.62rem', fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--fg-374151, #374151)', textAlign: 'left', background: 'rgb(var(--bgc-248-250-252, 248 250 252) / .6)', whiteSpace: 'nowrap' };
  const tdStyle: React.CSSProperties = { padding: '.75rem .9rem', verticalAlign: 'middle', fontSize: '.8rem', color: 'var(--fg-111827, #111827)' };
  const trStyle = (i: number): React.CSSProperties => ({ borderBottom: '1px solid rgba(37,99,235,.055)', animation: 'aaFadeInUp .4s cubic-bezier(.22,1,.36,1) both', animationDelay: `${Math.min(i % PAGE_SIZE, 20) * 0.03}s`, cursor: 'pointer' });

  return (
    <AppShell title="Annuaire des membres">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@300;400;500;600;700;800&display=swap');
        .aa-wrap { font-family: 'DM Sans', sans-serif; padding: clamp(1rem, 3vw, 2rem); max-width: 1200px; margin: 0 auto; }
        .aa-header { margin-bottom: 1.5rem; animation: aaFadeInUp 0.5s 0.04s cubic-bezier(.22,1,.36,1) both; display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 1rem; }
        .aa-eyebrow { font-size: 0.67rem; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: var(--fg-2563eb, #2563EB); margin-bottom: 0.35rem; display: flex; align-items: center; gap: 0.4rem; }
        .aa-dot { width: 6px; height: 6px; background: #3B82F6; border-radius: 50%; animation: aapulse 2s ease-in-out infinite; }
        @keyframes aapulse { 0%,100%{opacity:1} 50%{opacity:.3} }
        .aa-title { font-family: 'Cormorant Garamond', serif; font-size: clamp(1.45rem, 3vw, 1.85rem); font-weight: 600; color: var(--fg-111827, #111827); letter-spacing: -0.02em; line-height: 1.15; }
        .aa-title span { background: linear-gradient(135deg,#1D4ED8,#3B82F6); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; }
        
        .sm-export-group { display: flex; gap: .5rem; flex-wrap: wrap; }
        .btn-export { height: 38px; padding: 0 1.2rem; border-radius: 10px; border: none; color: white; font-weight: 800; font-size: .75rem; cursor: pointer; display: flex; align-items: center; gap: 8px; transition: transform 0.2s, box-shadow 0.2s; }
        .btn-export:hover { transform: translateY(-2px); filter: brightness(1.1); }
        .btn-pdf { background: linear-gradient(135deg, #991B1B, #DC2626); box-shadow: 0 4px 12px rgba(220,38,38,0.2); }
        .btn-excel { background: linear-gradient(135deg, #059669, #10B981); box-shadow: 0 4px 12px rgba(16,185,129,0.2); }

        .aa-add-btn { background: #059669; color: white; border: none; padding: 0 1.2rem; height: 38px; border-radius: 10px; font-weight: 800; font-size: 0.75rem; cursor: pointer; display: flex; align-items: center; gap: 0.4rem; box-shadow: 0 4px 12px rgba(5,150,105,0.2); transition: transform 0.2s, box-shadow 0.2s; }
        .aa-add-btn:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgba(5,150,105,0.3); }
        
        .aa-toolbar { display: flex; gap: clamp(0.35rem, 1.5vw, 0.65rem); align-items: center; flex-wrap: nowrap; padding: 1rem clamp(0.5rem, 2vw, 1.3rem); border-bottom: 1px solid rgba(37,99,235,.07); overflow: hidden; }
        .aa-sw { position: relative; flex: 1; min-width: 0; }
        .aa-si { position: absolute; left: clamp(0.5rem, 1.5vw, 0.8rem); top: 50%; transform: translateY(-50%); color: var(--fg-9ca3af, #9CA3AF); pointer-events: none; }
        .aa-search { width: 100%; height: 40px; border-radius: 11px; border: 1px solid rgba(37,99,235,.15); background: var(--bgw-88, rgba(255,255,255,.88)); padding: 0 0.5rem 0 clamp(1.7rem, 4vw, 2.3rem); font-family: 'DM Sans', sans-serif; font-size: clamp(0.75rem, 2vw, 0.83rem); color: var(--fg-111827, #111827); outline: none; transition: border-color .2s, box-shadow .2s; }
        .aa-search:focus { border-color: rgba(37,99,235,.4); box-shadow: 0 0 0 3px rgba(37,99,235,.08); background: var(--bg-ffffff, white); }
        .aa-select { flex: 0 1 auto; min-width: 0; height: 40px; border-radius: 11px; border: 1px solid rgba(37,99,235,.15); background: var(--bgw-88, rgba(255,255,255,.88)); padding: 0 clamp(1.2rem, 3vw, 2rem) 0 clamp(0.3rem, 1vw, 0.85rem); font-family: 'DM Sans', sans-serif; font-size: clamp(0.7rem, 2vw, 0.82rem); color: var(--fg-374151, #374151); font-weight: 600; outline: none; appearance: none; cursor: pointer; background-image: url("data:image/svg+xml,%3Csvg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236B7280' stroke-width='2.5' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' d='M19 9l-7 7-7-7'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right clamp(0.25rem, 1vw, 0.65rem) center; }
        .aa-filter-btn { flex: 0 0 auto; height: 40px; padding: 0 clamp(0.6rem, 2vw, 1.4rem); border-radius: 11px; background: linear-gradient(135deg,#1D4ED8,#2563EB); border: none; color: white; cursor: pointer; font-weight: 700; font-size: clamp(0.75rem, 2vw, 0.8rem); box-shadow: 0 3px 10px rgba(37,99,235,.28); }
        
        .aa-members-panel { background: rgb(var(--bgc-253-253-255, 253 253 255) / .93); backdrop-filter: blur(12px); border-radius: 20px; border: 1px solid rgba(37,99,235,.09); box-shadow: 0 2px 14px rgba(37,99,235,.05); overflow: hidden; animation: aaFadeInUp 0.5s 0.1s cubic-bezier(.22,1,.36,1) both; }
        .aa-members-head { padding: 1rem 1.3rem; border-bottom: 1px solid rgba(37,99,235,.07); display: flex; align-items: center; justify-content: space-between; }
        .aa-members-title { font-size: 0.73rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--fg-1f2937, #1F2937); display: flex; align-items: center; gap: 0.5rem; }
        .aa-members-ico { width: 26px; height: 26px; border-radius: 7px; background: var(--bg-eff6ff, #EFF6FF); color: var(--fg-2563eb, #2563EB); display: flex; align-items: center; justify-content: center; }
        .aa-count-chip { font-size: 0.67rem; font-weight: 800; padding: 0.17rem 0.5rem; border-radius: 99px; background: var(--bg-eff6ff, #EFF6FF); color: var(--fg-1d4ed8, #1D4ED8); border: 1px solid var(--bd-bfdbfe, #BFDBFE); }
        .export-flex-row { display: flex; flex-wrap: wrap; gap: 1rem; }
        .export-flex-item { flex: 1 1 140px; min-width: 0; }
        .export-flex-item.full { flex-basis: 100%; }
        .aa-more { display: flex; flex-direction: column; align-items: center; gap: 0.55rem; padding: 0.9rem 1rem 1.1rem; border-top: 1px solid rgba(37,99,235,.07); }
        .aa-more p { margin: 0; font-size: 0.72rem; font-weight: 700; color: var(--fg-6b7280, #6B7280); }
        .aa-more button { min-height: 42px; padding: 0 1.3rem; border-radius: 12px; border: 1.5px solid var(--bd-bfdbfe, #BFDBFE); background: var(--bg-eff6ff, #EFF6FF); color: var(--fg-1d4ed8, #1D4ED8); font: inherit; font-size: 0.8rem; font-weight: 800; cursor: pointer; }
        .aa-more button:disabled { opacity: 0.6; cursor: wait; }
        .aa-error { display: flex; align-items: center; gap: 0.6rem; padding: 0.9rem 1.1rem; background: var(--bg-fef2f2, #FEF2F2); border: 1px solid var(--bd-fecaca, #FECACA); border-radius: 12px; color: var(--fg-b91c1c, #B91C1C); font-size: 0.8rem; font-weight: 700; margin: 1.2rem; }
        .aa-loader { display: flex; align-items: center; justify-content: center; padding: 3rem; gap: 0.75rem; color: var(--fg-6b7280, #6B7280); font-size: 0.82rem; font-weight: 600; }
        .aa-ring { width: 24px; height: 24px; border: 2.5px solid rgba(37,99,235,.1); border-top-color: #2563EB; border-radius: 50%; animation: aaspin 0.8s linear infinite; }
        .aa-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2.5rem 1rem; gap: 0.65rem; color: var(--fg-9ca3af, #9CA3AF); }
        .aa-mt { width: 100%; border-collapse: collapse; }
        .aa-mt tr { border-bottom: 1px solid rgba(37,99,235,.05); transition: background 0.15s; }
        .aa-mt tr:last-child { border-bottom: none; }
        .aa-row-clickable:hover { background: rgba(37,99,235,0.03) !important; }

        /* ── MODAL STYLES ── */
        .aa-modal-overlay { position: fixed; inset: 0; background: rgba(17, 24, 39, 0.5); backdrop-filter: blur(6px); z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 1rem; animation: aaFadeIn 0.25s forwards; }
        .aa-modal-content { background: var(--bg-ffffff, white); border-radius: 24px; width: 100%; max-width: 600px; box-shadow: 0 24px 48px -12px rgba(0,0,0,0.18); overflow: hidden; display: flex; flex-direction: column; max-height: 90vh; animation: aaScaleUp 0.3s forwards cubic-bezier(.22,1,.36,1); }
        .aa-modal-header { padding: 1.25rem 1.5rem; border-bottom: 1px solid rgba(0,0,0,0.06); display: flex; justify-content: space-between; align-items: center; background: var(--bg-f8fafc, #F8FAFC); }
        .aa-modal-title { font-family: 'DM Sans', sans-serif; font-size: 0.95rem; font-weight: 800; color: var(--fg-111827, #111827); }
        .aa-modal-close { background: var(--bg-ffffff, white); border: 1px solid var(--bd-e2e8f0, #E2E8F0); color: var(--fg-64748b, #64748B); cursor: pointer; padding: 0.4rem; border-radius: 50%; transition: all 0.2s; }
        .aa-modal-close:hover { background: var(--bg-f1f5f9, #F1F5F9); color: var(--fg-111827, #111827); }
        .aa-modal-body { padding: 1.5rem; overflow-y: auto; overflow-x: hidden; flex: 1; min-width: 0; }

        .aa-user-hero { display: flex; align-items: center; gap: 1rem; margin-bottom: 1.5rem; padding-bottom: 1.5rem; border-bottom: 1px dashed var(--bd-e2e8f0, #E2E8F0); }
        .aa-user-hero-info { display: flex; flex-direction: column; gap: 0.25rem; align-items: flex-start; min-width: 0; }
        .aa-user-hero-name { font-family: 'Cormorant Garamond', serif; font-size: 1.7rem; font-weight: 700; color: var(--fg-111827, #111827); line-height: 1.1; }
        .aa-user-hero-email { font-size: 0.85rem; color: var(--fg-64748b, #64748B); font-weight: 500; }
        .aa-user-hero-name, .aa-user-hero-email { max-width: 100%; overflow-wrap: anywhere; }

        .aa-info-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1.25rem; }
        .aa-info-item { display: flex; flex-direction: column; gap: 0.35rem; }
        .aa-info-label { font-size: 0.68rem; font-weight: 800; color: var(--fg-94a3b8, #94A3B8); text-transform: uppercase; }
        .aa-info-value { font-size: 0.88rem; font-weight: 600; color: var(--fg-1e293b, #1E293B); background: var(--bg-f8fafc, #F8FAFC); padding: 0.65rem 0.85rem; border-radius: 12px; border: 1px solid var(--bd-f1f5f9, #F1F5F9); overflow-wrap: anywhere; }

        .aa-modal-footer { padding: 1rem 1.25rem; border-top: 1px solid rgba(0,0,0,0.06); display: flex; gap: 0.5rem; justify-content: center; background: var(--bg-f8fafc, #F8FAFC); flex-wrap: wrap; }
        .aa-btn { flex: 1; height: 44px; border-radius: 12px; font-size: 0.82rem; font-weight: 800; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 0.3rem; border: none; transition: all 0.2s; white-space: nowrap; min-width: 120px; }
        .aa-btn:hover:not(:disabled) { transform: translateY(-1px); }
        .aa-btn:disabled { opacity: 0.6; cursor: not-allowed; }
        .aa-btn-validate { background: linear-gradient(135deg, #059669, #10B981); color: white; box-shadow: 0 4px 12px rgba(5, 150, 105, 0.25); }
        .aa-btn-edit { background: linear-gradient(135deg, #1D4ED8, #2563EB); color: white; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25); }
        .aa-btn-reject { background: linear-gradient(135deg, #D97706, #F59E0B); color: white; box-shadow: 0 4px 12px rgba(217, 119, 6, 0.25); }
        .aa-btn-delete { background: var(--bg-ffffff, white); color: var(--fg-dc2626, #DC2626); border: 1.5px solid var(--bd-fecaca, #FECACA); }
        .aa-btn-cancel { background: transparent; color: var(--fg-64748b, #64748B); border: 1px solid var(--bd-e2e8f0, #E2E8F0); }

        /* 🔥 FORMULAIRES D'ÉDITION & CRÉATION */
        .md-edit-section { margin-bottom: 1.5rem; }
        .md-edit-section-title { font-size: 0.65rem; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: var(--fg-9ca3af, #9CA3AF); margin-bottom: 0.75rem; display: flex; align-items: center; gap: 0.5rem; }
        .md-edit-section-title::after { content: ''; flex: 1; height: 1px; background: rgba(37,99,235,0.1); }
        .aa-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }        
        .aa-form-group { display: flex; flex-direction: column; gap: 0.35rem; min-width: 0; }
        .aa-form-group.full { grid-column: 1 / -1; }
        .aa-form-label { font-size: 0.7rem; font-weight: 700; color: var(--fg-374151, #374151); text-transform: uppercase; letter-spacing: 0.05em; }
        .aa-form-input { height: 44px; border-radius: 10px; border: 1px solid var(--bd-cbd5e1, #CBD5E1); padding: 0 0.85rem; font-family: 'DM Sans', sans-serif; font-size: 0.85rem; outline: none; background: var(--bg-fafafa, #FAFAFA); transition: all 0.2s; width: 100%; box-sizing: border-box; }
        .aa-form-input:focus { border-color: #2563EB; background: var(--bg-ffffff, white); box-shadow: 0 0 0 3px rgba(37,99,235,0.1); }
        .aa-form-input:disabled { background: var(--bg-f1f5f9, #F1F5F9); color: var(--fg-9ca3af, #9CA3AF); cursor: not-allowed; }
        
        .md-edit-select { height: 44px; border-radius: 10px; border: 1px solid var(--bd-cbd5e1, #CBD5E1); padding: 0 0.85rem; font-family: 'DM Sans', sans-serif; font-size: 0.85rem; outline: none; background: var(--bg-fafafa, #FAFAFA); transition: all 0.2s; width: 100%; box-sizing: border-box; cursor: pointer; appearance: none; background-image: url("data:image/svg+xml,%3Csvg width='12' height='8' viewBox='0 0 12 8' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 1L6 7L11 1' stroke='%232563EB' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 1rem center; padding-right: 2.5rem; }
        .md-edit-select:focus { border-color: #2563EB; box-shadow: 0 0 0 3px rgba(37,99,235,0.1); background: var(--bg-ffffff, white); }

        .hide-mobile { display: table-cell; }
        .hide-desktop { display: none; }
        @media(max-width:768px){
          .hide-mobile { display: none !important; }
          .hide-desktop { display: block; }
          .aa-info-grid, .aa-form-grid { grid-template-columns: minmax(0, 1fr); gap: 0.85rem; }
          .aa-form-input, .md-edit-select { font-size: 16px; }
        }
        @media(max-width:600px){
          .aa-toolbar { flex-wrap: wrap; overflow: visible; }
          .aa-sw { flex: 1 1 100%; }
          .aa-select { flex: 1 1 0; }
          .aa-search, .aa-select { font-size: 16px; }
        }

        /* 🔥 TOAST */
        .aa-global-toast { position: fixed; bottom: 30px; right: 30px; background: var(--bg-ffffff, white); border-left: 4px solid #059669; box-shadow: 0 10px 25px rgba(0,0,0,0.1); padding: 1rem 1.5rem; border-radius: 8px; display: flex; align-items: center; gap: 0.75rem; color: var(--fg-111827, #111827); font-weight: 700; font-size: 0.9rem; z-index: 99999; animation: slideInToast 0.4s cubic-bezier(0.22, 1, 0.36, 1) forwards, fadeOutToast 0.4s 3.6s forwards; }
        /* Mobile : au-dessus du menu du bas, sans masquer son bouton central. */
        @media(max-width:768px){ .aa-global-toast { left: 1rem; right: 1rem; bottom: calc(100px + env(safe-area-inset-bottom, 0px)); justify-content: center; } }
        @keyframes slideInToast { from { opacity: 0; transform: translateX(50px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes fadeOutToast { to { opacity: 0; transform: translateX(20px); } }
        @keyframes aaFadeInUp { 0% { opacity: 0; transform: translateY(10px); } 100% { opacity: 1; transform: translateY(0); } }
        @keyframes aaFadeIn { 0% { opacity: 0; } 100% { opacity: 1; } }
        @keyframes aaScaleUp { 0% { transform: scale(0.95) translateY(10px); opacity: 0; } 100% { transform: scale(1) translateY(0); opacity: 1; } }

        /* 🔥 AJOUT : manquait entièrement — sans cette règle, l'aperçu
           d'impression (window.print()) affichait la page normale au lieu
           du tableau .printable-export-area (masqué en display:none hors
           impression). Même règle que super-admin/members/page.tsx. */
        @media print {
          body * { visibility: hidden; }
          .printable-export-area, .printable-export-area * { visibility: visible; }
          .printable-export-area { position: absolute; left: 0; top: 0; width: 100%; display: block !important; }
        }
      `}</style>

      {pdfData && (
        <div className="printable-export-area" style={{ display: 'none' }}>
          <table>
            <thead>
              <tr>
                {(pdfIsLateExport
                  ? ['Nom', 'Email', 'Téléphone', 'Antenne', 'Mois de retard', 'Date Inscription']
                  : ['Nom', 'Email', 'Téléphone', 'Rôle', 'Statut', 'Date Inscription']
                ).map(h => <th key={h}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {pdfData.map(u => (
                <tr key={u.id}>
                  <td style={{ border: '1px solid var(--bd-cbd5e1, #cbd5e1)', padding: '8px', fontWeight: 'bold' }}>{u.firstName} {u.lastName}</td>
                  <td style={{ border: '1px solid var(--bd-cbd5e1, #cbd5e1)', padding: '8px' }}>{u.email}</td>
                  <td style={{ border: '1px solid var(--bd-cbd5e1, #cbd5e1)', padding: '8px' }}>{u.phone || '-'}</td>
                  {pdfIsLateExport ? (
                    <>
                      <td style={{ border: '1px solid var(--bd-cbd5e1, #cbd5e1)', padding: '8px' }}>{u.antennaName || '-'}</td>
                      <td style={{ border: '1px solid var(--bd-cbd5e1, #cbd5e1)', padding: '8px', fontWeight: 'bold', color: 'var(--fg-dc2626, #DC2626)' }}>{u.lateMonths ?? '-'}</td>
                    </>
                  ) : (
                    <>
                      <td style={{ border: '1px solid var(--bd-cbd5e1, #cbd5e1)', padding: '8px' }}>{ROLE_MAP[u.role] || u.role}</td>
                      <td style={{ border: '1px solid var(--bd-cbd5e1, #cbd5e1)', padding: '8px' }}>{USER_STATUS_MAP[u.status]?.label || u.status}</td>
                    </>
                  )}
                  <td style={{ border: '1px solid var(--bd-cbd5e1, #cbd5e1)', padding: '8px' }}>{formatDate(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 🔥 TOAST DE CONFIRMATION GLOBALE */}
      {saveOk && (
        <div className="aa-global-toast">
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="var(--fg-059669, #059669)" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          Mise à jour réussie !
        </div>
      )}

      <div className="aa-wrap">

        <div className="aa-header">
          <div>
            <div className="aa-eyebrow"><div className="aa-dot" />Admin antenne</div>
            <h1 className="aa-title">Annuaire <span>&amp; membres</span></h1>
          </div>
          <div className="sm-export-group">
            <button className="btn-export btn-pdf" onClick={() => setExportModalType('PDF')}>
              <svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M12 16l-5-5h3V4h4v7h3l-5 5zm9-9h-6v2h4v10H5V9h4V7H3v14h18V7z"/></svg>
              PDF
            </button>
            <button className="btn-export btn-excel" onClick={() => setExportModalType('EXCEL')}>
              <svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/></svg>
              EXCEL
            </button>
            <button className="aa-add-btn" onClick={() => setIsCreateModalOpen(true)}>
              <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              <span className="hide-mobile">Nouveau membre</span>
            </button>
          </div>
        </div>

        <div className="aa-members-panel">
          <div className="aa-members-head">
            <div className="aa-members-title">
              <div className="aa-members-ico">
                <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
                  <path strokeLinecap="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/>
                </svg>
              </div>
              Gestion des membres
            </div>
            <span className="aa-count-chip">{total}</span>
          </div>

          <div className="aa-toolbar">
            <div className="aa-sw">
              <span className="aa-si">
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path strokeLinecap="round" d="M21 21l-4.35-4.35"/></svg>
              </span>
              <input className="aa-search" type="text" placeholder="Recherche nom, email..." value={q}
                onChange={e => setQ(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && applySearch()}
              />
            </div>
            <select className="aa-select" value={status} onChange={e => { setStatus(e.target.value); setLimit(PAGE_SIZE); }}>
              <option value="">Tous statuts</option>
              <option value="EMAIL_UNVERIFIED">Email non vérifié</option>
              <option value="PENDING_APPROVAL">En attente approbation</option>
              <option value="ACTIVE">Actif</option>
              <option value="SUSPENDED">Suspendu</option>
              <option value="REJECTED">Rejeté</option>
            </select>
            <button className="aa-filter-btn" onClick={applySearch}>Filtrer</button>
          </div>

          {error && (
            <div className="aa-error">
              <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" style={{ flexShrink:0 }}><circle cx="12" cy="12" r="10"/><path strokeLinecap="round" d="M12 8v4m0 4h.01"/></svg>
              {error}
            </div>
          )}

          {loading && members.length === 0 ? (
            <div className="aa-loader"><div className="aa-ring" />Chargement...</div>
          ) : members.length === 0 ? (
            <div className="aa-empty">
              <svg width="32" height="32" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
              <p>Aucun membre trouvé pour ces critères.</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto', opacity: loading ? 0.6 : 1, transition: 'opacity .2s' }} aria-busy={loading}>
              <table className="aa-mt">
                <thead>
                  <tr>
                    <th style={thStyle}>Membre</th>
                    <th className="hide-mobile" style={thStyle}>Email</th>
                    <th style={{ ...thStyle, width: '120px' }}>Statut</th>
                    <th className="hide-mobile" style={thStyle}>Créé le</th>
                    <th className="hide-mobile" style={{ ...thStyle, textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((u, i) => (
                    <tr 
                      key={u.id} 
                      style={trStyle(i)} 
                      className="aa-row-clickable"
                      onClick={() => openMemberModal(u)} 
                    >
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '.55rem' }}>
                          <Initials name={fullName(u)} />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: '.82rem', color: 'var(--fg-0f172a, #0F172A)', overflowWrap: 'anywhere', lineHeight: 1.3 }}>{fullName(u)}</div>
                            <div className="hide-desktop" style={{ fontSize: '.68rem', color: 'var(--fg-6b7280, #6B7280)', overflowWrap: 'anywhere' }}>{u.email || u.phone}</div>
                          </div>
                        </div>
                      </td>
                      <td className="hide-mobile" style={tdStyle}>
                        <div style={{ fontSize: '.8rem', color: 'var(--fg-6b7280, #6B7280)', overflowWrap: 'anywhere' }}>{u.email || u.phone}</div>
                      </td>
                      <td style={tdStyle}>
                        <UserStatusBadge status={u.status} />
                      </td>
                      <td className="hide-mobile" style={{ ...tdStyle, fontSize: '.75rem', color: 'var(--fg-6b7280, #6B7280)' }}>
                        {formatDate(u.createdAt)}
                      </td>
                      <td className="hide-mobile" style={{ ...tdStyle, textAlign: 'right' }}>
                        <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="var(--fg-9ca3af, #9CA3AF)" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {members.length > 0 && members.length < total && (
            <div className="aa-more">
              <p>{`Membres affichés : ${members.length} / ${total}`}</p>
              <button type="button" onClick={() => setLimit(value => value + PAGE_SIZE)} disabled={loading}>
                {loading ? 'Chargement...' : 'Afficher plus'}
              </button>
            </div>
          )}
        </div>

        {/* ⚡ MODALE D'EXPORTATION */}
        {exportModalType && (
          <div className="aa-modal-overlay" onClick={() => actionLoading !== 'EXPORT' && setExportModalType(null)}>
            <div className="aa-modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '500px', padding: '2rem', display: 'block', overflow: 'visible' }}>
              <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '1.8rem', fontWeight: 700, color: 'var(--fg-111827, #111827)', margin: '0 0 1.5rem 0' }}>
                Exporter en <span style={{ color: exportModalType === 'EXCEL' ? 'var(--fg-10b981, #10B981)' : 'var(--fg-dc2626, #DC2626)' }}>{exportModalType === 'EXCEL' ? 'Excel' : 'PDF'}</span>
              </h2>

              <div className="export-flex-row">
                <div className="export-flex-item full">
                  <label
                    htmlFor="export-late-only-admin"
                    style={{ display: 'flex', alignItems: 'center', gap: '.6rem', background: 'var(--bg-fffbeb, #FFFBEB)', border: '1px solid var(--bd-fde68a, #FDE68A)', borderRadius: 10, padding: '.7rem .9rem', cursor: 'pointer' }}
                  >
                    <input
                      id="export-late-only-admin"
                      type="checkbox"
                      checked={exportLateOnly}
                      onChange={e => setExportLateOnly(e.target.checked)}
                      style={{ width: 18, height: 18, flexShrink: 0, accentColor: '#D97706' }}
                    />
                    <span style={{ fontSize: '.8rem', fontWeight: 800, color: 'var(--fg-92400e, #92400E)' }}>
                      Uniquement les retardataires (≥ 1 mois)
                    </span>
                  </label>
                </div>
                <div className="export-flex-item full">
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--fg-475569, #475569)', display: 'block', marginBottom: '0.4rem', textTransform: 'uppercase' }}>Filtrer par Statut</label>
                  <select className="md-edit-select" value={exportStatus} onChange={e => setExportStatus(e.target.value)} disabled={exportLateOnly} style={{ width: '100%', height: '42px', background: exportLateOnly ? 'var(--bg-f1f5f9, #F1F5F9)' : 'var(--bg-f8fafc, #F8FAFC)', opacity: exportLateOnly ? 0.55 : 1, cursor: exportLateOnly ? 'not-allowed' : 'pointer' }}>
                    <option value="">Tous les statuts</option>
                    <option value="ACTIVE">Actifs</option>
                    <option value="PENDING_APPROVAL">En attente d&apos;approbation</option>
                    <option value="EMAIL_UNVERIFIED">Email non vérifié</option>
                    <option value="SUSPENDED">Suspendus</option>
                    <option value="REJECTED">Rejetés</option>
                  </select>
                  {exportLateOnly && (
                    <p style={{ fontSize: '.68rem', color: 'var(--fg-94a3b8, #94A3B8)', marginTop: '.35rem', fontStyle: 'italic' }}>
                      Ignoré en mode &quot;retardataires&quot; (toujours limité aux membres actifs).
                    </p>
                  )}
                </div>
                <div className="export-flex-item">
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--fg-475569, #475569)', display: 'block', marginBottom: '0.4rem', textTransform: 'uppercase' }}>Inscrits depuis</label>
                  <input type="month" className="aa-form-input" value={exportStartMonth} onChange={e => setExportStartMonth(e.target.value)} style={{ width: '100%', height: '42px', background: 'var(--bg-f8fafc, #F8FAFC)' }} />
                </div>
                <div className="export-flex-item">
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--fg-475569, #475569)', display: 'block', marginBottom: '0.4rem', textTransform: 'uppercase' }}>Inscrits jusqu&apos;à</label>
                  <input type="month" className="aa-form-input" value={exportEndMonth} onChange={e => setExportEndMonth(e.target.value)} style={{ width: '100%', height: '42px', background: 'var(--bg-f8fafc, #F8FAFC)' }} />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem' }}>
                <button className="aa-btn aa-btn-cancel" style={{ flex: 1, border: '1px solid var(--bd-e2e8f0, #E2E8F0)', background: 'transparent', color: 'var(--fg-64748b, #64748B)' }} onClick={() => setExportModalType(null)} disabled={actionLoading === 'EXPORT'}>Annuler</button>
                <button 
                  className="aa-btn" 
                  style={{ flex: 1.5, background: exportModalType === 'EXCEL' ? 'var(--bg-10b981, #10B981)' : '#DC2626', color: 'white', border: 'none' }} 
                  onClick={() => void executeExport()} 
                  disabled={actionLoading === 'EXPORT'}
                >
                  {actionLoading === 'EXPORT' ? 'Génération...' : 'Télécharger'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── MODALE DE CRÉATION DE MEMBRE ── */}
        {isCreateModalOpen && (
          <div className="aa-modal-overlay" onClick={resetCreateForm}>
            <div className="aa-modal-content" onClick={e => e.stopPropagation()}>
              <div className="aa-modal-header">
                <span className="aa-modal-title">Créer un nouveau compte</span>
                <button className="aa-modal-close" onClick={resetCreateForm}>
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>

              <div className="aa-modal-body">
                {createdPassword ? (
                  <CreatedAccountCard
                    firstName={formData.firstName}
                    email={formData.email}
                    password={createdPassword}
                    phone={formData.phone}
                  />
                ) : (
                  <form id="createMemberForm" onSubmit={(e) => void handleCreateSubmit(e)}>

                    <div className="md-edit-section">
                      <div className="md-edit-section-title">Identité & Contact</div>
                      <div className="aa-form-grid">
                        {antennas.length > 1 && (
                          <div className="aa-form-group full">
                            <label className="aa-form-label">Antenne *</label>
                            <select className="md-edit-select" required value={antennaId} onChange={e => setAntennaId(e.target.value)}>
                              <option value="">Sélectionnez...</option>
                              {antennas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                            </select>
                          </div>
                        )}
                        <div className="aa-form-group">
                          <label className="aa-form-label">Prénom *</label>
                          <input required className="aa-form-input" type="text" value={formData.firstName} onChange={e => setFormData({ ...formData, firstName: e.target.value })} />
                        </div>
                        <div className="aa-form-group">
                          <label className="aa-form-label">Nom *</label>
                          <input required className="aa-form-input" type="text" value={formData.lastName} onChange={e => setFormData({ ...formData, lastName: e.target.value })} />
                        </div>
                        <div className="aa-form-group">
                          <label className="aa-form-label">Adresse Email (facultatif)</label>
                          <input className="aa-form-input" type="email" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value.toLowerCase() })} />
                        </div>
                        <div className="aa-form-group">
                          <label className="aa-form-label">{formData.email.trim() ? 'Téléphone' : 'Téléphone * (identifiant)'}</label>
                          <PhoneInput required={!formData.email.trim()} value={formData.phone} onChange={v => setFormData(f => ({ ...f, phone: v }))} country={formData.country} className="aa-form-input" />
                        </div>
                        <div className="aa-form-group full">
                          <label className="aa-form-label" style={{ color: 'var(--fg-059669, #059669)' }}>Mot de passe initial *</label>
                          <input required className="aa-form-input" type="text" minLength={6} value={formData.password} onChange={e => setFormData({ ...formData, password: e.target.value })} placeholder="Saisissez le mot de passe à transmettre..." style={{ borderColor: '#059669', background: 'var(--bg-ecfdf5, #ECFDF5)' }} />
                        </div>
                      </div>
                    </div>

                    <div className="md-edit-section">
                      <div className="md-edit-section-title">Naissance & Origine</div>
                      <div className="aa-form-grid">
                        <div className="aa-form-group">
                          <label className="aa-form-label">Date naissance (JJ/MM/AAAA)</label>
                          <input className="aa-form-input" value={formData.birthDate} onChange={handleCreateBirthDateChange} placeholder="JJ/MM/AAAA" />
                        </div>
                        <div className="aa-form-group">
                          <label className="aa-form-label">Lieu naissance</label>
                          <input className="aa-form-input" value={formData.placeOfBirth} onChange={e => setFormData({ ...formData, placeOfBirth: e.target.value })} />
                        </div>

                        <div className="aa-form-group">
                          <label className="aa-form-label">Pays naissance</label>
                          <ListSelect code="country" value={formData.birthCountry} onChange={v => setFormData(f => ({ ...f, birthCountry: v }))} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                        </div>

                        <div className="aa-form-group">
                          <label className="aa-form-label">{labelOf('originCommune', "Commune d'origine")}</label>
                          <ListSelect code="originCommune" value={formData.originSubPrefecture} onChange={v => setFormData(f => ({ ...f, originSubPrefecture: v }))} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                        </div>

                        <div className="aa-form-group full">
                          <label className="aa-form-label">{labelOf('originVillage', "Village d'origine")}</label>
                          <ListSelect code="originVillage" value={formData.originVillage} onChange={v => setFormData(f => ({ ...f, originVillage: v }))} parentValue={formData.originSubPrefecture} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                        </div>
                      </div>
                    </div>

                    <div className="md-edit-section">
                      <div className="md-edit-section-title">Profession & Rôle Associatif</div>
                      <div className="aa-form-grid">
                        <div className="aa-form-group">
                          <label className="aa-form-label">{labelOf('profession', 'Profession')}</label>
                          <ListSelect code="profession" value={formData.professionalStatus} onChange={v => setFormData(f => ({ ...f, professionalStatus: v }))} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                        </div>
                        <div className="aa-form-group">
                          <label className="aa-form-label">{labelOf('associationRole', 'Poste Associatif')}</label>
                          <ListSelect code="associationRole" value={formData.function} onChange={v => setFormData(f => ({ ...f, function: v }))} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                        </div>
                      </div>
                    </div>

                    <div className="md-edit-section">
                      <div className="md-edit-section-title">Localisation & Résidence</div>
                      <div className="aa-form-grid">
                        <div className="aa-form-group">
                          <label className="aa-form-label">Adresse de résidence</label>
                          <input className="aa-form-input" value={formData.addressLine1} onChange={e => setFormData({ ...formData, addressLine1: e.target.value })} placeholder="N° et nom de rue" />
                        </div>

                        <div className="aa-form-group">
                          <label className="aa-form-label">Code postal</label>
                          <input className="aa-form-input" value={formData.postalCode} onChange={e => setFormData({ ...formData, postalCode: e.target.value })} placeholder="Ex: 75001" />
                        </div>
                        <div className="aa-form-group">
                          <label className="aa-form-label">Ville résidence</label>
                          <input className="aa-form-input" value={formData.city} onChange={e => setFormData({ ...formData, city: e.target.value })} placeholder="Ex: Paris" />
                        </div>
                        <div className="aa-form-group full">
                          <label className="aa-form-label">Pays résidence</label>
                          <ListSelect code="country" value={formData.country} onChange={v => setFormData(f => ({ ...f, country: v }))} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                        </div>
                      </div>
                    </div>
                  </form>
                )}
              </div>

              <div className="aa-modal-footer">
                {createdPassword ? (
                  <>
                    <button className="aa-btn" style={{ background: 'var(--bg-f1f5f9, #F1F5F9)', color: 'var(--fg-0f172a, #0F172A)' }} onClick={resetCreateForm}>Fermer</button>
                    <button className="aa-btn aa-btn-validate" onClick={clearCreateForm}>＋ Autre membre</button>
                  </>
                ) : (
                  <>
                    <button className="aa-btn aa-btn-cancel" onClick={resetCreateForm}>Annuler</button>
                    <button form="createMemberForm" type="submit" className="aa-btn aa-btn-validate" disabled={isCreating}>
                      {isCreating ? "Création..." : "Créer le compte"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── MODALE DE DÉTAIL / ÉDITION ── */}
        {selectedUser && (
          <div className="aa-modal-overlay" onClick={() => setSelectedUser(null)}>
            <div className="aa-modal-content" onClick={e => e.stopPropagation()}>
              <div className="aa-modal-header">
                <span className="aa-modal-title">{isEditing ? "Modifier le membre" : "Détails du compte"}</span>
                <button className="aa-modal-close" onClick={() => setSelectedUser(null)}>
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>

              <div className="aa-modal-body">
                <div className="aa-user-hero">
                  <BigInitials name={fullName(selectedUser)} color={USER_STATUS_MAP[selectedUser.status]?.color || '#2563EB'} photoUrl={selectedUser.profilePhotoUrl} />
                  <div className="aa-user-hero-info">
                    <div className="aa-user-hero-name">{fullName(selectedUser)}</div>
                    <div className="aa-user-hero-email">{selectedUser.email || selectedUser.phone}</div>
                    <div className="aa-user-hero-email">Membre depuis le {formatDate(selectedUser.createdAt)}</div>
                    <div style={{ marginTop: '0.2rem' }}>
                      <UserStatusBadge status={selectedUser.status} />
                    </div>
                  </div>
                </div>

                {!isEditing && (
                  <MemberQuickActions
                    name={fullName(selectedUser)}
                    email={selectedUser.email}
                    phone={selectedUser.phone}
                    onCard={() => setViewingCard(selectedUser)}
                    disabled={actionLoading !== null}
                  />
                )}

                {!isEditing && selectedUser.status !== 'REJECTED' && selectedUser.status !== 'DELETED' && (
                  <TemporaryPasswordButton
                    key={selectedUser.id}
                    userId={selectedUser.id}
                    name={fullName(selectedUser)}
                    disabled={actionLoading !== null}
                  />
                )}

                {!isEditing ? (
                  <div className="aa-info-grid">
                    <div className="aa-info-item">
                      <span className="aa-info-label">Date d&apos;inscription</span>
                      <span className="aa-info-value">{formatDate(selectedUser.createdAt)}</span>
                    </div>
                    <div className="aa-info-item">
                      <span className="aa-info-label">Téléphone</span>
                      <span className="aa-info-value">{renderInfoValue(selectedUser.phone)}</span>
                    </div>

                    {antennas.length > 1 && selectedUser.antennaName && (
                      <div className="aa-info-item">
                        <span className="aa-info-label">Antenne</span>
                        <span className="aa-info-value">{selectedUser.antennaName}</span>
                      </div>
                    )}

                    <div className="aa-info-item">
                      <span className="aa-info-label">Date de naissance</span>
                      <span className="aa-info-value">{selectedUser.birthDate ? new Date(selectedUser.birthDate).toLocaleDateString(appLocale()) : renderInfoValue(null)}</span>
                    </div>
                    <div className="aa-info-item">
                      <span className="aa-info-label">Lieu de naissance</span>
                      <span className="aa-info-value">{renderInfoValue(selectedUser.placeOfBirth)}</span>
                    </div>
                    <div className="aa-info-item">
                      <span className="aa-info-label">Pays de naissance</span>
                      <span className="aa-info-value">{renderInfoValue(selectedUser.birthCountry)}</span>
                    </div>

                    <div className="aa-info-item">
                      <span className="aa-info-label">{labelOf('profession', "Profession")}</span>
                      <span className="aa-info-value">{renderInfoValue(selectedUser.professionalStatus)}</span>
                    </div>
                    <div className="aa-info-item">
                      <span className="aa-info-label">{labelOf('associationRole', "Poste associatif")}</span>
                      <span className="aa-info-value">{renderInfoValue(selectedUser.function)}</span>
                    </div>
                    <div className="aa-info-item">
                      <span className="aa-info-label">{labelOf('originCommune', "Commune d'origine")}</span>
                      <span className="aa-info-value">{renderInfoValue(selectedUser.originSubPrefecture)}</span>
                    </div>
                    <div className="aa-info-item">
                      <span className="aa-info-label">{labelOf('originVillage', "Village d'origine")}</span>
                      <span className="aa-info-value">{renderInfoValue(selectedUser.originVillage)}</span>
                    </div>
                    <div className="aa-info-item">
                      <span className="aa-info-label">Code Postal</span>
                      <span className="aa-info-value">{renderInfoValue(selectedUser.postalCode)}</span>
                    </div>
                    <div className="aa-info-item">
                      <span className="aa-info-label">Adresse de résidence</span>
                      <span className="aa-info-value">{renderInfoValue(selectedUser.addressLine1)}</span>
                    </div>

                    <div className="aa-info-item" style={{ gridColumn: '1 / -1' }}>
                      <span className="aa-info-label">Ville & Pays de résidence</span>
                      <span className="aa-info-value">
                        {renderInfoValue([selectedUser.city, selectedUser.country].filter(Boolean).join(', '))}
                      </span>
                    </div>
                  </div>
                ) : (
                  <form id="editMemberForm" onSubmit={(e) => void handleSaveEdit(e)} className="aa-form-grid">
                    <div className="aa-form-group">
                      <label className="aa-form-label">Prénom</label>
                      <input className="aa-form-input" value={editData.firstName} onChange={e => setEditData({ ...editData, firstName: e.target.value })} required />
                    </div>
                    <div className="aa-form-group">
                      <label className="aa-form-label">Nom</label>
                      <input className="aa-form-input" value={editData.lastName} onChange={e => setEditData({ ...editData, lastName: e.target.value })} required />
                    </div>
                    <div className="aa-form-group full">
                      <label className="aa-form-label">Email (Non modifiable)</label>
                      <input className="aa-form-input" value={selectedUser.email ?? ''} placeholder="Aucune adresse e-mail" disabled />
                    </div>
                    <div className="aa-form-group">
                      <label className="aa-form-label">Téléphone</label>
                      <PhoneInput value={editData.phone} onChange={v => setEditData(d => ({ ...d, phone: v }))} country={editData.country} className="aa-form-input" />
                    </div>
                    <div className="aa-form-group">
                      <label className="aa-form-label">Date naissance (JJ/MM/AAAA)</label>
                      <input className="aa-form-input" value={editData.birthDate} onChange={handleEditBirthDateChange} placeholder="JJ/MM/AAAA" />
                    </div>
                    <div className="aa-form-group">
                      <label className="aa-form-label">Lieu naissance</label>
                      <input className="aa-form-input" value={editData.placeOfBirth} onChange={e => setEditData({ ...editData, placeOfBirth: e.target.value })} />
                    </div>

                    <div className="aa-form-group">
                      <label className="aa-form-label">Pays naissance</label>
                      <ListSelect code="country" value={editData.birthCountry} onChange={v => setEditData(f => ({ ...f, birthCountry: v }))} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                    </div>

                    <div className="aa-form-group">
                      <label className="aa-form-label">{labelOf('profession', 'Profession')}</label>
                      <ListSelect code="profession" value={editData.professionalStatus} onChange={v => setEditData(f => ({ ...f, professionalStatus: v }))} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                    </div>
                    <div className="aa-form-group">
                      <label className="aa-form-label">{labelOf('associationRole', 'Poste associatif')}</label>
                      <ListSelect code="associationRole" value={editData.function} onChange={v => setEditData(f => ({ ...f, function: v }))} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                    </div>
                    <div className="aa-form-group">
                      <label className="aa-form-label">{labelOf('originCommune', 'Commune origine')}</label>
                      <ListSelect code="originCommune" value={editData.originSubPrefecture} onChange={v => setEditData(f => ({ ...f, originSubPrefecture: v }))} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                    </div>
                    <div className="aa-form-group">
                      <label className="aa-form-label">{labelOf('originVillage', 'Village origine')}</label>
                      <ListSelect code="originVillage" value={editData.originVillage} onChange={v => setEditData(f => ({ ...f, originVillage: v }))} parentValue={editData.originSubPrefecture} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                    </div>

                    <div className="aa-form-group">
                      <label className="aa-form-label">Adresse de résidence</label>
                      <input className="aa-form-input" value={editData.addressLine1} onChange={e => setEditData({ ...editData, addressLine1: e.target.value })} />
                    </div>

                    <div className="aa-form-group">
                      <label className="aa-form-label">Code postal</label>
                      <input className="aa-form-input" value={editData.postalCode} onChange={e => setEditData({ ...editData, postalCode: e.target.value })} />
                    </div>
                    <div className="aa-form-group">
                      <label className="aa-form-label">Ville résidence</label>
                      <input className="aa-form-input" value={editData.city} onChange={e => setEditData({ ...editData, city: e.target.value })} />
                    </div>
                    <div className="aa-form-group full">
                      <label className="aa-form-label">Pays résidence</label>
                      <ListSelect code="country" value={editData.country} onChange={v => setEditData(f => ({ ...f, country: v }))} selectClassName="md-edit-select" inputClassName="aa-form-input" />
                    </div>
                  </form>
                )}
              </div>

              <div className="aa-modal-footer">
                {!isEditing ? (
                  <>
                    <button className="aa-btn aa-btn-edit" onClick={startEditMode} disabled={actionLoading !== null}>
                      Modifier
                    </button>

                    {selectedUser.status === 'PENDING_APPROVAL' && (
                      <button className="aa-btn aa-btn-validate" onClick={() => void handleUpdateStatus('ACTIVE')} disabled={actionLoading !== null}>
                        {actionLoading === 'ACTIVE' ? '...' : 'Valider'}
                      </button>
                    )}

                    {selectedUser.status !== 'ACTIVE' && selectedUser.status !== 'REJECTED' && selectedUser.status !== 'DELETED' && (
                      <button className="aa-btn aa-btn-reject" onClick={() => void handleUpdateStatus('REJECTED')} disabled={actionLoading !== null}>
                        {actionLoading === 'REJECTED' ? '...' : 'Rejeter'}
                      </button>
                    )}

                    <button className="aa-btn aa-btn-delete" onClick={() => void handleDelete()} disabled={actionLoading !== null || selectedUser.status === 'DELETED'}>
                      {actionLoading === 'DELETE' ? '...' : 'Supprimer'}
                    </button>
                  </>
                ) : (
                  <>
                    <button className="aa-btn aa-btn-cancel" onClick={() => setIsEditing(false)}>Annuler</button>
                    <button form="editMemberForm" type="submit" className="aa-btn aa-btn-edit" disabled={actionLoading === 'EDIT'}>
                      {actionLoading === 'EDIT' ? "Enregistrement..." : "Enregistrer"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {viewingCard && (
          <MemberCardPreviewModal
            memberId={viewingCard.id}
            memberName={fullName(viewingCard)}
            scope="admin"
            onClose={() => setViewingCard(null)}
          />
        )}

      </div>
    </AppShell>
  );
}