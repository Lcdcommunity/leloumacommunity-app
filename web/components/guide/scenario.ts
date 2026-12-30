// web/components/guide/scenario.ts
//
// v1.0 — 🆕 NOUVEAU : le déroulé du guide (logique pure, sans React). Chaque étape = une consigne + des
//   gestes (toucher, écrire). `compile()` transforme le déroulé en une ligne du temps : l'écran à
//   l'instant t se calcule à partir de t seul, ce qui permet lecture, pause, retour et export vidéo.
//   Les libellés reprennent ceux des vrais écrans (signup, login, member/profile).
//
import type { GuideContent } from '../../content/guide';

export type ScreenId =
  | 'intro' | 'home' | 'signup' | 'signupDone' | 'mail' | 'mailOpen' | 'mailOk'
  | 'waiting' | 'login' | 'dashboard' | 'profile' | 'end';

export type FieldId =
  | 'firstName' | 'lastName' | 'email' | 'phone' | 'password' | 'loginId' | 'loginPwd'
  | 'birthDate' | 'placeOfBirth' | 'city';

export type Keyboard = 'abc' | 'num' | 'mail';

export interface ScreenState {
  screen: ScreenId;
  q: number;
  values: Partial<Record<FieldId, string>>;
  antenna: string;
  country: string;
  countryOfBirth: string;
  originCommune: string;
  profession: string;
  terms: boolean;
  approved: boolean;
  photo: boolean;
  saved: boolean;
  sheet: null | 'antenna' | 'country' | 'countryOfBirth' | 'originCommune' | 'profession' | 'photo' | 'gallery';
  focus: FieldId | null;
  kb: Keyboard | null;
  key: string;
}

export const INITIAL: ScreenState = {
  screen: 'intro', q: 1, values: {}, antenna: '', country: '', countryOfBirth: '', originCommune: '',
  profession: '', terms: false, approved: false, photo: false, saved: false, sheet: null, focus: null, kb: null, key: '',
};

type Act =
  | { tap: string; set?: Partial<ScreenState> }
  | { write: FieldId; text: string; kb: Keyboard; raw?: string }
  | { wait: number; set?: Partial<ScreenState> };

export interface Step {
  chapter: number;
  text: string;
  /** Texte lu à voix haute quand il diffère du texte affiché. */
  say?: string;
  set?: Partial<ScreenState>;
  acts?: Act[];
}

export const CHAPTERS = ['Inscription', 'Activer', 'Connexion', 'Mon profil'];

export function buildSteps(c: GuideContent): Step[] {
  const p = c.persona;
  const phone = `${p.dial} ${p.phone}`;
  return [
    {
      chapter: 0, set: { screen: 'intro' },
      text: `Voici ${p.firstName}. Elle va créer son compte, puis remplir son profil. Regardez bien, et écrivez VOS informations à vous.`,
    },
    {
      chapter: 0, set: { screen: 'home' },
      text: `Sur votre téléphone, ouvrez Internet et allez sur ${c.site}. Puis touchez « Créer mon compte ».`,
      acts: [{ tap: 'create', set: { screen: 'signup', q: 1 } }],
    },
    {
      chapter: 0,
      text: 'Question 1 : votre prénom. Touchez la case, écrivez, puis touchez « Continuer ».',
      acts: [{ write: 'firstName', text: p.firstName, kb: 'abc' }, { tap: 'next', set: { q: 2, focus: null, kb: null } }],
    },
    {
      chapter: 0,
      text: 'Question 2 : votre nom de famille.',
      acts: [{ write: 'lastName', text: p.lastName, kb: 'abc' }, { tap: 'next', set: { q: 3, focus: null, kb: null } }],
    },
    {
      chapter: 0,
      text: 'Question 3 : choisissez l’antenne la plus proche de chez vous. Si vous hésitez, demandez à un responsable.',
      acts: [
        { tap: 'antenna', set: { sheet: 'antenna' } },
        { tap: `opt-${p.antenna}`, set: { antenna: p.antenna, sheet: null } },
        { tap: 'next', set: { q: 4 } },
      ],
    },
    {
      chapter: 0,
      text: 'Question 4 : le pays où vous habitez aujourd’hui.',
      acts: [
        { tap: 'country', set: { sheet: 'country' } },
        { tap: `opt-${p.country}`, set: { country: p.country, sheet: null, values: { phone: `${p.dial} ` } } },
        { tap: 'next', set: { q: 5 } },
      ],
    },
    {
      chapter: 0,
      text: 'Question 5 : votre adresse e-mail. Pas d’e-mail ? Touchez « Je n’ai pas d’e-mail » : votre numéro suffit.',
      acts: [{ write: 'email', text: p.email, kb: 'mail' }, { tap: 'next', set: { q: 6, focus: null, kb: null } }],
    },
    {
      chapter: 0,
      text: `Question 6 : votre téléphone. Le ${p.dial} est déjà écrit. Ajoutez seulement la suite de votre numéro.`,
      acts: [{ write: 'phone', text: phone, raw: `${p.dial} `, kb: 'num' }, { tap: 'next', set: { q: 7, focus: null, kb: null } }],
    },
    {
      chapter: 0,
      text: 'Question 7 : inventez un mot de passe d’au moins 8 lettres et chiffres. Notez-le et ne le donnez à personne.',
      acts: [{ write: 'password', text: '••••••••••', kb: 'abc' }, { tap: 'next', set: { q: 8, focus: null, kb: null } }],
    },
    {
      chapter: 0,
      text: 'Question 8 : cochez la petite case, puis touchez « Créer mon compte ».',
      acts: [{ tap: 'terms', set: { terms: true } }, { tap: 'submit', set: { screen: 'signupDone' } }],
    },
    {
      chapter: 0,
      text: 'Bravo, votre inscription est enregistrée ! Il reste à l’activer.',
      acts: [{ wait: 1500 }],
    },
    {
      chapter: 1, set: { screen: 'mail' },
      text: 'Ouvrez votre boîte e-mail et touchez le message « Vérifiez votre adresse email ». Regardez aussi dans les « Spams ».',
      acts: [{ tap: 'mailrow', set: { screen: 'mailOpen' } }],
    },
    {
      chapter: 1,
      text: 'Touchez le bouton « Vérifier mon email ».',
      acts: [{ tap: 'verify', set: { screen: 'mailOk' } }],
    },
    {
      chapter: 1, set: { screen: 'waiting' },
      text: 'Maintenant, patientez : un responsable de votre antenne doit valider votre compte. Sans e-mail, c’est la seule étape à attendre.',
      acts: [{ wait: 2800, set: { approved: true } }],
    },
    {
      chapter: 2, set: { screen: 'login', values: { loginId: '', loginPwd: '' } },
      text: 'Compte validé ! Retournez sur le site et touchez « Se connecter ». Écrivez votre numéro (ou votre e-mail).',
      acts: [{ write: 'loginId', text: phone, kb: 'num' }],
    },
    {
      chapter: 2,
      text: 'Écrivez votre mot de passe, puis touchez « Accéder à mon espace ».',
      acts: [{ write: 'loginPwd', text: '••••••••••', kb: 'abc' }, { tap: 'login', set: { screen: 'dashboard', focus: null, kb: null } }],
    },
    {
      chapter: 3,
      text: 'Vous êtes chez vous ! Touchez « Compléter mon profil ». Vous le trouverez aussi avec le bouton « Profil » en bas.',
      acts: [{ tap: 'complete', set: { screen: 'profile' } }],
    },
    {
      chapter: 3,
      text: 'D’abord la photo : touchez le petit appareil photo jaune.',
      acts: [{ tap: 'camera', set: { sheet: 'photo' } }],
    },
    {
      chapter: 3,
      text: 'Choisissez une photo où l’on voit bien votre visage.',
      acts: [{ tap: 'library', set: { sheet: 'gallery' } }, { tap: 'pick', set: { sheet: null, photo: true } }],
    },
    {
      chapter: 3,
      text: 'Votre date de naissance : tapez seulement les chiffres, les barres « / » s’ajoutent toutes seules.',
      say: 'Votre date de naissance : tapez seulement les chiffres, les barres s’ajoutent toutes seules.',
      acts: [{ write: 'birthDate', text: p.birthDate, kb: 'num' }, { wait: 500, set: { focus: null, kb: null } }],
    },
    {
      chapter: 3,
      text: 'Le lieu et le pays où vous êtes né(e).',
      acts: [
        { write: 'placeOfBirth', text: p.placeOfBirth, kb: 'abc' },
        { tap: 'countryOfBirth', set: { sheet: 'countryOfBirth', focus: null, kb: null } },
        { tap: `opt-${p.countryOfBirth}`, set: { countryOfBirth: p.countryOfBirth, sheet: null } },
      ],
    },
    {
      chapter: 3,
      text: `Votre commune d’origine. Pour ${p.firstName}, c’est ${p.originCommune}.`,
      acts: [
        { tap: 'originCommune', set: { sheet: 'originCommune' } },
        { tap: `opt-${p.originCommune}`, set: { originCommune: p.originCommune, sheet: null } },
      ],
    },
    {
      chapter: 3,
      text: 'Votre métier ou votre situation.',
      acts: [
        { tap: 'profession', set: { sheet: 'profession' } },
        { tap: `opt-${p.profession}`, set: { profession: p.profession, sheet: null } },
      ],
    },
    {
      chapter: 3,
      text: 'La ville où vous habitez.',
      acts: [{ write: 'city', text: p.city, kb: 'abc' }, { wait: 500, set: { focus: null, kb: null } }],
    },
    {
      chapter: 3,
      text: 'Important : touchez « Enregistrer », sinon rien n’est gardé.',
      acts: [{ tap: 'save', set: { saved: true } }],
    },
    {
      chapter: 3,
      text: 'Votre profil est complet ! Pour débloquer votre carte de membre, réglez votre cotisation avec « Régulariser ma cotisation ».',
      acts: [{ tap: 'pay' }],
    },
    {
      chapter: 3, set: { screen: 'end' },
      text: `C’est fini ! À vous maintenant : allez sur ${c.site}. Et aidez un parent ou un ami à faire pareil.`,
    },
  ];
}

export interface Event {
  at: number;
  target?: string;
  tap?: boolean;
  set?: Partial<ScreenState>;
}

export interface CompiledStep extends Step {
  base: ScreenState;
  events: Event[];
  dur: number;
}

const merge = (s: ScreenState, patch: Partial<ScreenState>): ScreenState => ({
  ...s, ...patch, values: { ...s.values, ...(patch.values ?? {}) },
});

export function stateAt(step: CompiledStep, t: number): { state: ScreenState; target: string | null; tapAge: number | null; targetAge: number } {
  let state = step.base;
  let target: string | null = null;
  let targetAt = 0;
  let tapAt: number | null = null;
  for (const e of step.events) {
    if (e.at > t) break;
    if (e.set) state = merge(state, e.set);
    if (e.target) { target = e.target; targetAt = e.at; }
    if (e.tap) tapAt = e.at;
  }
  const tapAge = tapAt === null ? null : t - tapAt;
  return { state, target, tapAge, targetAge: t - targetAt };
}

export function compile(steps: Step[]): CompiledStep[] {
  let carry = INITIAL;
  return steps.map((step) => {
    const base = merge(carry, { ...(step.set ?? {}), key: '' });
    const events: Event[] = [];
    const reading = 2200 + step.text.length * 62;
    // D'abord lire la consigne, puis voir le geste : on calcule la durée des gestes pour les placer à la fin.
    const busy = (step.acts ?? []).reduce((total, act) => {
      if ('tap' in act) return total + 1580;
      if ('write' in act) return total + 1750 + Array.from(act.text).length * 170;
      return total + act.wait;
    }, 0);
    let t = Math.max(900, reading - busy - 700);
    for (const act of step.acts ?? []) {
      if ('write' in act) {
        events.push({ at: t, target: `f-${act.write}` });
        t += 650;
        const prefix = act.raw ?? '';
        events.push({ at: t, tap: true, set: { focus: act.write, kb: act.kb, key: '', values: { [act.write]: prefix } } });
        t += 500;
        const chars = Array.from(act.text).slice(Array.from(prefix).length);
        const speed = act.kb === 'num' ? 210 : act.text.startsWith('•') ? 110 : 160;
        let typed = prefix;
        for (const ch of chars) {
          typed += ch;
          // La date : on tape des chiffres, le « / » apparaît tout seul (comme dans le vrai écran).
          if (act.write === 'birthDate' && ch === '/') continue;
          const shown = act.write === 'birthDate' && (typed.length === 2 || typed.length === 5) ? `${typed}/` : typed;
          events.push({ at: t, set: { key: ch === '•' ? '' : ch, values: { [act.write]: shown } } });
          t += speed;
        }
        events.push({ at: t, set: { key: '' } });
        t += 600;
      } else if ('tap' in act) {
        events.push({ at: t, target: act.tap });
        t += 750;
        events.push({ at: t, tap: true });
        t += 280;
        if (act.set) events.push({ at: t, set: act.set });
        t += 550;
      } else {
        t += act.wait;
        if (act.set) events.push({ at: t, set: act.set });
      }
    }
    const dur = Math.max(reading, t + 1400);
    const compiled = { ...step, base, events, dur };
    carry = stateAt(compiled, Number.MAX_SAFE_INTEGER).state;
    return compiled;
  });
}
