// web/app/(protected)/admin/events/page.tsx
//
// v1.3 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
//
// v1.2 — 🆕 la fiche affiche « (heure de Conakry, UTC+0) » à côté de l'heure et le champ
//   « Date et heure » rappelle le fuseau dans lequel l'heure saisie sera enregistrée.
//
// v1.1 — 🔥 CORRIGÉ (horaires d'événements) : le champ « Date et heure » de la
//   modification était pré-rempli avec new Date(...).toISOString().slice(0, 16),
//   donc en heure UTC, alors qu'il est relu en heure locale à l'enregistrement :
//   chaque modification décalait l'événement de l'écart UTC de l'appareil
//   (ex. -1 h à Paris) et la fiche affichait une heure différente de l'email.
//   Pré-remplissage désormais en heure locale (lib/datetime.ts) ; l'affichage des
//   dates passe par le même module. Aucun changement visuel.
//
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../../../../components/layout/AppShell';
import { formatEventDateTime, formatEventDateTimeWithZone, getBrowserTimeZoneLabel, toDatetimeLocalValue } from '../../../../lib/datetime';
import { api, type EventItem } from '../../../../lib/api-client';

interface AttendanceItem {
  id: string;
  status: string;
  createdAt: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone?: string | null;
  };
}

interface MemberItem {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

const TYPE_MAP: Record<string, string> = { GENERAL_ASSEMBLY: 'A.G.', ANTENNA_MEETING: 'Réunion', FUNDRAISER: 'Levée de fonds', OTHER: 'Autre' };
const STATUS_MAP: Record<string, { label: string, color: string, bg: string }> = {
  DRAFT: { label: 'Brouillon', color: 'var(--fg-6b7280, #6B7280)', bg: 'var(--bg-f3f4f6, #F3F4F6)' },
  PUBLISHED: { label: 'Publié', color: 'var(--fg-2563eb, #2563EB)', bg: 'var(--bg-eff6ff, #EFF6FF)' },
  COMPLETED: { label: 'Terminé', color: 'var(--fg-059669, #059669)', bg: 'var(--bg-ecfdf5, #ECFDF5)' },
  CANCELLED: { label: 'Annulé', color: 'var(--fg-dc2626, #DC2626)', bg: 'var(--bg-fef2f2, #FEF2F2)' },
};

function formatDateTime(dateString: string) {
  return formatEventDateTime(dateString);
}

// ----------------------------------------------------------------------
// MODAL : GESTION DE L'ÉVÉNEMENT (CRÉATION / MODIFICATION ADMIN)
// ----------------------------------------------------------------------
function EventModal({ event, onClose, onSuccess }: { event?: EventItem | null; onClose: () => void; onSuccess: () => void }) {
  const [isEditing, setIsEditing] = useState(!event); 

  const [title, setTitle] = useState(event?.title || '');
  const [description, setDescription] = useState(event?.description || '');
  const [type, setType] = useState(event?.type || 'ANTENNA_MEETING');
  const [status, setStatus] = useState(event?.status || 'DRAFT');
  const [startsAt, setStartsAt] = useState(event ? toDatetimeLocalValue(event.startsAt) : '');
  const [locationText, setLocationText] = useState(event?.locationText || '');
  const [isOnline, setIsOnline] = useState(event?.isOnline || false);
  const [meetingLink, setMeetingLink] = useState(event?.meetingLink || '');

  const [inviteAll, setInviteAll] = useState(true);
  const [availableMembers, setAvailableMembers] = useState<MemberItem[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [memberSearchQuery, setMemberSearchQuery] = useState('');

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = 'unset'; };
  }, []);

  useEffect(() => {
    let isMounted = true;
    if (!isEditing) return;

    async function fetchMembers() {
      setLoadingMembers(true);
      try {
        const res = await api.listAntennaMembers({ page: 1, pageSize: 1000, status: 'ACTIVE' });
        if (!isMounted) return;
        setAvailableMembers((res.items || []) as unknown as MemberItem[]);
      } catch (err) {
        console.error('Erreur de récupération des membres:', err);
      } finally {
        if (isMounted) setLoadingMembers(false);
      }
    }
    void fetchMembers();

    return () => { isMounted = false; };
  }, [isEditing]);

  const handleInviteAllChange = (checked: boolean) => {
    setInviteAll(checked);
    if (checked) {
      setSelectedMemberIds([]);
    }
  };

  const toggleMember = (id: string) => {
    setSelectedMemberIds(prev => prev.includes(id) ? prev.filter(mId => mId !== id) : [...prev, id]);
  };

  const filteredMembers = availableMembers.filter(m =>
    `${m.firstName} ${m.lastName} ${m.email}`.toLowerCase().includes(memberSearchQuery.toLowerCase())
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setSaving(true);
    try {
      const payload = { 
        title, description, type, status, 
        startsAt: new Date(startsAt).toISOString(), 
        locationText, isOnline, meetingLink,
        inviteAll,
        memberIds: inviteAll ? [] : selectedMemberIds
      };
      if (event) await api.updateEvent(event.id, payload);
      else await api.createEvent(payload);
      onSuccess();
    } catch (err) { 
      console.error(err); 
      alert('Erreur lors de la sauvegarde'); 
      setSaving(false); 
    }
  }

  async function executeDelete() {
    if (!event) return;
    setDeleting(true);
    setShowDeleteConfirm(false);
    try {
      await api.deleteEvent(event.id);
      onSuccess();
    } catch (err) {
      console.error(err);
      alert('Erreur lors de la suppression');
      setDeleting(false);
    }
  }

  return (
    <div className="aev-modal-overlay" onClick={onClose}>
      <div className="aev-modal" style={{ position: 'relative' }} onClick={e => e.stopPropagation()}>

        {showDeleteConfirm && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 50, background: 'var(--bgw-85, rgba(255,255,255,0.85))', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
            <div style={{ background: 'var(--bg-ffffff, white)', padding: '2rem', borderRadius: 20, boxShadow: '0 20px 40px rgba(0,0,0,0.15)', border: '1px solid var(--bd-fecaca, #FECACA)', textAlign: 'center', maxWidth: 340, animation: 'aescale 0.2s cubic-bezier(.22,1,.36,1)' }}>
              <div style={{ width: 50, height: 50, borderRadius: '50%', background: 'var(--bg-fef2f2, #FEF2F2)', color: 'var(--fg-dc2626, #DC2626)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.25rem' }}>
                <svg width="26" height="26" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
              </div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--fg-111827, #111827)', margin: '0 0 0.5rem' }}>Supprimer l&apos;événement ?</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--fg-6b7280, #6B7280)', margin: '0 0 1.5rem', lineHeight: 1.5 }}>Cette action est définitive. L&apos;événement sera effacé de l&apos;agenda de tous les membres.</p>
              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button style={{ flex: 1, padding: '0.75rem', borderRadius: 12, border: '1px solid var(--bd-d1d5db, #D1D5DB)', background: 'var(--bg-ffffff, white)', fontWeight: 700, color: 'var(--fg-4b5563, #4B5563)', cursor: 'pointer', transition: 'background 0.15s' }} onClick={() => setShowDeleteConfirm(false)}>Annuler</button>
                <button style={{ flex: 1, padding: '0.75rem', borderRadius: 12, border: 'none', background: '#DC2626', fontWeight: 800, color: 'white', cursor: 'pointer', boxShadow: '0 4px 12px rgba(220,38,38,0.25)' }} onClick={executeDelete}>Supprimer</button>
              </div>
            </div>
          </div>
        )}

        <div className="aev-modal-head">
          <h2 style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--fg-1d4ed8, #1D4ED8)', textTransform: 'uppercase' }}>
            {event ? (isEditing ? "Modifier l'événement" : "Détails de l'événement") : "Nouvel événement"}
          </h2>
          <button className="aev-modal-close" onClick={onClose} disabled={saving || deleting}>
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>

        {!isEditing && event ? (
          <div className="aev-modal-body">
            <div style={{ marginBottom: '1.5rem' }}>
              <h3 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '1.6rem', fontWeight: 700, color: 'var(--fg-111827, #111827)', margin: '0 0 0.5rem 0', lineHeight: 1.2 }}>
                {event.title}
              </h3>
              <span className="aev-status" style={{ background: STATUS_MAP[event.status].bg, color: STATUS_MAP[event.status].color }}>
                <span style={{ width: 5, height: 5, borderRadius: '50%', background: STATUS_MAP[event.status].color }}/> {STATUS_MAP[event.status].label}
              </span>
            </div>

            <div className="aev-info-box">
              <span className="aev-info-lbl">Description</span>
              <span className="aev-info-val">{event.description || <span style={{ color: 'var(--fg-9ca3af, #9CA3AF)', fontStyle: 'italic' }}>Aucune description</span>}</span>
            </div>

            <div className="aev-grid-2">
              <div className="aev-info-box">
                <span className="aev-info-lbl">Date et Heure</span>
                <span className="aev-info-val">{formatEventDateTimeWithZone(event.startsAt)}</span>
              </div>
              <div className="aev-info-box">
                <span className="aev-info-lbl">Type</span>
                <span className="aev-info-val">{TYPE_MAP[event.type]}</span>
              </div>
            </div>

            <div className="aev-info-box">
              <span className="aev-info-lbl">{event.isOnline ? 'Lien de la visioconférence' : 'Lieu physique'}</span>
              <span className="aev-info-val">
                {event.isOnline ? (
                  <a href={event.meetingLink || '#'} target="_blank" rel="noreferrer" style={{ color: 'var(--fg-2563eb, #2563EB)', textDecoration: 'underline' }}>{event.meetingLink || 'Lien à définir'}</a>
                ) : (
                  event.locationText || 'Lieu à définir'
                )}
              </span>
            </div>

            <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'space-between', gap: '0.75rem', borderTop: '1px solid var(--bd-e2e8f0, #E2E8F0)', paddingTop: '1.25rem' }}>
              <button type="button" className="aev-btn-del" onClick={() => setShowDeleteConfirm(true)} disabled={deleting}>
                {deleting ? 'Suppression...' : 'Supprimer'}
              </button>
              <button type="button" className="aev-btn-submit" onClick={() => setIsEditing(true)}>
                Modifier
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="aev-modal-body">
            <div className="aev-field" style={{ marginBottom: '1rem' }}>
              <label>Titre <span>*</span></label>
              <input className="aev-input" value={title} onChange={e => setTitle(e.target.value)} required placeholder="Ex: Réunion mensuelle" />
            </div>

            <div className="aev-field" style={{ marginBottom: '1rem' }}>
              <label>Description</label>
              <textarea className="aev-input" style={{ minHeight: '80px', padding: '0.8rem 1rem', resize: 'vertical' }} value={description} onChange={e => setDescription(e.target.value)} placeholder="Détails de l'événement..." />
            </div>

            <div className="aev-grid-2">
              <div className="aev-field"><label>Type</label><select className="aev-select" value={type} onChange={e => setType(e.target.value)}>{Object.entries(TYPE_MAP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div className="aev-field"><label>Statut</label><select className="aev-select" value={status} onChange={e => setStatus(e.target.value)}>{Object.entries(STATUS_MAP).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
              <div className="aev-field" style={{ gridColumn: '1 / -1' }}><label>Date et heure <span>*</span><small style={{ fontWeight: 400, color: 'var(--fg-6b7280, #6B7280)' }}> — {getBrowserTimeZoneLabel()}</small></label><input type="datetime-local" className="aev-input" value={startsAt} onChange={e => setStartsAt(e.target.value)} required /></div>
            </div>

            <div style={{ marginTop: '1rem', background: 'var(--bg-f8fafc, #F8FAFC)', padding: '1rem', borderRadius: 12, border: '1px solid var(--bd-e2e8f0, #E2E8F0)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.8rem' }}>
                <input type="checkbox" checked={isOnline} onChange={e => setIsOnline(e.target.checked)} style={{ width: 16, height: 16, accentColor: '#2563EB' }} id="cb-online" />
                <label htmlFor="cb-online" style={{ fontWeight: 700, color: 'var(--fg-374151, #374151)', cursor: 'pointer', textTransform: 'none', fontSize: '0.9rem' }}>Événement en ligne (Visio)</label>
              </div>
              {isOnline ? (
                <div className="aev-field"><label>Lien de la réunion</label><input type="url" className="aev-input" value={meetingLink} onChange={e => setMeetingLink(e.target.value)} placeholder="https://meet..." /></div>
              ) : (
                <div className="aev-field"><label>Lieu physique</label><input className="aev-input" value={locationText} onChange={e => setLocationText(e.target.value)} placeholder="Adresse complète..." /></div>
              )}
            </div>

            <div style={{ marginTop: '1rem', background: 'var(--bg-eff6ff, #EFF6FF)', padding: '1rem', borderRadius: 12, border: '1px solid var(--bd-bfdbfe, #BFDBFE)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input type="checkbox" id="cb-inviteall" checked={inviteAll} onChange={e => handleInviteAllChange(e.target.checked)} style={{ width: 16, height: 16, accentColor: '#2563EB' }} />
                <label htmlFor="cb-inviteall" style={{ fontWeight: 700, color: 'var(--fg-1d4ed8, #1D4ED8)', cursor: 'pointer', textTransform: 'none', fontSize: '0.9rem' }}>Inviter TOUS les membres actifs de mon antenne</label>
              </div>

              {!inviteAll && (
                <div style={{ marginTop: '1rem', borderTop: '1px dashed var(--bd-bfdbfe, #BFDBFE)', paddingTop: '1rem' }}>
                  <label style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--fg-1d4ed8, #1D4ED8)', display: 'block', marginBottom: '0.35rem' }}>
                    Membres invités individuellement
                  </label>
                  <span style={{ fontSize: '0.75rem', color: 'var(--fg-64748b, #64748B)', display: 'block', marginBottom: '0.6rem', fontStyle: 'italic' }}>
                    Recherche et sélectionne des membres de ton antenne par nom, prénom ou email. * Seuls les membres avec un compte actif s&apos;affichent ici.
                  </span>

                  <input
                    type="text"
                    placeholder="Rechercher par nom, prénom ou email..."
                    className="aev-input"
                    style={{ height: 38, fontSize: '0.85rem', marginBottom: '0.6rem' }}
                    value={memberSearchQuery}
                    onChange={e => setMemberSearchQuery(e.target.value)}
                    disabled={loadingMembers || availableMembers.length === 0}
                  />

                  <div style={{ maxHeight: 180, overflowY: 'auto', background: 'var(--bg-ffffff, white)', border: '1px solid var(--bd-d1d5db, #D1D5DB)', borderRadius: 10, padding: '0.4rem' }}>
                    {loadingMembers ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--fg-94a3b8, #94A3B8)', textAlign: 'center', padding: '1rem' }}>Chargement...</div>
                    ) : availableMembers.length === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--fg-94a3b8, #94A3B8)', textAlign: 'center', padding: '1rem' }}>Aucun membre actif trouvé.</div>
                    ) : filteredMembers.length === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--fg-94a3b8, #94A3B8)', textAlign: 'center', padding: '1rem' }}>Aucun résultat pour cette recherche.</div>
                    ) : (
                      filteredMembers.map(m => (
                        <label key={m.id} className="aev-member-item">
                          <input type="checkbox" checked={selectedMemberIds.includes(m.id)} onChange={() => toggleMember(m.id)} style={{ accentColor: '#2563EB' }} />
                          <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--fg-1e293b, #1E293B)' }}>{m.firstName} {m.lastName}</span>
                          <span style={{ fontSize: '0.75rem', color: 'var(--fg-94a3b8, #94A3B8)' }}>({m.email})</span>
                        </label>
                      ))
                    )}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--fg-64748b, #64748B)', marginTop: '0.4rem', textAlign: 'right', fontWeight: 700 }}>
                    {selectedMemberIds.length} sélectionné(s)
                  </div>
                </div>
              )}
            </div>

            <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', borderTop: '1px solid var(--bd-e2e8f0, #E2E8F0)', paddingTop: '1.25rem' }}>
              <button type="button" className="aev-btn-cancel" onClick={() => event ? setIsEditing(false) : onClose()} disabled={saving}>Annuler</button>
              <button type="submit" className="aev-btn-submit" disabled={saving || (!inviteAll && selectedMemberIds.length === 0)}>{saving ? 'Sauvegarde...' : 'Enregistrer'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------
// MODAL : GESTION DES PRÉSENCES (FILTRE OUI / NON) - ADMIN ANTENNE
// ----------------------------------------------------------------------
function AttendanceModal({ event, onClose }: { event: EventItem; onClose: () => void }) {
  const [filter, setFilter] = useState<'ALL' | 'ATTENDING' | 'ABSENT'>('ALL');
  const [attendances, setAttendances] = useState<AttendanceItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadAttendances() {
      setLoading(true);
      try {
        const res = await api.listEventAttendances(event.id, { 
          status: filter === 'ALL' ? undefined : filter,
          pageSize: 100 
        });
        setAttendances(res.items as unknown as AttendanceItem[]);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    void loadAttendances();
  }, [event.id, filter]);

  return (
    <div className="aev-modal-overlay" onClick={onClose}>
      <div className="aev-modal" style={{ maxWidth: 600 }} onClick={e => e.stopPropagation()}>
        <div className="aev-modal-head">
          <h2 style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--fg-1d4ed8, #1D4ED8)', textTransform: 'uppercase' }}>
            Présences : {event.title}
          </h2>
          <button className="aev-modal-close" onClick={onClose}>
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>

        <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid var(--bd-e2e8f0, #E2E8F0)', background: 'var(--bg-f8fafc, #F8FAFC)' }}>
          <div className="aev-tabs">
            <button className={`aev-tab ${filter === 'ALL' ? 'active' : ''}`} onClick={() => setFilter('ALL')}>Toutes les réponses</button>
            <button className={`aev-tab ${filter === 'ATTENDING' ? 'active' : ''}`} onClick={() => setFilter('ATTENDING')} style={filter === 'ATTENDING' ? { color: 'var(--fg-059669, #059669)', borderColor: '#059669', background: 'var(--bg-ecfdf5, #ECFDF5)' } : {}}>✅ Présents</button>
            <button className={`aev-tab ${filter === 'ABSENT' ? 'active' : ''}`} onClick={() => setFilter('ABSENT')} style={filter === 'ABSENT' ? { color: 'var(--fg-dc2626, #DC2626)', borderColor: '#DC2626', background: 'var(--bg-fef2f2, #FEF2F2)' } : {}}>❌ Absents</button>
          </div>
        </div>

        <div className="aev-modal-body" style={{ background: 'var(--bg-f9fafb, #F9FAFB)' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--fg-6b7280, #6B7280)', fontWeight: 600 }}>Chargement des réponses...</div>
          ) : attendances.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--fg-9ca3af, #9CA3AF)', background: 'var(--bg-ffffff, white)', borderRadius: 12, border: '1px dashed var(--bd-d1d5db, #D1D5DB)' }}>Aucun membre n&apos;a répondu pour le moment.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {attendances.map(att => (
                <div key={att.id} style={{ background: 'var(--bg-ffffff, white)', padding: '1rem', borderRadius: 12, border: '1px solid var(--bd-e5e7eb, #E5E7EB)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 800, color: 'var(--fg-111827, #111827)', fontSize: '0.95rem' }}>{att.user.firstName} {att.user.lastName}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--fg-6b7280, #6B7280)', marginTop: 2 }}>{att.user.email} {att.user.phone ? `• ${att.user.phone}` : ''}</div>
                  </div>
                  <div>
                    {att.status === 'ATTENDING' ? (
                      <span style={{ display: 'inline-block', padding: '0.3rem 0.8rem', background: 'var(--bg-d1fae5, #D1FAE5)', color: 'var(--fg-065f46, #065F46)', borderRadius: 99, fontSize: '0.75rem', fontWeight: 800 }}>Participent</span>
                    ) : (
                      <span style={{ display: 'inline-block', padding: '0.3rem 0.8rem', background: 'var(--bg-fee2e2, #FEE2E2)', color: 'var(--fg-991b1b, #991B1B)', borderRadius: 99, fontSize: '0.75rem', fontWeight: 800 }}>Absents</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------
// PAGE PRINCIPALE : ADMIN D'ANTENNE
// ----------------------------------------------------------------------
export default function AdminEventsPage() {
  const [items, setItems] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);

  // 👇 CORRECTION LINT (react-hooks/set-state-in-effect), par cohérence avec
  // la page super-admin : la fonction de chargement est déclarée ET appelée
  // entièrement à l'intérieur de l'effet, qui ne dépend plus que d'un
  // compteur `reloadKey` — jamais d'une fonction externe passée en dépendance.
  const [reloadKey, setReloadKey] = useState(0);

  // États des modaux
  const [modalState, setModalState] = useState<{ isOpen: boolean; event?: EventItem | null }>({ isOpen: false });
  const [attendanceModal, setAttendanceModal] = useState<{ isOpen: boolean; event?: EventItem | null }>({ isOpen: false });

  useEffect(() => {
    let ignore = false;

    async function loadEvents() {
      try {
        const res = await api.listEvents();
        if (!ignore) setItems(res?.items || []);
      } catch (err) {
        console.error(err);
        if (!ignore) setItems([]);
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    void loadEvents();
    return () => { ignore = true; };
  }, [reloadKey]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadKey(k => k + 1);
  }, []);

  return (
    <AppShell title="Événements">
      <div style={{ width: '100%', overflowX: 'hidden' }}>
        <style>{`
          @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=DM+Sans:wght@500;600;700;800&display=swap');
          
          /* 👇 CORRECTION : Sécurisation du layout principal */
          .aev-wrap { 
            font-family: 'DM Sans', sans-serif; 
            padding: clamp(1rem, 3vw, 2rem); 
            width: 100%;
            max-width: 1000px; 
            margin: 0 auto; 
            box-sizing: border-box;
          }
          
          .aev-header { margin-bottom: 1.5rem; }
          .aev-title { font-family: 'Cormorant Garamond', serif; font-size: 2rem; font-weight: 700; color: var(--fg-111827, #111827); margin: 0; }
          .aev-title span { color: var(--fg-2563eb, #2563EB); }
          
          .aev-panel { 
            background: var(--bg-ffffff, white); 
            border-radius: 20px; 
            border: 1px solid var(--bd-bfdbfe, #BFDBFE); 
            box-shadow: 0 4px 20px rgba(37,99,235,0.05); 
            width: 100%;
            overflow: hidden; 
            box-sizing: border-box;
          }
          
          .aev-panel-head { padding: 1rem 1.4rem; border-bottom: 1px solid var(--bd-dbeafe, #DBEAFE); display: flex; justify-content: space-between; align-items: center; background: var(--bg-eff6ff, #EFF6FF); }
          .aev-new-btn { background: linear-gradient(135deg, #1D4ED8, #3B82F6); color: white; border: none; padding: 0.6rem 1.2rem; border-radius: 10px; font-weight: 700; cursor: pointer; box-shadow: 0 4px 12px rgba(37,99,235,0.25); transition: transform 0.15s; }
          
          /* 👇 CORRECTION : Container du tableau scrolable sans casser la page */
          .aev-table-container {
            width: 100%;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
          }

          .aev-table { width: 100%; border-collapse: collapse; }
          .aev-table th { padding: 0.75rem 0.75rem; font-size: 0.65rem; font-weight: 900; text-transform: uppercase; color: var(--fg-6b7280, #6B7280); text-align: left; white-space: nowrap; }
          .aev-row { border-top: 1px solid var(--bd-f3f4f6, #F3F4F6); cursor: pointer; transition: background 0.15s; } 
          .aev-row:hover { background: var(--bg-f8fafc, #F8FAFC); }
          .aev-table td { padding: 0.85rem 0.75rem; font-size: 0.8rem; font-weight: 600; color: var(--fg-111827, #111827); vertical-align: middle; }
          .aev-status { padding: 0.2rem 0.6rem; border-radius: 99px; font-size: 0.65rem; font-weight: 800; display: inline-flex; align-items: center; gap: 0.3rem; border: 1px solid rgba(0,0,0,0.05); white-space: nowrap; }
          
          .aev-action-btn { background: var(--bg-ffffff, white); border: 1px solid var(--bd-d1d5db, #D1D5DB); color: var(--fg-374151, #374151); padding: 0.4rem 0.8rem; border-radius: 8px; font-size: 0.75rem; font-weight: 700; cursor: pointer; transition: all 0.15s; display: inline-flex; align-items: center; gap: 0.3rem; white-space: nowrap; }
          .aev-action-btn:hover { background: var(--bg-f3f4f6, #F3F4F6); border-color: #9CA3AF; }
          .aev-action-btn.primary { background: var(--bg-eff6ff, #EFF6FF); color: var(--fg-1d4ed8, #1D4ED8); border-color: var(--bd-bfdbfe, #BFDBFE); }
          
          .aev-tabs { display: flex; gap: 0.5rem; background: var(--bg-e2e8f0, #E2E8F0); padding: 0.25rem; border-radius: 10px; }
          .aev-tab { flex: 1; text-align: center; padding: 0.5rem; border-radius: 8px; font-size: 0.75rem; font-weight: 800; color: var(--fg-6b7280, #6B7280); border: 1px solid transparent; background: transparent; cursor: pointer; transition: all 0.15s; }
          .aev-tab.active { background: var(--bg-ffffff, white); color: var(--fg-111827, #111827); border-color: var(--bd-d1d5db, #D1D5DB); box-shadow: 0 1px 2px rgba(0,0,0,0.05); }

          /* 👇 CORRECTION : Styles des modaux sécurisés */
          .aev-modal-overlay { position: fixed; inset: 0; z-index: 100; background: rgba(15,23,42,0.5); display: flex; align-items: center; justify-content: center; padding: 1rem; backdrop-filter: blur(4px); }
          .aev-modal { background: var(--bg-ffffff, white); width: 100%; max-width: 500px; border-radius: 20px; overflow: hidden; display: flex; flex-direction: column; max-height: 90vh; box-shadow: 0 20px 40px rgba(0,0,0,0.2); }
          .aev-modal-head { padding: 1.25rem 1.5rem; background: var(--bg-eff6ff, #EFF6FF); border-bottom: 1px solid var(--bd-bfdbfe, #BFDBFE); display: flex; justify-content: space-between; align-items: center; flex-shrink: 0; }
          .aev-modal-close { background: var(--bg-ffffff, white); border: 1px solid var(--bd-bfdbfe, #BFDBFE); width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; color: var(--fg-1d4ed8, #1D4ED8); flex-shrink: 0; }
          
          /* 👇 CORRECTION : Overflow uniquement dans le body du modal */
          .aev-modal-body { padding: 1.5rem; overflow-y: auto; -webkit-overflow-scrolling: touch; }
          
          .aev-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }

          /* 👇 AJOUT : styles manquants pour le bloc "lecture seule" (Détails de l'événement) —
             ces 4 règles n'existaient pas du tout, d'où le texte collé (label+valeur sur
             une seule ligne) et le lien qui débordait sans aucune limite de largeur. */
          .aev-info-box { display: flex; flex-direction: column; gap: 0.35rem; background: var(--bg-f8fafc, #F8FAFC); padding: 1rem; border-radius: 12px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); margin-bottom: 1rem; min-width: 0; }
          .aev-grid-2 .aev-info-box { margin-bottom: 0; }
          .aev-info-lbl { font-size: 0.65rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--fg-64748b, #64748B); }
          .aev-info-val { font-size: 0.9rem; font-weight: 600; color: var(--fg-111827, #111827); line-height: 1.5; overflow-wrap: anywhere; word-break: break-word; }

          .aev-field { display: flex; flex-direction: column; gap: 0.35rem; }
          .aev-field label { font-size: 0.68rem; font-weight: 800; text-transform: uppercase; color: var(--fg-1d4ed8, #1D4ED8); }
          .aev-input, .aev-select { width: 100%; box-sizing: border-box; height: 42px; border-radius: 10px; border: 1px solid var(--bd-d1d5db, #D1D5DB); padding: 0 1rem; font-family: 'DM Sans'; font-size: 0.88rem; font-weight: 600; outline: none; }
          .aev-input:focus, .aev-select:focus { border-color: #2563EB; box-shadow: 0 0 0 3px rgba(37,99,235,0.15); }
          
          .aev-btn-submit { background: linear-gradient(135deg, #1D4ED8, #3B82F6); color: white; border: none; padding: 0 1.4rem; height: 42px; border-radius: 10px; font-weight: 800; cursor: pointer; }
          .aev-btn-submit:disabled { opacity: 0.6; cursor: not-allowed; }
          .aev-btn-cancel { background: var(--bg-ffffff, white); border: 1px solid var(--bd-d1d5db, #D1D5DB); color: var(--fg-4b5563, #4B5563); padding: 0 1.4rem; height: 42px; border-radius: 10px; font-weight: 700; cursor: pointer; }

          /* 👇 AJOUT : bouton "Supprimer" du bloc lecture seule, utilisé dans le JSX
             (className="aev-btn-del") mais jamais défini — sans ce style il héritait
             d'un rendu par défaut du navigateur, incohérent avec le reste. */
          .aev-btn-del { background: var(--bg-ffffff, white); border: 1px solid var(--bd-fecaca, #FECACA); color: var(--fg-dc2626, #DC2626); padding: 0 1.4rem; height: 42px; border-radius: 10px; font-weight: 700; cursor: pointer; transition: background 0.15s; }
          .aev-btn-del:hover { background: var(--bg-fef2f2, #FEF2F2); }
          .aev-btn-del:disabled { opacity: 0.6; cursor: not-allowed; }

          .aev-member-item { display: flex; align-items: center; gap: 0.5rem; padding: 0.45rem 0.4rem; border-radius: 8px; cursor: pointer; transition: background 0.15s; }
          .aev-member-item:hover { background: var(--bg-f1f5f9, #F1F5F9); }
          
          @media (max-width: 600px) { 
            .aev-grid-2 { grid-template-columns: 1fr; } 
            .hide-mobile { display: none; } 
            .aev-actions-td > div { flex-direction: column; align-items: flex-end; gap: 0.3rem; } 
            /* Ajustements mobiles pour éviter le scroll */
            .aev-table th { padding: 0.5rem 0.4rem; font-size: 0.6rem; }
            .aev-table td { padding: 0.6rem 0.4rem; font-size: 0.75rem; }
            .aev-action-btn { padding: 0.3rem 0.5rem; font-size: 0.7rem; }
            .aev-status { padding: 0.15rem 0.4rem; font-size: 0.6rem; }
          }
        `}</style>
        
        <div className="aev-wrap">
          <div className="aev-header"><h1 className="aev-title">Calendrier des <span>Événements</span></h1></div>
          <div className="aev-panel">
            <div className="aev-panel-head">
              <span style={{ fontWeight: 800, color: 'var(--fg-1d4ed8, #1D4ED8)', textTransform: 'uppercase', fontSize: '0.8rem' }}>Agenda</span>
              <button className="aev-new-btn" onClick={() => setModalState({ isOpen: true })}>+ Organiser</button>
            </div>
            
            <div className="aev-table-container">
              <table className="aev-table">
                <thead>
                  <tr>
                    <th>Titre</th>
                    <th className="hide-mobile">Date & Heure</th>
                    <th>Statut</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={4} style={{ textAlign: 'center', padding: '2rem', color: 'var(--fg-6b7280, #6B7280)' }}>Chargement des événements...</td></tr>
                  ) : items.length === 0 ? (
                    <tr><td colSpan={4} style={{ textAlign: 'center', padding: '2rem', color: 'var(--fg-9ca3af, #9CA3AF)' }}>Aucun événement enregistré.</td></tr>
                  ) : (
                    items.map(e => {
                      const s = STATUS_MAP[e.status] || STATUS_MAP.DRAFT;
                      return (
                        <tr key={e.id} className="aev-row" onClick={() => setModalState({ isOpen: true, event: e })}>
                          <td>{e.title} <div style={{ fontSize: '0.7rem', color: 'var(--fg-6b7280, #6B7280)', marginTop: 2 }}>{TYPE_MAP[e.type]}</div></td>
                          <td className="hide-mobile" style={{ color: 'var(--fg-374151, #374151)' }}>{formatDateTime(e.startsAt)}</td>
                          <td>
                            <span className="aev-status" style={{ background: s.bg, color: s.color }}>
                              <span style={{ width: 5, height: 5, borderRadius: '50%', background: s.color }}/> {s.label}
                            </span>
                          </td>
                          <td className="aev-actions-td" style={{ textAlign: 'right' }}>
                              <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                                {e.type === 'ANTENNA_MEETING' && (
                                  <button className="aev-action-btn primary" onClick={(ev) => { ev.stopPropagation(); setAttendanceModal({ isOpen: true, event: e }); }}>
                                    <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
                                    Présences
                                  </button>
                                )}
                                <button className="aev-action-btn" onClick={(ev) => { ev.stopPropagation(); setModalState({ isOpen: true, event: e }); }}>
                                  Détails
                                </button>
                              </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        
        {modalState.isOpen && <EventModal event={modalState.event} onClose={() => setModalState({ isOpen: false })} onSuccess={() => { setModalState({ isOpen: false }); reload(); }} />}
        {attendanceModal.isOpen && attendanceModal.event && <AttendanceModal event={attendanceModal.event} onClose={() => setAttendanceModal({ isOpen: false })} />}
      </div>
    </AppShell>
  );
}