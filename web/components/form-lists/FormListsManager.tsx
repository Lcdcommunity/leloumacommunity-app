// web/components/form-lists/FormListsManager.tsx
//
// v1.0 — 🆕 NOUVEAU : écran super admin « Listes des formulaires » — communes et villages d'origine, postes,
//   professions, pays. Ajout un par un ou par collage, renommage (répercuté sur les fiches), ordre, suppression, et
//   reprise des valeurs déjà saisies sur des fiches mais absentes de la liste.
//   Cartes ombrées animées uniquement (jamais de <table>), styles `fl-`, thème sombre via variables CSS, mobile d'abord.
//
'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  formListsAdminApi,
  invalidateFormLists,
  type FormList,
  type FormListCode,
  type FormListItem,
  type FormListsOverview,
  type FormListUsage,
} from '../../lib/form-lists-api';

const META: Array<{ code: FormListCode; icon: string; title: string; field: string; hint: string; placeholder: string }> = [
  { code: 'originCommune', icon: '🏙️', title: "Villes / communes d'origine", field: "Commune d'origine", hint: 'Les villes, communes ou sous-préfectures d\'origine de vos membres.', placeholder: 'Nom de la ville ou commune' },
  { code: 'originVillage', icon: '🏡', title: "Villages d'origine", field: "Village d'origine", hint: 'Rattachez chaque village à sa commune : les formulaires ne proposeront que les bons villages.', placeholder: 'Nom du village' },
  { code: 'associationRole', icon: '🎖️', title: 'Postes dans l\'association', field: 'Poste associatif', hint: 'Les fonctions proposées pour les membres et les administrateurs.', placeholder: 'Intitulé du poste' },
  { code: 'profession', icon: '💼', title: 'Professions', field: 'Profession', hint: 'Les situations professionnelles proposées.', placeholder: 'Profession ou situation' },
  { code: 'country', icon: '🌍', title: 'Pays', field: 'Pays', hint: 'Pays de naissance, de résidence, des antennes et de l\'inscription publique. L\'indicatif remplit le téléphone.', placeholder: 'Nom du pays' },
];

const CURRENCIES = ['GNF', 'XOF', 'USD', 'EUR'];

const key = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

function clean(item: FormListItem): FormListItem {
  const next: FormListItem = { value: item.value.replace(/\s+/g, ' ').trim() };
  if (item.parent) next.parent = item.parent;
  if (item.dial?.trim()) next.dial = item.dial.trim();
  if (item.currency) next.currency = item.currency;
  return next;
}

export function FormListsManager() {
  const [data, setData] = useState<FormListsOverview | null>(null);
  const [active, setActive] = useState<FormListCode>('originCommune');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let off = false;
    formListsAdminApi
      .overview()
      .then((v) => { if (!off) setData(v); })
      .catch((e: unknown) => { if (!off) setError(e instanceof Error ? e.message : 'Chargement impossible.'); });
    return () => { off = true; };
  }, []);

  const run = useCallback((action: () => Promise<FormListsOverview>, message: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    return action()
      .then((v) => {
        invalidateFormLists();
        setData(v);
        setNotice(v.updated ? `${message} Fiches mises à jour : ${v.updated}.` : message);
        window.setTimeout(() => setNotice(null), 3500);
        return true;
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Action impossible.');
        return false;
      })
      .finally(() => setBusy(false));
  }, []);

  if (!data) {
    return (
      <div className="fl-wrap">
        <style>{CSS}</style>
        {error ? <div className="fl-err" role="alert">{error}</div> : <div className="fl-skel" aria-hidden="true" />}
      </div>
    );
  }

  const meta = META.find((m) => m.code === active) ?? META[0];

  return (
    <div className="fl-wrap">
      <style>{CSS}</style>

      <header className="fl-hero">
        <h2 className="fl-h">Listes des formulaires</h2>
        <p className="fl-sub">
          Ces choix apparaissent dans les formulaires de votre association (comptes, profils, antennes, inscription).
          Ils n&apos;appartiennent qu&apos;à vous.
        </p>
      </header>

      <nav className="fl-tabs" aria-label="Listes">
        {META.map((m, index) => {
          const unknown = data.usage[m.code].filter((u) => !u.inList).length;
          return (
            <button
              key={m.code}
              type="button"
              className={`fl-tab ${active === m.code ? 'on' : ''}`}
              style={{ animationDelay: `${index * 45}ms` }}
              aria-pressed={active === m.code}
              onClick={() => { setActive(m.code); setError(null); }}
            >
              <span className="fl-ico" aria-hidden="true">{m.icon}</span>
              <b>{data.lists[m.code].label || m.title}</b>
              <span className="fl-count">{data.lists[m.code].items.length}</span>
              {unknown > 0 && <span className="fl-badge" title="Valeurs hors liste">{unknown}</span>}
            </button>
          );
        })}
      </nav>

      <div className="fl-toasts" aria-live="polite">
        {error && <div className="fl-err" role="alert">{error}</div>}
        {notice && <div className="fl-ok">✓ {notice}</div>}
      </div>

      <ListPanel
        key={active}
        meta={meta}
        list={data.lists[active]}
        usage={data.usage[active]}
        communes={data.lists.originCommune.items.map((i) => i.value)}
        busy={busy}
        run={run}
      />
    </div>
  );
}

interface PanelProps {
  meta: (typeof META)[number];
  list: FormList;
  usage: FormListUsage[];
  communes: string[];
  busy: boolean;
  run: (action: () => Promise<FormListsOverview>, message: string) => Promise<boolean>;
}

function ListPanel({ meta, list, usage, communes, busy, run }: PanelProps) {
  const [draft, setDraft] = useState<FormListItem>({ value: '' });
  const [bulk, setBulk] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ index: number; item: FormListItem } | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const { code, items } = list;
  const isVillage = code === 'originVillage';
  const isCountry = code === 'country';

  const counts = new Map(usage.map((u) => [u.value, u.count]));
  const unknown = usage.filter((u) => !u.inList);
  const same = (a: FormListItem, b: FormListItem) => key(a.value) === key(b.value) && (!isVillage || (a.parent ?? '') === (b.parent ?? ''));

  const persist = (nextItems: FormListItem[], message: string, extra?: Partial<Pick<FormList, 'label' | 'allowOther'>>) =>
    run(
      () =>
        formListsAdminApi.save(code, {
          items: nextItems.map(clean),
          label: list.label,
          allowOther: list.allowOther,
          ...extra,
        }),
      message,
    );

  const addMany = (candidates: FormListItem[]) => {
    const next = [...items];
    for (const candidate of candidates.map(clean)) {
      if (!candidate.value || ['autre', 'autre (non liste)'].includes(key(candidate.value))) continue;
      if (!next.some((i) => same(i, candidate))) next.push(candidate);
    }
    const added = next.length - items.length;
    if (added === 0) return Promise.resolve(false);
    return persist(next, added > 1 ? `Valeurs ajoutées : ${added}.` : 'Valeur ajoutée.');
  };

  const submitOne = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.value.trim()) return;
    void addMany([draft]).then((ok) => {
      // La commune reste sélectionnée pour enchaîner la saisie des villages.
      if (ok) setDraft({ value: '', parent: draft.parent });
    });
  };

  const bulkValues = (bulk ?? '').split(/[\n;,]+/).map((v) => v.trim()).filter(Boolean);

  const submitBulk = () => {
    void addMany(bulkValues.map((value) => ({ value, parent: draft.parent }))).then((ok) => { if (ok) setBulk(null); });
  };

  const move = (index: number, delta: number) => {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    void persist(next, 'Ordre enregistré.');
  };

  const sortAll = () =>
    void persist(
      [...items].sort((a, b) => (a.parent ?? '').localeCompare(b.parent ?? '', 'fr') || a.value.localeCompare(b.value, 'fr')),
      'Liste triée.',
    );

  const remove = (index: number) => {
    setConfirming(null);
    void persist(items.filter((_, i) => i !== index), 'Valeur retirée de la liste.');
  };

  const saveEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const before = items[editing.index];
    const after = clean(editing.item);
    if (!after.value) return;
    const renamed = after.value !== before.value;
    const metaChanged =
      (after.parent ?? '') !== (before.parent ?? '') ||
      (after.dial ?? '') !== (before.dial ?? '') ||
      (after.currency ?? '') !== (before.currency ?? '');
    if (!renamed && !metaChanged) { setEditing(null); return; }

    void run(async () => {
      let current = items;
      let updated = 0;
      if (renamed) {
        // Renommage : la liste ET les fiches sont mises à jour par le serveur.
        const result = await formListsAdminApi.replace(code, { from: before.value, to: after.value, parent: before.parent });
        current = result.lists[code].items;
        updated = result.updated ?? 0;
        if (!metaChanged) return result;
      }
      const result = await formListsAdminApi.save(code, {
        items: current.map((i) =>
          i.value === after.value && (!isVillage || (i.parent ?? '') === (before.parent ?? '')) ? after : clean(i),
        ),
        label: list.label,
        allowOther: list.allowOther,
      });
      return { ...result, updated };
    }, 'Modification enregistrée.').then((ok) => { if (ok) setEditing(null); });
  };

  const query = key(search);
  const visible = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !query || key(`${item.value} ${item.parent ?? ''}`).includes(query));

  return (
    <div className="fl-panel">
      <p className="fl-hint">{meta.hint}</p>

      <ListSettings
        key={`${list.label ?? ''}|${list.allowOther}`}
        list={list}
        field={meta.field}
        busy={busy}
        onSave={(label, allowOther) => void persist(items, 'Réglages enregistrés.', { label, allowOther })}
      />

      <section className="fl-card">
        <div className="fl-row">
          <div className="fl-t">Ajouter</div>
          <button type="button" className="fl-link" onClick={() => setBulk(bulk === null ? '' : null)}>
            {bulk === null ? '📋 Coller plusieurs' : '← Un par un'}
          </button>
        </div>

        {isVillage && (
          <label className="fl-field">
            <span>Commune de rattachement</span>
            <select className="fl-input" value={draft.parent ?? ''} onChange={(e) => setDraft({ ...draft, parent: e.target.value || undefined })}>
              <option value="">Toutes les communes</option>
              {communes.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        )}

        {bulk === null ? (
          <form className="fl-add" onSubmit={submitOne}>
            <input className="fl-input fl-grow" value={draft.value} maxLength={120} placeholder={meta.placeholder}
              onChange={(e) => setDraft({ ...draft, value: e.target.value })} aria-label={meta.placeholder} />
            {isCountry && (
              <>
                <input className="fl-input fl-dial" value={draft.dial ?? ''} maxLength={5} placeholder="+224" inputMode="tel"
                  onChange={(e) => setDraft({ ...draft, dial: e.target.value })} aria-label="Indicatif" />
                <select className="fl-input fl-cur" value={draft.currency ?? ''} onChange={(e) => setDraft({ ...draft, currency: e.target.value || undefined })} aria-label="Devise">
                  <option value="">Devise</option>
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </>
            )}
            <button type="submit" className="fl-btn" disabled={busy || !draft.value.trim()}>＋ Ajouter</button>
          </form>
        ) : (
          <div className="fl-bulk">
            <textarea className="fl-input" rows={6} value={bulk} onChange={(e) => setBulk(e.target.value)}
              placeholder="Une valeur par ligne (ou séparées par des virgules)" aria-label="Valeurs à ajouter" />
            <button type="button" className="fl-btn" disabled={busy || bulkValues.length === 0} onClick={submitBulk}>
              ＋ Ajouter ({bulkValues.length})
            </button>
          </div>
        )}
      </section>

      {unknown.length > 0 && (
        <section className="fl-card fl-warn">
          <div className="fl-row">
            <div>
              <div className="fl-t">Déjà saisies sur des fiches, absentes de la liste</div>
              <div className="fl-d">Ajoutez-les, ou remplacez-les pour corriger les doublons et les fautes de frappe.</div>
            </div>
            <button type="button" className="fl-btn ghost" disabled={busy}
              onClick={() => void addMany(unknown.map((u) => ({ value: u.value, parent: isVillage ? u.parent : undefined })))}>
              Tout ajouter
            </button>
          </div>
          <div className="fl-unknown">
            {unknown.map((u) => (
              <div key={u.value} className="fl-uk">
                <div className="fl-uk-name"><b translate="no">{u.value}</b><span>{u.count} fiche(s)</span></div>
                <div className="fl-uk-actions">
                  <button type="button" className="fl-mini" disabled={busy}
                    onClick={() => void addMany([{ value: u.value, parent: isVillage ? u.parent : undefined }])}>
                    Ajouter
                  </button>
                  {items.length > 0 && (
                    <select className="fl-input fl-replace" value="" disabled={busy} aria-label="Remplacer par"
                      onChange={(e) => {
                        const to = e.target.value;
                        if (!to || !window.confirm(`Remplacer « ${u.value} » par « ${to} » sur ${u.count} fiche(s) ?`)) return;
                        void run(() => formListsAdminApi.replace(code, { from: u.value, to }), 'Valeur remplacée.');
                      }}>
                      <option value="">Remplacer par…</option>
                      {Array.from(new Set(items.map((i) => i.value))).map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="fl-toolbar">
          {items.length > 6 && (
            <input className="fl-input fl-grow" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher…" aria-label="Rechercher" />
          )}
          {items.length > 1 && <button type="button" className="fl-btn ghost" disabled={busy} onClick={sortAll}>Trier A → Z</button>}
        </div>

        {items.length === 0 ? (
          <div className="fl-empty">
            <span aria-hidden="true">{meta.icon}</span>
            <b>Liste vide</b>
            <p>Tant qu&apos;elle est vide, les formulaires proposent une saisie libre.</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="fl-empty"><b>Aucun résultat</b></div>
        ) : (
          <div className="fl-grid">
            {visible.map(({ item, index }, position) => {
              const used = counts.get(item.value) ?? 0;
              const isEditing = editing?.index === index;
              return (
                <article key={`${item.value}|${item.parent ?? ''}`} className={`fl-item ${isEditing ? 'editing' : ''}`}
                  style={{ animationDelay: `${Math.min(position, 14) * 28}ms` }}>
                  {isEditing && editing ? (
                    <form className="fl-edit" onSubmit={saveEdit}>
                      <input className="fl-input" value={editing.item.value} maxLength={120} autoFocus required aria-label="Nom"
                        onChange={(e) => setEditing({ index, item: { ...editing.item, value: e.target.value } })} />
                      {isVillage && (
                        <select className="fl-input" value={editing.item.parent ?? ''} aria-label="Commune de rattachement"
                          onChange={(e) => setEditing({ index, item: { ...editing.item, parent: e.target.value || undefined } })}>
                          <option value="">Toutes les communes</option>
                          {editing.item.parent && !communes.includes(editing.item.parent) && <option value={editing.item.parent}>{editing.item.parent}</option>}
                          {communes.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      )}
                      {isCountry && (
                        <div className="fl-add">
                          <input className="fl-input fl-dial" value={editing.item.dial ?? ''} maxLength={5} placeholder="+224" aria-label="Indicatif"
                            onChange={(e) => setEditing({ index, item: { ...editing.item, dial: e.target.value } })} />
                          <select className="fl-input fl-cur" value={editing.item.currency ?? ''} aria-label="Devise"
                            onChange={(e) => setEditing({ index, item: { ...editing.item, currency: e.target.value || undefined } })}>
                            <option value="">Devise</option>
                            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </div>
                      )}
                      {used > 0 && editing.item.value.trim() !== item.value && (
                        <div className="fl-d">Le nouveau nom sera appliqué à {used} fiche(s).</div>
                      )}
                      <div className="fl-actions">
                        <button type="submit" className="fl-btn" disabled={busy}>Enregistrer</button>
                        <button type="button" className="fl-btn ghost" onClick={() => setEditing(null)}>Annuler</button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="fl-name" translate="no">{item.value}</div>
                      <div className="fl-chips">
                        {item.parent && <span className="fl-chip">📍 <span translate="no">{item.parent}</span></span>}
                        {item.dial && <span className="fl-chip">📞 {item.dial}</span>}
                        {item.currency && <span className="fl-chip">💰 {item.currency}</span>}
                        <span className={`fl-chip ${used ? 'used' : ''}`}>{used} fiche(s)</span>
                      </div>
                      {confirming === index ? (
                        <div className="fl-confirm">
                          <span>{used > 0 ? 'Les fiches conservent cette valeur.' : 'Retirer de la liste ?'}</span>
                          <div className="fl-actions">
                            <button type="button" className="fl-btn danger" disabled={busy} onClick={() => remove(index)}>Retirer</button>
                            <button type="button" className="fl-btn ghost" onClick={() => setConfirming(null)}>Annuler</button>
                          </div>
                        </div>
                      ) : (
                        <div className="fl-tools">
                          <button type="button" className="fl-icon" aria-label="Monter" title="Monter" disabled={busy || !!query || index === 0} onClick={() => move(index, -1)}>↑</button>
                          <button type="button" className="fl-icon" aria-label="Descendre" title="Descendre" disabled={busy || !!query || index === items.length - 1} onClick={() => move(index, 1)}>↓</button>
                          <button type="button" className="fl-icon" aria-label="Modifier" title="Modifier" disabled={busy} onClick={() => { setEditing({ index, item: { ...item } }); setConfirming(null); }}>✎</button>
                          <button type="button" className="fl-icon danger" aria-label="Retirer" title="Retirer" disabled={busy} onClick={() => { setConfirming(index); setEditing(null); }}>🗑</button>
                        </div>
                      )}
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <p className="fl-where">
        Champ concerné : « {list.label || meta.field} » — {isCountry ? 'inscription publique, comptes, profils et antennes' : 'création de comptes et profils'}.
      </p>
    </div>
  );
}

function ListSettings({ list, field, busy, onSave }: {
  list: FormList;
  field: string;
  busy: boolean;
  onSave: (label: string | null, allowOther: boolean) => void;
}) {
  const [label, setLabel] = useState(list.label ?? '');
  const [allowOther, setAllowOther] = useState(list.allowOther);
  const dirty = label.trim() !== (list.label ?? '') || allowOther !== list.allowOther;

  return (
    <section className="fl-card">
      <label className="fl-field">
        <span>Nom du champ dans les formulaires (facultatif)</span>
        <input className="fl-input" value={label} maxLength={60} placeholder={field} onChange={(e) => setLabel(e.target.value)} />
      </label>
      <div className="fl-row">
        <div>
          <div className="fl-t">Autoriser « Autre »</div>
          <div className="fl-d">Permet de saisir une valeur qui n&apos;est pas dans la liste.</div>
        </div>
        <button type="button" role="switch" aria-checked={allowOther} aria-label="Autoriser « Autre »"
          className={`fl-switch ${allowOther ? 'on' : ''}`} onClick={() => setAllowOther(!allowOther)}>
          <i />
        </button>
      </div>
      {dirty && (
        <button type="button" className="fl-btn fl-pop" disabled={busy} onClick={() => onSave(label.trim() || null, allowOther)}>
          Enregistrer les réglages
        </button>
      )}
    </section>
  );
}

const CSS = `
.fl-wrap { font-family: 'DM Sans', sans-serif; max-width: 1100px; margin: 0 auto; padding: clamp(.75rem, 3vw, 2rem); display: flex; flex-direction: column; gap: 1rem; color: var(--fg-111827, #111827); }
.fl-wrap * { box-sizing: border-box; }
.fl-h { font-size: clamp(1.35rem, 4vw, 1.85rem); font-weight: 800; letter-spacing: -.02em; margin: 0 0 .25rem; }
.fl-sub { margin: 0; color: var(--fg-6b7280, #6B7280); font-size: .86rem; line-height: 1.5; max-width: 62ch; }
.fl-tabs { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr)); gap: .65rem; }
.fl-tab { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: .3rem; text-align: left; padding: .85rem; border-radius: 18px; cursor: pointer; font: inherit; color: inherit; background: var(--bg-ffffff, #fff); border: 1.5px solid var(--bd-f1f5f9, #F1F5F9); box-shadow: 0 4px 16px rgba(15,23,42,.07); transition: transform .2s, box-shadow .2s, border-color .2s; animation: flUp .4s cubic-bezier(.22,1,.36,1) backwards; min-width: 0; }
.fl-tab:hover { transform: translateY(-3px); box-shadow: 0 10px 24px rgba(15,23,42,.12); }
.fl-tab.on { border-color: #DC2626; box-shadow: 0 10px 26px rgba(220,38,38,.2); }
.fl-tab b { font-size: .8rem; line-height: 1.25; overflow-wrap: anywhere; }
.fl-ico { font-size: 1.35rem; }
.fl-count { font-size: 1.25rem; font-weight: 900; color: var(--fg-dc2626, #DC2626); line-height: 1; }
.fl-badge { position: absolute; top: .6rem; right: .6rem; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 99px; display: grid; place-items: center; background: #F59E0B; color: #fff; font-size: .68rem; font-weight: 900; }
.fl-toasts { position: sticky; top: .5rem; z-index: 20; display: flex; flex-direction: column; gap: .4rem; }
.fl-toasts:empty { display: none; }
.fl-err, .fl-ok { padding: .75rem 1rem; border-radius: 14px; font-size: .82rem; font-weight: 700; box-shadow: 0 8px 20px rgba(15,23,42,.12); animation: flUp .3s both; }
.fl-err { background: var(--bg-fef2f2, #FEF2F2); color: var(--fg-b91c1c, #B91C1C); border: 1px solid var(--bd-fecaca, #FECACA); }
.fl-ok { background: var(--bg-ecfdf5, #ECFDF5); color: var(--fg-047857, #047857); border: 1px solid var(--bd-a7f3d0, #A7F3D0); }
.fl-panel { display: flex; flex-direction: column; gap: 1rem; animation: flUp .35s both; }
.fl-hint { margin: 0; font-size: .82rem; color: var(--fg-6b7280, #6B7280); line-height: 1.5; }
.fl-card { background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-f1f5f9, #F1F5F9); border-radius: 20px; padding: clamp(.9rem, 3vw, 1.25rem); box-shadow: 0 6px 22px rgba(15,23,42,.07); display: flex; flex-direction: column; gap: .8rem; }
.fl-warn { border-color: var(--bd-fde68a, #FDE68A); background: var(--bg-fffbeb, #FFFBEB); }
.fl-row { display: flex; justify-content: space-between; align-items: center; gap: .75rem; flex-wrap: wrap; }
.fl-row > div { min-width: 0; flex: 1; }
.fl-t { font-size: .9rem; font-weight: 800; }
.fl-d { font-size: .76rem; color: var(--fg-6b7280, #6B7280); line-height: 1.45; }
.fl-field { display: flex; flex-direction: column; gap: .35rem; }
.fl-field > span { font-size: .68rem; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: var(--fg-6b7280, #6B7280); }
.fl-input { width: 100%; min-width: 0; min-height: 44px; border-radius: 12px; border: 1.5px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-fafafa, #FAFAFA); color: var(--fg-111827, #111827); padding: .55rem .85rem; font: inherit; font-size: 16px; font-weight: 600; outline: none; transition: border-color .2s, box-shadow .2s; }
.fl-input:focus { border-color: #DC2626; box-shadow: 0 0 0 3px rgba(220,38,38,.12); }
textarea.fl-input { resize: vertical; }
.fl-add { display: flex; gap: .5rem; flex-wrap: wrap; }
.fl-add .fl-grow { flex: 1 1 200px; }
.fl-add .fl-dial { flex: 1 1 90px; width: auto; }
.fl-add .fl-cur { flex: 1 1 100px; width: auto; }
.fl-add .fl-btn { flex: 1 0 auto; }
.fl-bulk { display: flex; flex-direction: column; gap: .6rem; }
.fl-btn { min-height: 44px; padding: 0 1.1rem; border-radius: 12px; border: 1.5px solid transparent; background: linear-gradient(135deg, #991B1B, #DC2626); color: #fff; font: inherit; font-size: .82rem; font-weight: 800; cursor: pointer; box-shadow: 0 5px 14px rgba(220,38,38,.25); transition: transform .18s, opacity .18s; }
.fl-btn:hover:not(:disabled) { transform: translateY(-1px); }
.fl-btn:disabled { opacity: .5; cursor: not-allowed; box-shadow: none; }
.fl-btn.ghost { background: var(--bg-ffffff, #fff); color: var(--fg-374151, #374151); border-color: var(--bd-e2e8f0, #E2E8F0); box-shadow: none; }
.fl-btn.danger { background: #DC2626; }
.fl-pop { animation: flUp .25s both; }
.fl-link { background: none; border: 0; color: var(--fg-dc2626, #DC2626); font: inherit; font-size: .8rem; font-weight: 800; cursor: pointer; min-height: 36px; }
.fl-switch { width: 50px; height: 28px; border-radius: 99px; border: 0; background: var(--bg-d1d5db, #D1D5DB); position: relative; cursor: pointer; flex-shrink: 0; transition: background .25s; }
.fl-switch i { position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.2); transition: transform .25s cubic-bezier(.22,1,.36,1); }
.fl-switch.on { background: #DC2626; }
.fl-switch.on i { transform: translateX(22px); }
.fl-unknown { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); gap: .6rem; }
.fl-uk { background: var(--bg-ffffff, #fff); border-radius: 14px; padding: .75rem; box-shadow: 0 3px 12px rgba(15,23,42,.07); display: flex; flex-direction: column; gap: .55rem; min-width: 0; }
.fl-uk-name { display: flex; justify-content: space-between; gap: .5rem; align-items: baseline; }
.fl-uk-name b { font-size: .88rem; overflow-wrap: anywhere; min-width: 0; }
.fl-uk-name span { font-size: .72rem; color: var(--fg-6b7280, #6B7280); white-space: nowrap; }
.fl-uk-actions { display: flex; gap: .5rem; }
.fl-replace { flex: 1; min-height: 40px; }
.fl-mini { min-height: 40px; padding: 0 .85rem; border-radius: 10px; border: 1.5px solid var(--bd-a7f3d0, #A7F3D0); background: var(--bg-ecfdf5, #ECFDF5); color: var(--fg-047857, #047857); font: inherit; font-size: .78rem; font-weight: 800; cursor: pointer; }
.fl-toolbar { display: flex; gap: .5rem; justify-content: flex-end; flex-wrap: wrap; margin-bottom: .75rem; }
.fl-toolbar:empty { display: none; }
.fl-toolbar .fl-grow { flex: 1 1 200px; width: auto; }
.fl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr)); gap: .75rem; }
.fl-item { background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-f1f5f9, #F1F5F9); border-radius: 18px; padding: .9rem; box-shadow: 0 5px 18px rgba(15,23,42,.07); display: flex; flex-direction: column; gap: .6rem; min-width: 0; transition: transform .2s, box-shadow .2s; animation: flUp .4s cubic-bezier(.22,1,.36,1) backwards; }
.fl-item:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(15,23,42,.12); }
.fl-item.editing { border-color: #DC2626; grid-column: 1 / -1; }
.fl-name { font-weight: 800; font-size: .98rem; overflow-wrap: anywhere; }
.fl-chips { display: flex; flex-wrap: wrap; gap: .35rem; }
.fl-chip { font-size: .7rem; font-weight: 700; padding: .2rem .55rem; border-radius: 99px; background: var(--bg-f1f5f9, #F1F5F9); color: var(--fg-475569, #475569); max-width: 100%; overflow-wrap: anywhere; }
.fl-chip.used { background: var(--bg-eff6ff, #EFF6FF); color: var(--fg-1d4ed8, #1D4ED8); }
.fl-tools { display: grid; grid-template-columns: repeat(4, 1fr); gap: .4rem; margin-top: auto; }
.fl-icon { min-height: 40px; border-radius: 10px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-f8fafc, #F8FAFC); color: var(--fg-374151, #374151); font-size: .95rem; cursor: pointer; transition: background .15s; }
.fl-icon:hover:not(:disabled) { background: var(--bg-eff6ff, #EFF6FF); }
.fl-icon:disabled { opacity: .35; cursor: not-allowed; }
.fl-icon.danger:hover:not(:disabled) { background: var(--bg-fef2f2, #FEF2F2); }
.fl-edit, .fl-confirm { display: flex; flex-direction: column; gap: .55rem; }
.fl-confirm { font-size: .78rem; font-weight: 700; color: var(--fg-b91c1c, #B91C1C); margin-top: auto; animation: flUp .2s both; }
.fl-actions { display: flex; gap: .5rem; }
.fl-actions .fl-btn { flex: 1; }
.fl-empty { text-align: center; padding: 2rem 1rem; border: 2px dashed var(--bd-e2e8f0, #E2E8F0); border-radius: 20px; color: var(--fg-6b7280, #6B7280); display: flex; flex-direction: column; gap: .35rem; align-items: center; }
.fl-empty span { font-size: 2rem; animation: flFloat 3s ease-in-out infinite; }
.fl-empty p { margin: 0; font-size: .8rem; }
.fl-where { margin: 0; font-size: .74rem; color: var(--fg-9ca3af, #9CA3AF); }
.fl-skel { height: 260px; border-radius: 20px; background: var(--bg-f1f5f9, #F1F5F9); animation: flPulse 1.2s ease-in-out infinite; }
@keyframes flUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@keyframes flFloat { 50% { transform: translateY(-6px); } }
@keyframes flPulse { 50% { opacity: .5; } }
@media (max-width: 480px) { .fl-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (prefers-reduced-motion: reduce) { .fl-wrap *, .fl-wrap { animation: none !important; transition: none !important; } }
`;
