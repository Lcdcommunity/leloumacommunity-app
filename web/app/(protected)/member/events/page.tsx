// web/app/(protected)/member/events/page.tsx
//
// v1.4 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
//
// v1.3 — 🆕 la fiche affiche « (heure de Conakry, UTC+0) » à côté de l'heure.
//
// v1.2 — 🔥 CORRIGÉ (horaires d'événements) : l'affichage des dates passe par
//   lib/datetime.ts (fuseau de l'appareil, même heure que l'email du membre).
//   Aucun changement visuel.
//
// v1.1 — 🔥 LINT (react-hooks/set-state-in-effect, React 19) : un useEffect appelait
//   setState (directement ou via load()) de façon synchrone dans son corps, ce que
//   la règle signale comme source de rendus en cascade. L'appel est différé via
//   queueMicrotask (même pattern que admin/contributions/page.tsx). Aucun
//   changement fonctionnel ni visuel.
//
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../../../../components/layout/AppShell';
import { formatEventDateTime, formatEventDateTimeWithZone } from '../../../../lib/datetime';
import { api, type EventItem } from '../../../../lib/api-client';

// On étend localement l'interface pour inclure la réponse retournée par le backend
interface MemberEventItem extends EventItem {
  attendees?: Array<{ status: string }>;
}

function formatDateTime(dateString: string) {
  return formatEventDateTime(dateString);
}

const TYPE_MAP: Record<string, string> = { 
  GENERAL_ASSEMBLY: 'A.G.', 
  ANTENNA_MEETING: 'Réunion', 
  FUNDRAISER: 'Levée de fonds', 
  OTHER: 'Autre' 
};

function MemberEventModal({ event, onClose, onSuccess }: { event: MemberEventItem; onClose: () => void; onSuccess: () => void }) {
  const [saving, setSaving] = useState(false);
  
  // Vérification de l'expiration
  const isExpired = new Date(event.startsAt).getTime() < new Date().getTime();
  
  // Gestion du statut existant
  const initialStatus = event.attendees?.[0]?.status || null;
  const [currentStatus, setCurrentStatus] = useState<string | null>(initialStatus);
  const [isModifying, setIsModifying] = useState(false);

  async function handleRSVP(status: 'ATTENDING' | 'ABSENT') {
    setSaving(true);
    try {
      await api.registerEventAttendance(event.id, { status });
      setCurrentStatus(status);
      setIsModifying(false);
      onSuccess(); // Rafraîchit en arrière-plan
    } catch (err) { 
      console.error(err);
      alert("Erreur lors de l'enregistrement de votre réponse. Veuillez réessayer."); 
    } finally { 
      setSaving(false); 
    }
  }

  return (
    <div className="mev-modal-overlay" onClick={onClose}>
      <div className="mev-modal" onClick={e => e.stopPropagation()}>
        <div style={{ height: 6, background: isExpired ? 'var(--bg-9ca3af, #9CA3AF)' : 'linear-gradient(90deg, #059669, #34D399)' }} />
        
        <div className="mev-modal-head">
          <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '1.8rem', fontWeight: 700, color: 'var(--fg-111827, #111827)', margin: 0, lineHeight: 1.2 }}>
            {event.title}
          </h2>
          <div style={{ fontSize: '0.85rem', color: 'var(--fg-6b7280, #6B7280)', marginTop: 6, fontWeight: 500 }}>
            {formatEventDateTimeWithZone(event.startsAt)}
          </div>
        </div>

        <div className="mev-modal-body">
          <div style={{ background: 'var(--bg-f8fafc, #F8FAFC)', padding: '1.25rem', borderRadius: 16, border: '1px solid var(--bd-e2e8f0, #E2E8F0)', marginBottom: '1.5rem' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--fg-9ca3af, #9CA3AF)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
              Lieu / Lien
            </div>
            <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--fg-059669, #059669)' }}>
              {event.isOnline ? (
                <a href={event.meetingLink || '#'} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                  Rejoindre la visio
                </a>
              ) : (
                event.locationText || 'Lieu à définir'
              )}
            </div>
          </div>

          {/* 👇 LOGIQUE D'AFFICHAGE CONDITIONNELLE DES BOUTONS */}
          {isExpired ? (
            <div style={{ textAlign: 'center', padding: '1.25rem', background: 'var(--bg-f3f4f6, #F3F4F6)', borderRadius: 14 }}>
              <div style={{ color: 'var(--fg-4b5563, #4B5563)', fontWeight: 700, fontSize: '0.95rem' }}>Cet événement est déjà passé.</div>
              {currentStatus === 'ATTENDING' && <div style={{ fontSize: '0.8rem', color: 'var(--fg-059669, #059669)', marginTop: '0.5rem', fontWeight: 600 }}>✅ Vous étiez inscrit comme participant.</div>}
              {currentStatus === 'ABSENT' && <div style={{ fontSize: '0.8rem', color: 'var(--fg-dc2626, #DC2626)', marginTop: '0.5rem', fontWeight: 600 }}>❌ Vous étiez noté absent.</div>}
            </div>
          ) : currentStatus && !isModifying ? (
            <div style={{ textAlign: 'center', padding: '1.5rem', background: currentStatus === 'ATTENDING' ? 'var(--bg-ecfdf5, #ECFDF5)' : 'var(--bg-fef2f2, #FEF2F2)', borderRadius: 16, border: `1px solid ${currentStatus === 'ATTENDING' ? 'var(--bd-a7f3d0, #A7F3D0)' : 'var(--bd-fecaca, #FECACA)'}` }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: currentStatus === 'ATTENDING' ? 'var(--fg-059669, #059669)' : 'var(--fg-dc2626, #DC2626)', marginBottom: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                {currentStatus === 'ATTENDING' ? (
                  <><svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg> Vous participez !</>
                ) : (
                  <><svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg> Vous serez absent.</>
                )}
              </div>
              <button 
                onClick={() => setIsModifying(true)}
                style={{ background: 'var(--bg-ffffff, white)', border: `1px solid ${currentStatus === 'ATTENDING' ? '#059669' : '#DC2626'}`, color: currentStatus === 'ATTENDING' ? 'var(--fg-059669, #059669)' : 'var(--fg-dc2626, #DC2626)', padding: '0.7rem 1.4rem', borderRadius: 99, fontSize: '0.85rem', fontWeight: 700, cursor: 'pointer', transition: 'all 0.15s' }}
              >
                Modifier ma réponse
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <button className="mev-btn-yes" onClick={() => handleRSVP('ATTENDING')} disabled={saving}>
                {saving ? 'En cours...' : (
                  <><svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg> Je participe</>
                )}
              </button>
              <button className="mev-btn-no" onClick={() => handleRSVP('ABSENT')} disabled={saving}>
                {saving ? 'En cours...' : (
                  <><svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg> Je serai absent</>
                )}
              </button>
              
              {isModifying && (
                <button 
                  onClick={() => setIsModifying(false)}
                  style={{ gridColumn: '1 / -1', background: 'transparent', border: 'none', color: 'var(--fg-6b7280, #6B7280)', fontSize: '0.85rem', fontWeight: 600, marginTop: '0.5rem', cursor: 'pointer', textDecoration: 'underline' }}
                >
                  Annuler la modification
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MemberEventsPage() {
  const [items, setItems] = useState<MemberEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<MemberEventItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { 
      const res = await api.listEvents(); 
      setItems(res?.items as MemberEventItem[] || []); 
    } catch (err) { 
      console.error(err); 
      setItems([]); 
    } finally { 
      setLoading(false); 
    }
  }, []);

  useEffect(() => { queueMicrotask(() => { void load(); }); }, [load]);

  return (
    <AppShell title="Mes Événements">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=DM+Sans:wght@500;600;700;800&display=swap');
        
        .mev-wrap { font-family: 'DM Sans', sans-serif; padding: clamp(1.25rem, 3vw, 2rem); max-width: 1000px; margin: 0 auto; box-sizing: border-box; }
        .mev-title { font-family: 'Cormorant Garamond', serif; font-size: 2.2rem; font-weight: 700; color: var(--fg-111827, #111827); margin-bottom: 1.5rem; line-height: 1.1; }
        .mev-title span { color: var(--fg-059669, #059669); }
        
        .mev-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 1rem; }
        
        .mev-card { background: var(--bg-ffffff, white); border: 1px solid var(--bd-a7f3d0, #A7F3D0); border-radius: 20px; padding: 1.25rem; box-shadow: 0 4px 15px rgba(5,150,105,0.04); cursor: pointer; transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1); position: relative; overflow: hidden; }
        .mev-card:hover { transform: translateY(-4px); box-shadow: 0 12px 25px rgba(5,150,105,0.12); border-color: #34D399; }
        .mev-card.expired { opacity: 0.65; filter: grayscale(0.5); border-color: var(--bd-e5e7eb, #E5E7EB); box-shadow: none; }
        .mev-card.expired:hover { transform: none; border-color: var(--bd-d1d5db, #D1D5DB); }

        .mev-type-badge { position: absolute; top: 1.25rem; right: 1.25rem; background: var(--bg-ecfdf5, #ECFDF5); color: var(--fg-059669, #059669); padding: 0.3rem 0.6rem; border-radius: 8px; font-size: 0.65rem; font-weight: 800; border: 1px solid var(--bd-d1fae5, #D1FAE5); }
        
        .mev-date { font-size: 0.75rem; font-weight: 800; color: var(--fg-059669, #059669); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.5rem; }
        .mev-card.expired .mev-date { color: var(--fg-6b7280, #6B7280); }
        .mev-name { font-family: 'Cormorant Garamond', serif; font-size: 1.5rem; font-weight: 700; color: var(--fg-111827, #111827); line-height: 1.2; margin-bottom: 0.6rem; padding-right: 3rem; }
        .mev-loc { font-size: 0.85rem; color: var(--fg-6b7280, #6B7280); font-weight: 600; display: flex; align-items: center; gap: 0.3rem; }
        
        .mev-modal-overlay { position: fixed; inset: 0; z-index: 100; background: rgba(15,23,42,0.6); display: flex; align-items: center; justify-content: center; padding: 1.2rem; backdrop-filter: blur(5px); }
        .mev-modal { background: var(--bg-ffffff, white); width: 100%; max-width: 420px; border-radius: 24px; overflow: hidden; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25); animation: mev-pop 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275); }
        .mev-modal-head { padding: 1.5rem; background: var(--bg-ecfdf5, #ECFDF5); border-bottom: 1px solid var(--bd-a7f3d0, #A7F3D0); }
        .mev-modal-body { padding: 1.5rem; }
        
        .mev-btn-yes { display: flex; align-items: center; justify-content: center; gap: 0.5rem; background: linear-gradient(135deg, #059669, #10B981); color: white; border: none; padding: 0.9rem; border-radius: 14px; font-weight: 800; font-size: 0.9rem; cursor: pointer; transition: opacity 0.15s, transform 0.1s; }
        .mev-btn-yes:active { transform: scale(0.97); }
        .mev-btn-yes:disabled { opacity: 0.7; cursor: not-allowed; }
        
        .mev-btn-no { display: flex; align-items: center; justify-content: center; gap: 0.5rem; background: var(--bg-fef2f2, #FEF2F2); color: var(--fg-dc2626, #DC2626); border: 1px solid var(--bd-fecaca, #FECACA); padding: 0.9rem; border-radius: 14px; font-weight: 800; font-size: 0.9rem; cursor: pointer; transition: background 0.15s, transform 0.1s; }
        .mev-btn-no:hover { background: var(--bg-fee2e2, #FEE2E2); }
        .mev-btn-no:active { transform: scale(0.97); }
        .mev-btn-no:disabled { opacity: 0.7; cursor: not-allowed; }

        @keyframes mev-pop {
          0% { opacity: 0; transform: scale(0.9) translateY(10px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
      `}</style>
      
      <div className="mev-wrap">
        <h1 className="mev-title">Agenda <span>Associatif</span></h1>

        <div className="mev-grid">
          {loading ? (
            <div style={{ color: 'var(--fg-6b7280, #6B7280)', padding: '1rem', fontWeight: 600 }}>Chargement des événements...</div>
          ) : items.length === 0 ? (
            <div style={{ color: 'var(--fg-9ca3af, #9CA3AF)', padding: '1rem', background: 'var(--bg-ffffff, white)', borderRadius: 16, border: '1px dashed var(--bd-d1d5db, #D1D5DB)', textAlign: 'center' }}>
              Aucun événement à venir pour le moment.
            </div>
          ) : (
            items.map(e => {
              const isExpired = new Date(e.startsAt).getTime() < new Date().getTime();
              // Petit badge statut sur la carte si le membre a répondu
              const status = e.attendees?.[0]?.status;

              return (
                <div key={e.id} className={`mev-card ${isExpired ? 'expired' : ''}`} onClick={() => setSelectedEvent(e)}>
                  <div className="mev-type-badge" style={isExpired ? { background: 'var(--bg-f3f4f6, #F3F4F6)', color: 'var(--fg-6b7280, #6B7280)', borderColor: 'var(--bd-e5e7eb, #E5E7EB)' } : {}}>
                    {TYPE_MAP[e.type] || 'Événement'}
                  </div>
                  <div className="mev-date">{formatDateTime(e.startsAt)}</div>
                  <div className="mev-name">{e.title}</div>
                  
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.8rem' }}>
                    <div className="mev-loc">
                      {e.isOnline ? (
                        <><svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg> En ligne</>
                      ) : (
                        <><svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg> {e.locationText || 'Lieu à définir'}</>
                      )}
                    </div>
                    
                    {/* Indicateur visuel rapide sur la carte */}
                    {status === 'ATTENDING' && <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--fg-059669, #059669)', background: 'var(--bg-d1fae5, #D1FAE5)', padding: '0.2rem 0.5rem', borderRadius: 99 }}>✅ Inscrit</span>}
                    {status === 'ABSENT' && <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--fg-dc2626, #DC2626)', background: 'var(--bg-fee2e2, #FEE2E2)', padding: '0.2rem 0.5rem', borderRadius: 99 }}>❌ Absent</span>}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {selectedEvent && (
        <MemberEventModal 
          event={selectedEvent} 
          onClose={() => setSelectedEvent(null)} 
          onSuccess={() => { setSelectedEvent(null); void load(); }} 
        />
      )}
    </AppShell>
  );
}