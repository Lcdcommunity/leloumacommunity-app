// web/components/guide/PhoneScreens.tsx
//
// v1.0 — 🆕 NOUVEAU : les écrans dessinés dans le téléphone du guide (accueil, inscription, e-mail,
//   connexion, tableau de bord, profil). Aucune donnée réelle, aucun appel réseau : tout vient de
//   l'état du scénario. Les libellés reprennent ceux des vrais écrans : les modifier ensemble.
//   `data-tap` désigne les éléments que le doigt vient toucher.
//
/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from 'react';
import type { GuideContent } from '../../content/guide';
import type { FieldId, ScreenState } from './scenario';
import s from './guide.module.css';

export function Avatar({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#cfe6d6" />
      <path d="M8 64c2-14 12-20 24-20s22 6 24 20z" fill="#b4462b" />
      <ellipse cx="32" cy="31" rx="14" ry="16" fill="#8a5232" />
      <path d="M15 27c-2-15 8-23 18-23s19 8 16 22c-4-7-9-10-17-10s-13 4-17 11z" fill="#f2a93b" />
      <path d="M22 9c6 4 14 4 22 1-2-6-15-9-22-1z" fill="#d98c1f" />
      <circle cx="26" cy="31" r="1.8" fill="#22130b" />
      <circle cx="38" cy="31" r="1.8" fill="#22130b" />
      <path d="M25 39c4 4 10 4 14 0" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <circle cx="18.5" cy="37" r="2" fill="#f2a93b" />
      <circle cx="45.5" cy="37" r="2" fill="#f2a93b" />
    </svg>
  );
}

function Field({ id, label, st, placeholder, tag }: { id: FieldId; label?: string; st: ScreenState; placeholder?: string; tag?: string }) {
  const value = st.values[id] ?? '';
  const focus = st.focus === id;
  return (
    <div className={s.field}>
      {label && (
        <span className={s.label}>
          {label}
          {tag && <em>{tag}</em>}
        </span>
      )}
      <div className={`${s.input} ${focus ? s.focus : ''}`} data-tap={`f-${id}`}>
        {value ? <span>{value}</span> : !focus && <span className={s.placeholder}>{placeholder}</span>}
        {focus && <i className={s.caret} />}
      </div>
    </div>
  );
}

function Select({ id, label, value, placeholder }: { id: string; label?: string; value: string; placeholder: string }) {
  return (
    <div className={s.field}>
      {label && <span className={s.label}>{label}</span>}
      <div className={s.input} data-tap={id}>
        {value ? <span>{value}</span> : <span className={s.placeholder}>{placeholder}</span>}
        <b className={s.chevron}>▾</b>
      </div>
    </div>
  );
}

const QUESTIONS = [
  'Comment vous appelez-vous ?',
  'Quel est votre nom de famille ?',
  'À quelle antenne voulez-vous vous inscrire ?',
  'Dans quel pays habitez-vous actuellement ?',
  'Avez-vous une adresse e-mail ?',
  'Quel est votre numéro de téléphone ?',
  'Choisissez un mot de passe',
  'Dernière étape !',
];

function Signup({ c, st }: { c: GuideContent; st: ScreenState }) {
  return (
    <div className={s.pad}>
      <div className={s.card}>
        <div className={s.center}>
          <img src={c.logo} alt="" className={s.miniLogo} />
          <strong className={s.title}>Rejoindre {c.shortName}</strong>
        </div>
        <div className={s.bar}>
          <i style={{ width: `${(st.q / 8) * 100}%` }} />
        </div>
        <div className={s.step}>Question {st.q} sur 8</div>
        <strong className={s.question}>{QUESTIONS[st.q - 1]}</strong>
        {st.q === 1 && <Field id="firstName" st={st} placeholder="Ex : Mamadou" />}
        {st.q === 2 && <Field id="lastName" st={st} placeholder="Ex : Diallo" />}
        {st.q === 3 && <Select id="antenna" value={st.antenna} placeholder="Sélectionnez une antenne" />}
        {st.q === 4 && <Select id="country" value={st.country} placeholder="Sélectionnez votre pays..." />}
        {st.q === 5 && (
          <>
            <Field id="email" st={st} placeholder="vous@exemple.com" />
            <div className={s.noMail}>📱 Je n’ai pas d’e-mail</div>
          </>
        )}
        {st.q === 6 && <Field id="phone" st={st} placeholder="Entrez le numéro" />}
        {st.q === 7 && <Field id="password" st={st} placeholder="8 caractères minimum" />}
        {st.q === 8 && (
          <div className={s.terms} data-tap="terms">
            <b className={st.terms ? s.checked : ''}>{st.terms ? '✓' : ''}</b>
            <span>
              J’ai lu et j’accepte les <u>Mentions Légales</u> et la <u>Politique de Confidentialité</u>.
            </span>
          </div>
        )}
        <div className={s.row}>
          {st.q > 1 && <span className={s.back}>← Retour</span>}
          {st.q < 8 ? (
            <span className={s.go} data-tap="next">
              Continuer →
            </span>
          ) : (
            <span className={`${s.go} ${st.terms ? '' : s.dim}`} data-tap="submit">
              Créer mon compte
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function missingItems(st: ScreenState): string[] {
  return [
    !st.photo && 'Photo de profil',
    (st.values.birthDate ?? '').length !== 10 && 'Date de naissance',
    !st.originCommune && 'Commune d’origine',
    !st.values.city && 'Ville de résidence',
    !st.profession && 'Profession ou poste',
  ].filter((x): x is string => Boolean(x));
}

const percent = (st: ScreenState) => Math.round(((6 - missingItems(st).length) / 6) * 100);

function Dashboard({ st }: { st: ScreenState }) {
  return (
    <div className={s.pad}>
      <strong className={s.hello}>Bonjour {st.values.firstName} 👋</strong>
      <div className={s.banner}>
        <div className={s.ring} style={{ background: `conic-gradient(#ffd25a ${percent(st)}%, rgba(255,255,255,.22) 0)` }}>
          <span>{percent(st)}%</span>
        </div>
        <strong>Complétez votre profil</strong>
        <p>Il manque {missingItems(st).length} informations pour que votre carte de membre soit bien remplie.</p>
        <div className={s.chips}>
          {missingItems(st).map((m) => (
            <span key={m}>{m}</span>
          ))}
        </div>
        <div className={s.cta} data-tap="complete">
          Compléter mon profil →
        </div>
      </div>
      <div className={s.ghostCard} />
      <div className={s.ghostCard} />
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={s.card}>
      <strong className={s.section}>{title}</strong>
      {children}
    </div>
  );
}

function Profile({ c, st }: { c: GuideContent; st: ScreenState }) {
  const missing = missingItems(st);
  return (
    <div className={s.pad}>
      <div className={s.hero}>
        <div className={s.avatar}>
          {st.photo ? <Avatar size={62} /> : <span>{`${st.values.firstName?.[0] ?? ''}${st.values.lastName?.[0] ?? ''}`}</span>}
          <b data-tap="camera" className={st.photo ? '' : s.pulse}>
            📷
          </b>
        </div>
        <div>
          <small>MEMBRE OFFICIEL</small>
          <strong>
            {st.values.firstName} {st.values.lastName}
          </strong>
        </div>
      </div>
      <div className={`${s.card} ${s.progressCard} ${missing.length ? '' : s.done}`}>
        <div className={s.between}>
          <strong>{missing.length ? 'Complétez votre profil' : '🎉 Profil complet'}</strong>
          <b>{percent(st)}%</b>
        </div>
        <div className={s.bar}>
          <i style={{ width: `${percent(st)}%` }} />
        </div>
        <p>{missing.length ? `Il manque ${missing.length} information${missing.length > 1 ? 's' : ''}.` : 'Votre carte de membre est bien remplie. Merci !'}</p>
      </div>
      <div className={`${s.card} ${s.locked}`}>
        <strong>🔒 Carte verrouillée</strong>
        <p>Réglez votre adhésion annuelle pour débloquer votre carte membre.</p>
        <span data-tap="pay">Régulariser ma cotisation</span>
      </div>
      <Panel title="Identité & Contact">
        <Field id="firstName" label="Prénom" st={st} />
        <Field id="lastName" label="Nom" st={st} />
        <Field id="phone" label="Téléphone" st={st} />
        <Field id="email" label="Email (fixe)" st={st} />
      </Panel>
      <Panel title="Naissance & Origine">
        <Field id="birthDate" label="Date (JJ/MM/AAAA)" st={st} placeholder="01/01/1990" />
        <Field id="placeOfBirth" label="Lieu de naissance" st={st} />
        <Select id="countryOfBirth" label="Pays de naissance" value={st.countryOfBirth} placeholder="Sélectionnez un pays..." />
        <Select id="originCommune" label="Commune d’origine" value={st.originCommune} placeholder="Sélectionnez une commune..." />
      </Panel>
      <Panel title="Poste & Profession">
        <Select id="profession" label="Profession / Situation" value={st.profession} placeholder="Sélectionnez une profession…" />
      </Panel>
      <Panel title="Adresse de résidence">
        <Field id="city" label="Ville" st={st} />
        <Select id="residence" label="Pays" value={st.country} placeholder="Sélectionnez un pays..." />
      </Panel>
      <div className={s.row}>
        {st.saved ? (
          <span className={s.go} data-tap="save">
            Modifier mes informations
          </span>
        ) : (
          <>
            <span className={s.back}>Annuler</span>
            <span className={s.go} data-tap="save">
              ✓ Enregistrer
            </span>
          </>
        )}
      </div>
      {st.saved && <div className={s.flash}>Profil mis à jour avec succès.</div>}
      <span className={s.srOnly}>{c.shortName}</span>
    </div>
  );
}

export function ScreenBody({ c, st }: { c: GuideContent; st: ScreenState }) {
  const p = c.persona;
  switch (st.screen) {
    case 'intro':
      return (
        <div className={`${s.pad} ${s.center} ${s.intro}`}>
          <div className={s.bigAvatar}>
            <Avatar size={120} />
          </div>
          <strong className={s.title}>
            {p.firstName} {p.lastName}
          </strong>
          <ul className={s.idList}>
            <li>🎂 Née le {p.birthDate} à {p.placeOfBirth}</li>
            <li>🌳 Commune d’origine : {p.originCommune}</li>
            <li>📱 {p.dial} {p.phone}</li>
            <li>✉️ {p.email}</li>
          </ul>
          <span className={s.note}>Personnage d’exemple</span>
        </div>
      );
    case 'home':
      return (
        <div className={s.home}>
          <div className={s.homeHead}>
            <img src={c.logo} alt="" />
            <strong>{c.associationName}</strong>
          </div>
          <img src={c.homePhoto} alt="" className={s.homePhoto} />
          <div className={s.homeText}>
            <strong>{c.homeTitle}</strong>
          </div>
          <div className={s.dock}>
            <span>Se connecter</span>
            <span data-tap="create">Créer mon compte</span>
          </div>
        </div>
      );
    case 'signup':
      return <Signup c={c} st={st} />;
    case 'signupDone':
      return (
        <div className={s.pad}>
          <div className={`${s.card} ${s.center}`}>
            <div className={s.ok}>✓</div>
            <strong className={s.title}>Inscription enregistrée !</strong>
            <p>Vérifiez votre email pour activer votre compte, puis attendez la validation par l’administrateur de votre antenne.</p>
          </div>
        </div>
      );
    case 'mail':
      return (
        <div className={s.pad}>
          <strong className={s.title}>Boîte de réception</strong>
          <div className={`${s.mail} ${s.unread}`} data-tap="mailrow">
            <img src={c.logo} alt="" />
            <div>
              <strong>{c.shortName}</strong>
              <span>Vérifiez votre adresse email</span>
            </div>
          </div>
          <div className={s.mail}>
            <b />
            <div>
              <i />
              <i />
            </div>
          </div>
          <div className={s.mail}>
            <b />
            <div>
              <i />
              <i />
            </div>
          </div>
        </div>
      );
    case 'mailOpen':
      return (
        <div className={s.pad}>
          <div className={`${s.card} ${s.center}`}>
            <img src={c.logo} alt="" className={s.miniLogo} />
            <strong className={s.title}>Bienvenue chez {c.shortName} !</strong>
            <p>Pour activer votre accès, veuillez vérifier votre adresse email en cliquant sur le bouton ci-dessous :</p>
            <span className={s.mailBtn} data-tap="verify">
              Vérifier mon email
            </span>
          </div>
        </div>
      );
    case 'mailOk':
      return (
        <div className={s.pad}>
          <div className={`${s.card} ${s.center}`}>
            <div className={s.ok}>✓</div>
            <strong className={s.title}>E-mail vérifié</strong>
            <p>Votre compte est maintenant en attente de validation par l’administrateur de votre antenne.</p>
          </div>
        </div>
      );
    case 'waiting':
      return (
        <div className={`${s.pad} ${s.center} ${s.intro}`}>
          <div className={`${s.bigIcon} ${st.approved ? s.approved : ''}`}>{st.approved ? '✓' : '⏳'}</div>
          <strong className={s.title}>{st.approved ? 'Compte validé !' : 'Un responsable vérifie votre demande'}</strong>
          <p>{st.approved ? 'Vous pouvez maintenant vous connecter.' : 'Cela peut prendre un peu de temps.'}</p>
        </div>
      );
    case 'login':
      return (
        <div className={s.pad}>
          <div className={s.card}>
            <div className={s.center}>
              <img src={c.logo} alt="" className={s.miniLogo} />
              <strong className={s.title}>Espace sécurisé</strong>
            </div>
            <Field id="loginId" label="E-mail ou téléphone" st={st} placeholder="votre@email.com ou +224…" />
            <Field id="loginPwd" label="Mot de passe" st={st} placeholder="••••••••••" />
            <span className={s.forgot}>Mot de passe oublié ?</span>
            <div className={s.row}>
              <span className={s.go} data-tap="login">
                Accéder à mon espace
              </span>
            </div>
          </div>
        </div>
      );
    case 'dashboard':
      return <Dashboard st={st} />;
    case 'profile':
      return <Profile c={c} st={st} />;
    case 'end':
      return (
        <div className={`${s.pad} ${s.center} ${s.intro}`}>
          <div className={s.confetti} aria-hidden="true">
            {Array.from({ length: 18 }, (_, i) => (
              <i key={i} style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 62}%`, transform: `rotate(${i * 47}deg)` }} />
            ))}
          </div>
          <div className={s.bigIcon}>🎉</div>
          <strong className={s.title}>Bravo !</strong>
          <ul className={s.idList}>
            <li>✅ Compte créé</li>
            <li>✅ Compte activé</li>
            <li>✅ Connexion</li>
            <li>✅ Profil rempli</li>
          </ul>
          <span className={s.note}>{c.site}</span>
        </div>
      );
  }
}

const ROWS = ['azertyuiop', 'qsdfghjklm', 'wxcvbn'];

export function KeyboardView({ st }: { st: ScreenState }) {
  const key = st.key.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const cap = (k: string, wide = false) => (
    <b key={k} className={`${key === k ? s.pressed : ''} ${wide ? s.wide : ''}`}>
      {k === ' ' ? 'espace' : k}
    </b>
  );
  if (st.kb === 'num') {
    return (
      <div className={`${s.keyboard} ${s.numpad}`}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '0', '⌫'].map((k) => cap(k))}
      </div>
    );
  }
  return (
    <div className={s.keyboard}>
      {ROWS.map((row) => (
        <div key={row}>{Array.from(row).map((k) => cap(k))}</div>
      ))}
      <div>
        {st.kb === 'mail' && cap('@')}
        {cap(' ', true)}
        {st.kb === 'mail' && cap('.')}
        {cap('⌫')}
      </div>
    </div>
  );
}

export function SheetView({ c, st }: { c: GuideContent; st: ScreenState }) {
  const p = c.persona;
  if (!st.sheet) return null;
  if (st.sheet === 'photo') {
    return (
      <div className={s.sheet}>
        <div className={s.sheetBox}>
          <strong>Changer la photo</strong>
          <span data-tap="library">🖼️ Photothèque</span>
          <span>📷 Prendre une photo</span>
        </div>
      </div>
    );
  }
  if (st.sheet === 'gallery') {
    return (
      <div className={s.sheet}>
        <div className={s.sheetBox}>
          <strong>Vos photos</strong>
          <div className={s.gallery}>
            <span data-tap="pick">
              <Avatar size={74} />
            </span>
            <img src={c.homePhoto} alt="" />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      </div>
    );
  }
  const lists: Record<string, [string, string[]]> = {
    antenna: ['Antenne', p.antennas],
    country: ['Pays', ['France', p.country, 'Sénégal']],
    countryOfBirth: ['Pays de naissance', ['France', p.countryOfBirth, 'Sénégal']],
    originCommune: ['Commune d’origine', p.originCommunes],
    profession: ['Profession / Situation', p.professions],
  };
  const [title, options] = lists[st.sheet];
  return (
    <div className={s.sheet}>
      <div className={s.sheetBox}>
        <strong>{title}</strong>
        {options.map((o) => (
          <span key={o} data-tap={`opt-${o}`}>
            {o}
          </span>
        ))}
      </div>
    </div>
  );
}
