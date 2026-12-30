// web/components/vitrine/VitrineClient.tsx
//
// v1.0 — 🆕 NOUVEAU : parties interactives de la vitrine publique (apparition des cartes, verger animé,
//   jauge de collecte, téléphone de démonstration, galerie plein écran, copie et partage).
//   Sans JavaScript, tout le contenu reste visible. Animations coupées si « réduire les animations ».
//
'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { VitrinePhoto } from '../../content/vitrine';
import s from './vitrine.module.css';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Fait monter son contenu quand il entre à l'écran (une seule fois). */
export function Reveal({ children, className = '', delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || el.getBoundingClientRect().top < window.innerHeight) return;
    el.dataset.reveal = 'wait';
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.dataset.reveal = 'go';
          io.disconnect();
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`${s.reveal} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

function Sprout() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 22v-9" stroke="#7a4a24" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M12 14C5 14 3 9 3.5 5.5 9 5 12 8 12 14Z" fill="#8fce63" />
      <path d="M12 12c0-6 3.5-9.5 8.500-9.500.500 5-2 9.500-8.500 9.500Z" fill="#5fa53a" />
    </svg>
  );
}

/** Le verger : une case par école, les pousses sortent quand le verger arrive à l'écran. */
export function Orchard({ schools, treesPerSchool }: { schools: number; treesPerSchool: number }) {
  const total = schools * treesPerSchool;
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(total);

  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    el.dataset.grow = 'wait';
    let frame = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        el.dataset.grow = 'go';
        const start = performance.now();
        const tick = (now: number) => {
          const p = Math.min(1, (now - start) / 1800);
          setCount(Math.round(total * (1 - Math.pow(1 - p, 3))));
          if (p < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [total]);

  return (
    <div ref={ref} className={s.orchard}>
      <p className={s.orchardTotal}>
        <strong>{count}</strong>
        <span>arbres fruitiers au programme, dans {schools} écoles</span>
      </p>
      <div className={s.orchardGrid} role="img" aria-label={`${schools} écoles, ${treesPerSchool} arbres chacune`}>
        {Array.from({ length: schools }, (_, i) => (
          <span key={i} className={s.plot} style={{ animationDelay: `${((i % 9) + Math.floor(i / 9)) * 70}ms` }}>
            <Sprout />
          </span>
        ))}
      </div>
    </div>
  );
}

const nf = new Intl.NumberFormat('fr-FR');

export function FundingBar({ raised, target, currency, note }: { raised: number; target: number; currency: string; note: string }) {
  const max = Math.max(raised, target);
  return (
    <Reveal className={s.funding}>
      <p className={s.fundingHead}>
        <strong>
          {nf.format(raised)} {currency}
        </strong>
        <span>{Math.round((raised / target) * 100)} % de l’objectif</span>
      </p>
      <div className={s.track}>
        <div className={s.fill} style={{ width: `${(raised / max) * 100}%` }} />
        <i className={s.goal} style={{ left: `${(target / max) * 100}%` }} />
      </div>
      <p className={s.fundingNote}>
        Objectif : {nf.format(target)} {currency}. {note}
      </p>
    </Reveal>
  );
}

const SCREENS = [
  { key: 'pay', tab: 'Cotiser', text: 'Voyez vos mois payés et en retard, puis enregistrez votre paiement.' },
  { key: 'vote', tab: 'Voter', text: 'Découvrez les candidats et votez depuis votre téléphone, où que vous soyez.' },
  { key: 'follow', tab: 'Suivre', text: 'Projets, photos d’avancement et comptes : tout est visible par les membres.' },
] as const;

/** Téléphone dessiné (aperçu illustratif, aucune donnée réelle). */
export function PhoneDemo({ shortName }: { shortName: string }) {
  const [active, setActive] = useState<(typeof SCREENS)[number]['key']>('pay');
  const current = SCREENS.find((x) => x.key === active) ?? SCREENS[0];

  return (
    <div className={s.demo}>
      <div className={s.tabs} role="tablist" aria-label="Aperçu de la plateforme">
        {SCREENS.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={active === x.key} onClick={() => setActive(x.key)}>
            {x.tab}
          </button>
        ))}
      </div>
      <p className={s.demoText}>{current.text}</p>

      <div className={s.phone} aria-hidden="true">
        <span className={s.notch} />
        <div className={s.screen} key={active}>
          <div className={s.appBar}>
            <b>{shortName}</b>
            <i />
          </div>

          {active === 'pay' && (
            <>
              <h4>Mes cotisations</h4>
              {['Septembre', 'Octobre', 'Novembre'].map((m) => (
                <div key={m} className={s.row}>
                  <span>{m}</span>
                  <em className={s.ok}>Payé</em>
                </div>
              ))}
              <div className={s.row}>
                <span>Décembre</span>
                <em className={s.late}>En retard</em>
              </div>
              <div className={s.fakeBtn}>Régulariser</div>
            </>
          )}

          {active === 'vote' && (
            <>
              <h4>Élection du bureau</h4>
              {['A', 'B', 'C'].map((c, i) => (
                <div key={c} className={s.row}>
                  <b className={s.avatar}>{c}</b>
                  <span>Candidature {c}</span>
                  <i className={i === 1 ? s.radioOn : s.radio} />
                </div>
              ))}
              <div className={s.fakeBtn}>Voter</div>
            </>
          )}

          {active === 'follow' && (
            <>
              <h4>Nos projets</h4>
              {[
                ['Un jeune, un arbre', 'En cours', 68],
                ['Atelier professionnel', 'En projet', 16],
              ].map(([t, st, w]) => (
                <div key={t as string} className={s.miniCard}>
                  <span>{t}</span>
                  <small>{st}</small>
                  <div>
                    <i style={{ width: `${w}%` }} />
                  </div>
                </div>
              ))}
              <div className={s.chart}>
                {[35, 55, 45, 70, 60, 88].map((h, i) => (
                  <i key={i} style={{ height: `${h}%` }} />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <p className={s.illustration}>Aperçu illustratif</p>
    </div>
  );
}

/** Bande de photos à faire glisser ; un appui ouvre la photo en plein écran. */
export function Gallery({ photos, variant = 'strip' }: { photos: VitrinePhoto[]; variant?: 'strip' | 'posters' }) {
  const [index, setIndex] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const move = useCallback((d: number) => setIndex((i) => (i === null ? i : (i + d + photos.length) % photos.length)), [photos.length]);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (index !== null && !el.open) el.showModal();
    if (index === null && el.open) el.close();
  }, [index]);

  const open = index === null ? null : photos[index];

  return (
    <>
      <ul className={variant === 'posters' ? s.posters : s.strip}>
        {photos.map((p, i) => (
          <li key={p.src}>
            <button type="button" onClick={() => setIndex(i)} aria-label={`Agrandir : ${p.alt}`}>
              <Image src={p.src} alt={p.alt} width={p.width} height={p.height} sizes="(max-width: 720px) 72vw, 340px" />
              {p.caption && <span>{p.caption}</span>}
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        className={s.viewer}
        onClose={() => setIndex(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') move(1);
          if (e.key === 'ArrowLeft') move(-1);
        }}
      >
        {open && (
          <>
            <Image src={open.src} alt={open.alt} width={open.width} height={open.height} sizes="100vw" />
            <div className={s.viewerBar}>
              <button type="button" onClick={() => move(-1)} aria-label="Photo précédente">
                ‹
              </button>
              <button type="button" className={s.viewerClose} onClick={() => setIndex(null)}>
                Fermer
              </button>
              <button type="button" onClick={() => move(1)} aria-label="Photo suivante">
                ›
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}

export function CopyNumber({ operator, number }: { operator: string; number: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(number.replace(/\s+/g, ''));
      setDone(true);
      window.setTimeout(() => setDone(false), 2500);
    } catch {
      /* presse-papiers indisponible : le numéro reste affiché */
    }
  };
  return (
    <div className={s.money}>
      <span>
        Soutenir par {operator}
        <strong>{number}</strong>
      </span>
      <button type="button" onClick={copy}>
        {done ? 'Copié' : 'Copier'}
      </button>
    </div>
  );
}

export function ShareButton({ title, className }: { title: string; className?: string }) {
  const share = async () => {
    const url = `${window.location.origin}/`;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
      } catch {
        /* partage annulé */
      }
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`, '_blank', 'noopener');
  };
  return (
    <button type="button" className={className} onClick={share}>
      Partager cette page
    </button>
  );
}
