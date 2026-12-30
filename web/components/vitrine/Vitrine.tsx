// web/components/vitrine/Vitrine.tsx
//
// v1.2 — 🆕 liens vers le guide animé « créer son compte » (/guide) quand l'association en a un.
//
// v1.1 — 🔥 AJOUT : la date limite est aussi écrite dans le bloc cotisations (retards), tant qu'elle
//   n'est pas passée (échéance du 31/12/2026 repoussée au 28/02/2027).
// v1.0 — 🆕 NOUVEAU : page vitrine publique d'une association (mobile d'abord) : reboisement, année
//   écoulée, entente, plateforme, cotisations, projets à venir, adhésion, boutons flottants
//   Connexion / Créer mon compte. Aucun nom de client ici : tout vient de `content/vitrine/`.
//
import Image from 'next/image';
import Link from 'next/link';
import localFont from 'next/font/local';
import type { VitrineContent } from '../../content/vitrine';
import { getGuide } from '../../content/guide';
import PublicProjectsSection from '../showcase/PublicProjectsSection';
import { CopyNumber, FundingBar, Gallery, Orchard, PhoneDemo, Reveal, ShareButton } from './VitrineClient';
import s from './vitrine.module.css';

const display = localFont({ src: './fonts/bricolage.woff2', weight: '200 800', variable: '--vt-display', display: 'swap' });

const DAY = 86_400_000;
const frDate = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

/** Bandeau d'actualité selon la date du jour : inscriptions, puis élections, puis rien. */
function notice(dates: VitrineContent['dates'], now: Date): { text: string; badge?: string } | null {
  const today = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const deadline = Date.parse(`${dates.registrationDeadline}T00:00:00Z`);
  if (today <= deadline) {
    const left = Math.round((deadline - today) / DAY);
    return {
      text: `Adhésions ouvertes jusqu’au ${frDate(dates.registrationDeadline)}`,
      badge: left === 0 ? 'Dernier jour' : `J-${left}`,
    };
  }
  if (today <= Date.parse(`${dates.electionsUntil}T00:00:00Z`)) return { text: `Élections du bureau en ${dates.electionsLabel}` };
  return null;
}

const ICONS: Record<string, string> = {
  hangar: 'M3 21V10l9-6 9 6v11M7 21v-7h10v7M7 17h10',
  fruit: 'M12 8c-6 0-8 4-7 8s4 6 7 4c3 2 6 0 7-4s-1-8-7-8Zm0 0c0-3 1-5 4-5',
  ambulance: 'M2 17V7h12v10M14 10h4l4 4v3h-3M5 17H2m8 0h5M8 9v5M5.500 11.500h5M7.500 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm9 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  ball: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13 4 3-1.500 4.500h-5L8 11l4-3Zm0 0V3m4 8 5-1.500M14.500 15.500 17.500 20M9.500 15.500 6.500 20M8 11 3 9.500',
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10c0-4 3-7 7-7s7 3 7 7M16 3.500a4 4 0 0 1 0 7.500m2 3.500c2.500 1 4 3.500 4 6.500',
  map: 'M12 21s7-6 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12Zm0-9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z',
  europe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  tree: 'M12 22v-7m0 0a6 6 0 0 1-3-11 4 4 0 0 1 6 0 6 6 0 0 1-3 11Z',
};

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.tree} />
    </svg>
  );
}

/** Vague reprise des affiches de la campagne. */
function Wave({ color, flip }: { color: string; flip?: boolean }) {
  return (
    <svg className={`${s.wave} ${flip ? s.waveFlip : ''}`} viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 90V52C220 4 470 0 730 34s500 44 710-20v76Z" fill={color} />
      <path d="M0 52C220 4 470 0 730 34s500 44 710-20" fill="none" stroke="#8fce63" strokeWidth="7" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function Vitrine({
  content,
  logoUrl,
  primary,
  secondary,
  hasProjects,
}: {
  content: VitrineContent;
  logoUrl?: string | null;
  primary?: string | null;
  secondary?: string | null;
  /** Vrai seulement si l'API annonce au moins un projet publié (pas de bloc vide sinon). */
  hasProjects?: boolean;
}) {
  const { hero, reforestation: r, timeline, partnership, nextYear, contacts, dates } = content;
  const news = notice(dates, new Date());
  const guide = getGuide(content.domains[0]);

  return (
    <div className={`${s.page} ${display.variable}`} data-vitrine>
      <header className={s.header}>
        <span className={s.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl || content.fallbackLogo} alt="" />
          <b>{content.name}</b>
        </span>
        <Link href="/login" className={s.headerLogin}>
          Se connecter
        </Link>
      </header>

      <main>
        {/* ── Héros ─────────────────────────────────────────────── */}
        <section className={s.hero}>
          <div className={s.heroPhoto}>
            <Image src={hero.photo.src} alt={hero.photo.alt} fill priority sizes="(max-width: 1000px) 100vw, 560px" />
          </div>
          <div className={s.heroSide}>
            <Image src={hero.sidePhoto.src} alt={hero.sidePhoto.alt} fill sizes="240px" />
          </div>
          <Wave color="#0f4a2c" />
          <div className={s.heroText}>
            {news && (
              <p className={s.notice}>
                {news.text}
                {news.badge && <b>{news.badge}</b>}
              </p>
            )}
            <h1>
              {hero.titleLines.map((line) => (
                <span key={line}>{line} </span>
              ))}
            </h1>
            <p>{hero.lead}</p>
            <div className={s.heroActions}>
              <Link href="/signup" className={s.btnSun}>
                Devenir membre
              </Link>
              <a href="#reboisement" className={s.btnGhost}>
                Voir nos actions
              </a>
              {guide && (
                <Link href="/guide" className={s.btnGhost}>
                  ▶ Comment s’inscrire&nbsp;?
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* ── Reboisement ───────────────────────────────────────── */}
        <section id="reboisement" className={s.section}>
          <div className={s.intro}>
            <h2>{r.title}</h2>
            <p>{r.intro}</p>
          </div>

          <ul className={s.motto}>
            {r.motto.map((m, i) => (
              <li key={m.title}>
                <Reveal className={s.mottoCard} delay={i * 110}>
                  <h3>{m.title}</h3>
                  <p>{m.text}</p>
                </Reveal>
              </li>
            ))}
          </ul>

          <div className={s.programme}>
            <Orchard schools={r.program.schools} treesPerSchool={r.program.treesPerSchool} />
            <p className={s.perSchool}>
              Chaque case est une école : <b>{r.program.pupilsPerSchool} élèves</b>, <b>{r.program.treesPerSchool} arbres</b> et{' '}
              <b>{r.program.teachersPerSchool} enseignant référent</b>.
            </p>
          </div>

          <div className={s.springs}>
            <Image src={r.springsPhoto.src} alt={r.springsPhoto.alt} fill sizes="(max-width: 1000px) 100vw, 1040px" />
            <div>
              <h3>
                {r.program.springs} têtes de source à reboiser
              </h3>
              <p>
                {r.program.springs * r.program.referentsPerSpring} référents environnement veillent sur l’eau qui fait vivre nos villages.
              </p>
            </div>
          </div>

          <FundingBar {...r.funding} />

          <h3 className={s.subTitle}>Sur le terrain</h3>
          <Gallery photos={r.gallery} />

          <h3 className={s.subTitle}>Les affiches de la campagne</h3>
          <Gallery photos={r.posters} variant="posters" />

          <p className={s.thanks}>
            Parrain : <b>{r.patron}</b>. Merci à nos sponsors : <b>{r.sponsors.join(' et ')}</b>.
          </p>
        </section>

        {/* ── Année écoulée ─────────────────────────────────────── */}
        <section className={`${s.section} ${s.mist}`}>
          <div className={s.split}>
          <div className={s.intro}>
            <h2>Ce que nous avons fait en 2026</h2>
            <p>{content.agrement}.</p>
          </div>
          <ol className={s.timeline}>
            {timeline.map((t) => (
              <li key={t.title}>
                <Reveal className={s.event}>
                  <time>{t.date}</time>
                  <h3>{t.title}</h3>
                  <p>{t.text}</p>
                  {t.photo && <Image src={t.photo.src} alt={t.photo.alt} width={t.photo.width} height={t.photo.height} sizes="(max-width: 720px) 80vw, 460px" />}
                </Reveal>
              </li>
            ))}
          </ol>
          </div>
        </section>

        {/* ── Entente ───────────────────────────────────────────── */}
        <section className={s.section}>
          <Reveal className={s.union}>
            <div className={s.rings} aria-hidden="true">
              <span>{content.shortName}</span>
              <span>{partnership.partner}</span>
            </div>
            <h2>{partnership.title}</h2>
            <p>{partnership.text}</p>
            <p className={s.soft}>{partnership.detail}</p>
            <Link href="/signup" className={s.btnForest}>
              Créer mon adhésion individuelle
            </Link>
          </Reveal>
        </section>

        {/* ── Plateforme ────────────────────────────────────────── */}
        <section className={`${s.section} ${s.mist}`}>
          <div className={s.platform}>
            <div className={s.intro}>
              <h2>Votre association dans la poche</h2>
              <p>
                En 2026, {content.shortName} s’est dotée de sa propre plateforme. Vous cotisez, votez et suivez chaque projet depuis votre
                téléphone, en toute transparence.
              </p>
            </div>
            <PhoneDemo shortName={content.shortName} />
          </div>
        </section>

        {/* ── Projets publiés sur la plateforme (disparaît s'il n'y en a pas) ── */}
        {hasProjects && <PublicProjectsSection theme={{ primary: primary || '#0f4a2c', secondary: secondary || '#5fa53a' }} />}

        {/* ── Cotisations ───────────────────────────────────────── */}
        <section className={s.dues}>
          <Reveal className={s.duesInner}>
            <h2>Une cotisation à jour, une voix qui compte</h2>
            <p>
              Vos cotisations financent les arbres, les écoles et les chantiers de 2027. En retard de quelques mois&nbsp;? Il est temps de
              régulariser.
              {news?.badge && (
                <>
                  {' '}
                  Date limite&nbsp;: <strong>{frDate(dates.registrationDeadline)}</strong>.
                </>
              )}
            </p>
            <ul>
              <li>Inscription d’office sur la liste électorale</li>
              <li>Possibilité d’être candidat au bureau</li>
              <li>Élections en {dates.electionsLabel}, entièrement en ligne</li>
            </ul>
            <div className={s.duesActions}>
              <Link href="/login" className={s.btnSun}>
                Payer mes retards
              </Link>
              <Link href="/signup" className={s.btnGhost}>
                Pas encore membre
              </Link>
            </div>
          </Reveal>
        </section>

        {/* ── 2027 ──────────────────────────────────────────────── */}
        <section className={s.section}>
          <div className={s.intro}>
            <h2>{nextYear.title}</h2>
            <p>{nextYear.intro}</p>
          </div>
          <div className={s.bento}>
            <Reveal className={s.featured}>
              <Image src={nextYear.featured.photo.src} alt={nextYear.featured.photo.alt} fill sizes="(max-width: 1000px) 100vw, 520px" />
              <small>Image d’illustration</small>
              <div>
                <h3>{nextYear.featured.title}</h3>
                <p>{nextYear.featured.text}</p>
              </div>
            </Reveal>
            {nextYear.projects.map((p, i) => (
              <Reveal key={p.title} className={`${s.project} ${s[`tone${i % 3}`]}`} delay={(i % 2) * 90}>
                <Icon name={p.icon} />
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ── Adhérer ───────────────────────────────────────────── */}
        <section className={`${s.section} ${s.mist}`}>
          <div className={s.intro}>
            <h2>Rejoignez-nous en trois gestes</h2>
            <p>Faites-le aujourd’hui, puis invitez un frère, une sœur, un ami de Lélouma.</p>
          </div>
          <ol className={s.steps}>
            <li>
              <h3>Créez votre compte</h3>
              <p>Avec votre numéro de téléphone ou votre e-mail. Un responsable le valide.</p>
            </li>
            <li>
              <h3>Cotisez</h3>
              <p>Enregistrez votre paiement et suivez vos mois à jour.</p>
            </li>
            <li>
              <h3>Participez</h3>
              <p>Proposez des projets, votez, plantez, faites grandir Lélouma.</p>
            </li>
          </ol>
          <div className={s.join}>
            <Link href="/signup" className={s.btnForest}>
              Créer mon compte
            </Link>
            {guide && (
              <Link href="/guide" className={s.btnLine}>
                ▶ Voir le guide animé
              </Link>
            )}
            <ShareButton title={content.seoTitle} className={s.btnLine} />
            {contacts.whatsappNumber && (
              <a className={s.btnLine} href={`https://wa.me/${contacts.whatsappNumber}`} target="_blank" rel="noopener noreferrer">
                {contacts.whatsappLabel}
              </a>
            )}
          </div>
          {contacts.mobileMoney && (
            <>
              <CopyNumber {...contacts.mobileMoney} />
              <p className={s.moneyHint}>Avant de valider un envoi, vérifiez le nom du bénéficiaire.</p>
            </>
          )}
        </section>
      </main>

      <footer className={s.footer}>
        <p>
          <b>{content.name}</b>
          <br />
          {content.agrement}
        </p>
        <nav>
          <Link href="/mentions-legales">Mentions légales</Link>
          <Link href="/confidentialite">Confidentialité</Link>
          <Link href="/equipe/thierno-doniko">Développé par Thierno Doniko</Link>
        </nav>
      </footer>

      <nav className={s.dock} aria-label="Accès membres">
        <Link href="/login">Se connecter</Link>
        <Link href="/signup">Créer mon compte</Link>
      </nav>
    </div>
  );
}
