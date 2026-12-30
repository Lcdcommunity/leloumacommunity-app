// web/components/guide/GuidePlayer.tsx
//
// v1.0 — 🆕 NOUVEAU : lecteur du guide animé. Téléphone simulé, doigt qui montre, clavier, consigne en
//   gros, voix (celle du téléphone, Web Speech), lecture lente, retour en arrière, chapitres.
//   `?capture=1` = mode « vidéo » (sans boutons, temps piloté par window.__guide.seek).
//
'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import type { GuideContent } from '../../content/guide';
import { CHAPTERS, buildSteps, compile, stateAt } from './scenario';
import { KeyboardView, ScreenBody, SheetView } from './PhoneScreens';
import s from './guide.module.css';

const W = 280;
const H = 580;
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3));

/** Espaces insécables du français : un « ou un : ne se retrouve jamais seul en début de ligne. */
const typo = (text: string) => text.replace(/« /g, '«\u00a0').replace(/ ([»:?!])/g, '\u00a0$1');

interface Anim { key: string; from: number; fromY: number; x: number; y: number; at: number }

export default function GuidePlayer({ content, fontClass }: { content: GuideContent; fontClass: string }) {
  const steps = useMemo(() => compile(buildSteps(content)), [content]);
  const starts = useMemo(() => steps.map((_, i) => steps.slice(0, i).reduce((a, x) => a + x.dur, 0)), [steps]);
  const total = starts[starts.length - 1] + steps[steps.length - 1].dur;

  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [voice, setVoice] = useState(true);
  const [slow, setSlow] = useState(false);
  const [capture, setCapture] = useState(false);
  const [scale, setScale] = useState(1);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [copied, setCopied] = useState(false);

  let index = 0;
  while (index < steps.length - 1 && time >= starts[index + 1]) index += 1;
  const step = steps[index];
  const local = time - starts[index];
  const { state, target, tapAge } = stateAt(step, local);
  const finished = time >= total - 1;

  const stage = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const finger = useRef<HTMLDivElement>(null);
  const scroll = useRef<Anim>({ key: '', from: 0, fromY: 0, x: 0, y: 0, at: 0 });
  const hand = useRef<Anim>({ key: '', from: 140, fromY: 520, x: 140, y: 520, at: 0 });
  const fade = useRef({ screen: '', at: 0 });

  // Le téléphone est dessiné en 280×580 puis mis à l'échelle de la place disponible.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const fit = () => setScale(Math.min(el.clientWidth / (W + 20), el.clientHeight / (H + 20), 1.25));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [capture]);

  // Mode vidéo : le script d'export avance le temps image par image.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('capture') !== '1') return;
    queueMicrotask(() => { setCapture(true); setStarted(true); });
    (window as unknown as { __guide?: unknown }).__guide = {
      total,
      starts,
      seek: (ms: number) => flushSync(() => setTime(ms)),
    };
  }, [total, starts]);

  // Position du défilement et du doigt (écrites directement dans la page, sans nouveau rendu).
  useLayoutEffect(() => {
    const scr = screen.current, vp = viewport.current, bd = body.current, fg = finger.current;
    if (!scr || !vp || !bd || !fg) return;
    const k = scr.getBoundingClientRect().width / W || 1;
    const find = target ? (scr.querySelector(`[data-tap="${target}"]`) as HTMLElement | null) : null;

    if (fade.current.screen !== state.screen) {
      fade.current = { screen: state.screen, at: time };
      scroll.current = { key: '', from: 0, fromY: 0, x: 0, y: 0, at: time };
    }
    const since = time - fade.current.at;
    bd.style.opacity = String(since < 0 ? 1 : 0.25 + 0.75 * ease(since / 320));

    let goal = scroll.current.y;
    if (find && bd.contains(find)) {
      const top = (find.getBoundingClientRect().top - bd.getBoundingClientRect().top) / k;
      const max = Math.max(0, bd.offsetHeight - vp.clientHeight);
      goal = Math.min(max, Math.max(0, top - vp.clientHeight * 0.46));
    } else {
      goal = Math.min(goal, Math.max(0, bd.offsetHeight - vp.clientHeight));
    }
    const sc = scroll.current;
    const current = () => {
      const p = time < sc.at ? 1 : ease((time - sc.at) / 520);
      return sc.from + (sc.y - sc.from) * p;
    };
    if (Math.abs(goal - sc.y) > 1) {
      sc.from = current();
      sc.y = goal;
      sc.at = time;
    }
    bd.style.transform = `translateY(${-current()}px)`;

    const h = hand.current;
    if (find) {
      const r = find.getBoundingClientRect();
      const base = scr.getBoundingClientRect();
      const x = (r.left - base.left) / k + (r.width / k) * 0.62;
      const y = (r.top - base.top) / k + (r.height / k) * 0.55;
      if (h.key !== target) {
        h.from = h.x;
        h.fromY = h.y;
        h.key = target!;
        h.at = time;
      }
      const p = time < h.at ? 1 : ease((time - h.at) / 560);
      h.x = h.from + (x - h.from) * p;
      h.y = h.fromY + (y - h.fromY) * p;
    }
    const pressing = tapAge !== null && tapAge < 420;
    // Le bouton touché a disparu (changement d'écran) : on retire le doigt.
    const hidden = !target || (!find && !pressing) || state.screen === 'intro' || state.screen === 'end' || state.screen === 'signupDone' || state.screen === 'mailOk' || state.screen === 'waiting';
    fg.style.opacity = hidden ? '0' : '1';
    fg.style.transform = `translate(${h.x}px, ${h.y}px)`;
    const ripple = fg.firstElementChild as HTMLElement;
    const hnd = fg.lastElementChild as HTMLElement;
    ripple.style.opacity = pressing ? String(0.85 * (1 - tapAge! / 420)) : '0';
    ripple.style.transform = `scale(${pressing ? 0.4 + (tapAge! / 420) * 1.3 : 0.4})`;
    hnd.style.transform = `scale(${pressing && tapAge! < 200 ? 0.82 : 1})`;
  });

  const say = useCallback((text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR';
    u.rate = slow ? 0.82 : 0.96;
    window.speechSynthesis.speak(u);
  }, [slow]);

  // La voix lit la consigne de chaque étape.
  useEffect(() => {
    if (!playing || !voice || capture) return;
    say(step.say ?? step.text);
    return () => window.speechSynthesis?.cancel();
  }, [index, playing, voice, capture, say, step]);

  useEffect(() => {
    if (!playing || capture) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(100, now - last) * (slow ? 0.7 : 1);
      last = now;
      setTime((t) => {
        let i = 0;
        while (i < steps.length - 1 && t >= starts[i + 1]) i += 1;
        const end = starts[i] + steps[i].dur;
        // On attend la fin de la phrase avant de passer à l'étape suivante.
        if (t + dt >= end && voice && window.speechSynthesis?.speaking) return end - 1;
        return Math.min(total - 1, t + dt);
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, slow, voice, capture, steps, starts, total]);

  useEffect(() => {
    if (finished && playing) queueMicrotask(() => setPlaying(false));
  }, [finished, playing]);

  // La vidéo est chargée d'avance : le partage doit partir directement du toucher.
  useEffect(() => {
    if (capture || !content.video) return;
    let off = false;
    fetch(content.video)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('absente'))))
      .then((b) => { if (!off) setVideoFile(new File([b], 'guide-creer-son-compte.mp4', { type: 'video/mp4' })); })
      .catch(() => undefined);
    return () => { off = true; };
  }, [content.video, capture]);

  const goTo = (i: number) => {
    const n = Math.max(0, Math.min(steps.length - 1, i));
    setStarted(true);
    setTime(starts[n]);
    setPlaying(true);
  };
  const begin = (withVoice: boolean) => {
    setVoice(withVoice);
    setStarted(true);
    setPlaying(true);
    // iPhone : la voix doit démarrer directement depuis le toucher.
    if (withVoice) say(steps[0].text);
  };
  const toggle = () => {
    setStarted(true);
    if (finished) return goTo(0);
    setPlaying((p) => !p);
  };

  const share = async () => {
    const url = `${window.location.origin}/guide`;
    try {
      if (videoFile && navigator.canShare?.({ files: [videoFile] })) {
        await navigator.share({ files: [videoFile], text: `Comment créer son compte ${content.shortName} : ${url}` });
      } else if (navigator.share) {
        await navigator.share({ title: `Guide ${content.shortName}`, url });
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch {
      /* partage annulé */
    }
  };

  const chapter = step.chapter;
  return (
    <div className={`${s.root} ${fontClass} ${capture ? s.capture : ''}`} data-vitrine>
      <div className={s.player}>
        <header className={s.head}>
          {!capture && (
            <Link href="/" className={s.home2} aria-label="Retour à l’accueil">
              ←
            </Link>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={content.logo} alt="" />
          <h1>Créer mon compte, pas à pas</h1>
        </header>

        <nav className={s.chapters} aria-label="Parties du guide">
          {CHAPTERS.map((label, i) => (
            <button
              key={label}
              type="button"
              className={i === chapter ? s.on : i < chapter ? s.past : ''}
              onClick={() => goTo(steps.findIndex((x) => x.chapter === i))}
            >
              <b>{i + 1}</b>
              {label}
            </button>
          ))}
        </nav>

        <p className={s.caption} aria-live={voice ? 'off' : 'polite'}>
          {typo(step.text)}
        </p>

        <div className={s.stage} ref={stage}>
          <div className={s.phoneBox} style={{ width: (W + 20) * scale, height: (H + 20) * scale }}>
            <div className={s.phone} style={{ transform: `scale(${scale})` }} aria-hidden="true">
              <div className={s.screen} ref={screen}>
                <div className={s.status}>
                  <span>09:41</span>
                  <em>Exemple</em>
                  <span>▮▮▮ 🔋</span>
                </div>
                {!['intro', 'end', 'mail', 'mailOpen', 'waiting'].includes(state.screen) && (
                  <div className={s.url}>🔒 {content.site}</div>
                )}
                <div className={s.viewport} ref={viewport}>
                  <div ref={body}>
                    <ScreenBody c={content} st={state} />
                  </div>
                </div>
                {state.kb && <KeyboardView st={state} />}
                {!state.kb && (state.screen === 'dashboard' || state.screen === 'profile') && (
                  <div className={s.tabs}>
                    <span className={state.screen === 'dashboard' ? s.tabOn : ''}>🏠<br />Accueil</span>
                    <span>💳<br />Dépôt</span>
                    <span>💡<br />Proposer</span>
                    <span className={state.screen === 'profile' ? s.tabOn : ''}>👤<br />Profil</span>
                  </div>
                )}
                <SheetView c={content} st={state} />
                <div className={s.finger} ref={finger}>
                  <i />
                  <span>👆</span>
                </div>
              </div>
            </div>
          </div>
          {!started && !capture && (
            <div className={s.start}>
              <button type="button" onClick={() => begin(true)}>
                ▶ Commencer avec la voix
              </button>
              <button type="button" onClick={() => begin(false)}>
                Commencer sans le son
              </button>
            </div>
          )}
        </div>

        <div className={s.progress} aria-hidden="true">
          <i style={{ width: `${(time / total) * 100}%` }} />
        </div>
        {!capture && (
          <div className={s.controls}>
            <button type="button" onClick={() => setVoice((v) => !v)} aria-pressed={voice}>
              <b>{voice ? '🔊' : '🔇'}</b>Voix
            </button>
            <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0}>
              <b>⏮</b>Avant
            </button>
            <button type="button" className={s.main} onClick={toggle}>
              <b>{finished ? '↻' : playing ? '⏸' : '▶'}</b>
              {finished ? 'Revoir' : playing ? 'Pause' : 'Lecture'}
            </button>
            <button type="button" onClick={() => goTo(index + 1)} disabled={index === steps.length - 1}>
              <b>⏭</b>Après
            </button>
            <button type="button" onClick={() => setSlow((v) => !v)} aria-pressed={slow}>
              <b>🐢</b>{slow ? 'Lent ✓' : 'Lent'}
            </button>
          </div>
        )}
        {capture && <div className={s.watermark}>{content.site}</div>}
      </div>

      {!capture && (
        <section className={s.after}>
          <h2>À vous maintenant</h2>
          <div className={s.actions}>
            <Link href="/signup" className={s.primary}>
              Créer mon compte
            </Link>
            <Link href="/login">J’ai déjà un compte</Link>
            <button type="button" onClick={share}>
              {copied ? 'Lien copié ✓' : videoFile ? 'Envoyer la vidéo (WhatsApp)' : 'Partager ce guide'}
            </button>
            {videoFile && content.video && (
              <a href={content.video} download="guide-creer-son-compte.mp4">
                Télécharger la vidéo
              </a>
            )}
          </div>
          <h2>En bref</h2>
          <ol className={s.summary}>
            <li><strong>Créer le compte</strong>« Créer mon compte », puis répondre aux 8 questions.</li>
            <li><strong>Activer</strong>Vérifier son e-mail (si on en a un), puis attendre la validation du responsable.</li>
            <li><strong>Se connecter</strong>Son numéro ou son e-mail, et son mot de passe.</li>
            <li><strong>Remplir son profil</strong>Photo, naissance, commune d’origine, métier, ville, puis « Enregistrer ».</li>
          </ol>
          <p>Mot de passe oublié ? Touchez « Mot de passe oublié ? » sur la page de connexion, ou demandez à un responsable.</p>
        </section>
      )}
    </div>
  );
}
