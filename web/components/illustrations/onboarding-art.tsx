// web/components/illustrations/onboarding-art.tsx
//
// v1.0 — 🎨 ILLUSTRATIONS HUMAINES ANIMÉES (thème clair) pour l'accueil et l'onboarding.
//   Fichier NEUF et isolé : 6 scènes (bienvenue, projets, cotisations, événements, actualités,
//   élections) + une scène « héros » pour la page d'accueil. SVG vectoriel pur (aucune image,
//   aucune dépendance), animé en CSS (préfixe `oa-`), recoloré avec les couleurs de
//   l'association (primary / secondary). Personnages génériques et diversifiés (teints,
//   coiffures, tenues) : aucune référence à un village ou à une ethnie en particulier.
//   Accessibilité : `aria-hidden` (décoratif) ; animations coupées si
//   `prefers-reduced-motion` ; aucune table, aucun texte en dur (donc rien à traduire).
//
'use client';

import type { ReactNode } from 'react';

export type OnboardingScene =
  | 'welcome'
  | 'projects'
  | 'contributions'
  | 'events'
  | 'news'
  | 'elections';

export interface ArtColors {
  primary: string;
  secondary: string;
}

/* ───────────────────────── Utilitaires couleur ───────────────────────── */

function parseHex(hex: string): [number, number, number] {
  const c = (hex || '').replace('#', '');
  const full = c.length === 3 ? c.split('').map((x) => x + x).join('') : c;
  const n = (i: number) => parseInt(full.substring(i, i + 2), 16);
  const r = n(0), g = n(2), b = n(4);
  return [Number.isFinite(r) ? r : 37, Number.isFinite(g) ? g : 99, Number.isFinite(b) ? b : 235];
}

/** Mélange `hex` avec du blanc : t = 0 → couleur d'origine, t = 1 → blanc. */
export function lighten(hex: string, t: number): string {
  const [r, g, b] = parseHex(hex);
  const f = (v: number) => Math.round(v + (255 - v) * t);
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

/** Mélange `hex` avec du noir : t = 0 → couleur d'origine, t = 1 → noir. */
export function darken(hex: string, t: number): string {
  const [r, g, b] = parseHex(hex);
  const f = (v: number) => Math.round(v * (1 - t));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

export function alpha(hex: string, a: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

const INK = '#1E293B';
const SKINS = ['#7B4B2A', '#A9683A', '#D9A066', '#F0C8A0', '#5A3622'];
const HAIRS = ['#1B1B1F', '#2B1D16', '#5B3A24', '#C9C9CF'];

/* ───────────────────────── Styles d'animation ───────────────────────── */

export function OnboardingArtStyles() {
  return (
    <style>{`
      .oa-svg { width: 100%; height: 100%; display: block; overflow: visible; }
      .oa-svg [class^="oa-"], .oa-svg [class*=" oa-"] { transform-box: fill-box; }
      .oa-bob   { animation: oaBob 3.4s ease-in-out infinite; transform-origin: 50% 100%; }
      .oa-bob2  { animation: oaBob 4.1s ease-in-out -1.2s infinite; transform-origin: 50% 100%; }
      .oa-jump  { animation: oaJump 1.5s cubic-bezier(.3,0,.4,1) infinite; transform-origin: 50% 100%; }
      .oa-float { animation: oaFloat 4.2s ease-in-out infinite; }
      .oa-float2{ animation: oaFloat 5.1s ease-in-out -2s infinite; }
      .oa-float3{ animation: oaFloat 3.6s ease-in-out -1s infinite; }
      .oa-wave  { animation: oaWave 1.3s ease-in-out infinite; }
      .oa-svg .oa-wave { transform-box: view-box; transform-origin: 0 0; }
      .oa-blink { animation: oaBlink 5s infinite; transform-origin: 50% 50%; }
      .oa-pop   { animation: oaPop 5.5s ease-in-out infinite; transform-origin: 50% 50%; }
      .oa-pulse { animation: oaPulse 2.4s ease-out infinite; transform-origin: 50% 50%; }
      .oa-pulse2{ animation: oaPulse 2.4s ease-out -1.2s infinite; transform-origin: 50% 50%; }
      .oa-spin  { animation: oaSpin 26s linear infinite; transform-origin: 50% 50%; }
      .oa-dash  { stroke-dasharray: 6 8; animation: oaDash 1.6s linear infinite; }
      .oa-drift { animation: oaDrift 14s ease-in-out infinite alternate; }
      .oa-swing { animation: oaSwing 3s ease-in-out infinite; transform-origin: 50% 0%; }
      .oa-ring  { animation: oaRing 2.2s ease-in-out infinite; transform-origin: 50% 8%; }
      .oa-grow  { animation: oaGrow 6s cubic-bezier(.3,.8,.3,1) infinite; transform-origin: 50% 100%; }
      .oa-leaf  { animation: oaLeaf 3.2s ease-in-out infinite; transform-origin: 50% 90%; }
      .oa-fall  { animation: oaFall 4.4s linear infinite; }
      .oa-fall2 { animation: oaFall 5.6s linear -2s infinite; }
      .oa-fall3 { animation: oaFall 3.8s linear -1s infinite; }
      .oa-draw  { stroke-dasharray: 60; stroke-dashoffset: 60; animation: oaDraw 4s ease-out infinite; }
      .oa-slide { animation: oaSlide 3.6s cubic-bezier(.5,0,.4,1) infinite; }
      .oa-bar   { transform-origin: 50% 100%; animation: oaBar 4.6s ease-in-out infinite; }
      .oa-bar2  { transform-origin: 50% 100%; animation: oaBar 4.6s ease-in-out -1.1s infinite; }
      .oa-bar3  { transform-origin: 50% 100%; animation: oaBar 4.6s ease-in-out -2.2s infinite; }
      .oa-fill  { transform-origin: 0% 50%; animation: oaFill 5s ease-in-out infinite; }
      .oa-rise  { animation: oaRise 3.4s ease-in infinite; }
      .oa-rise2 { animation: oaRise 3.4s ease-in -1.7s infinite; }
      .oa-ray   { animation: oaSpin 40s linear infinite; transform-origin: 50% 50%; }
      .oa-twinkle { animation: oaTwinkle 2.8s ease-in-out infinite; transform-origin: 50% 50%; }
      .oa-twinkle2{ animation: oaTwinkle 2.8s ease-in-out -1.4s infinite; transform-origin: 50% 50%; }

      @keyframes oaBob    { 0%,100% { transform: translateY(0) scaleY(1); } 50% { transform: translateY(-3px) scaleY(1.012); } }
      @keyframes oaJump   { 0%,100% { transform: translateY(0); } 40% { transform: translateY(-16px); } 55% { transform: translateY(-16px); } 80% { transform: translateY(0); } }
      @keyframes oaFloat  { 0%,100% { translate: 0 0; } 50% { translate: 0 -9px; } }
      @keyframes oaWave   { 0%,100% { transform: rotate(-8deg); } 50% { transform: rotate(18deg); } }
      @keyframes oaBlink  { 0%,92%,100% { transform: scaleY(1); } 95% { transform: scaleY(0.1); } }
      @keyframes oaPop    { 0%,100% { transform: scale(1); } 50% { transform: scale(1.08); } }
      @keyframes oaPulse  { 0% { transform: scale(.5); opacity: .7; } 100% { transform: scale(2.1); opacity: 0; } }
      @keyframes oaSpin   { to { transform: rotate(360deg); } }
      @keyframes oaDash   { to { stroke-dashoffset: -28; } }
      @keyframes oaDrift  { from { transform: translateX(-14px); } to { transform: translateX(18px); } }
      @keyframes oaSwing  { 0%,100% { transform: rotate(-5deg); } 50% { transform: rotate(5deg); } }
      @keyframes oaRing   { 0%,60%,100% { transform: rotate(0); } 10% { transform: rotate(14deg); } 20% { transform: rotate(-12deg); } 30% { transform: rotate(9deg); } 40% { transform: rotate(-6deg); } 50% { transform: rotate(3deg); } }
      @keyframes oaGrow   { 0% { transform: scale(0.15); } 35%,100% { transform: scale(1); } }
      @keyframes oaLeaf   { 0%,100% { transform: rotate(-3deg) scale(1); } 50% { transform: rotate(3deg) scale(1.04); } }
      @keyframes oaFall   { 0% { transform: translateY(-30px) rotate(0); opacity: 0; } 10% { opacity: 1; } 90% { opacity: 1; } 100% { transform: translateY(260px) rotate(300deg); opacity: 0; } }
      @keyframes oaDraw   { 0%,15% { stroke-dashoffset: 60; } 45%,100% { stroke-dashoffset: 0; } }
      @keyframes oaSlide  { 0% { transform: translateY(-34px); opacity: 0; } 18% { opacity: 1; } 62% { transform: translateY(14px); opacity: 1; } 78%,100% { transform: translateY(14px); opacity: 0; } }
      @keyframes oaBar    { 0%,100% { transform: scaleY(.55); } 50% { transform: scaleY(1); } }
      @keyframes oaFill   { 0% { transform: scaleX(.18); } 55%,100% { transform: scaleX(1); } }
      @keyframes oaRise   { 0% { transform: translateY(14px) scale(.8); opacity: 0; } 25% { opacity: 1; } 100% { transform: translateY(-38px) scale(1); opacity: 0; } }
      @keyframes oaTwinkle{ 0%,100% { transform: scale(.6); opacity: .35; } 50% { transform: scale(1.15); opacity: 1; } }

      @media (prefers-reduced-motion: reduce) {
        .oa-svg *, .oa-svg { animation: none !important; }
        .oa-draw { stroke-dashoffset: 0; }
      }
    `}</style>
  );
}

/* ───────────────────────── Personnage ───────────────────────── */

type HairStyle = 'short' | 'afro' | 'bun' | 'long' | 'wrap' | 'bald';
type Pose = 'down' | 'wave' | 'up' | 'point' | 'hold';

interface PersonProps {
  x: number;
  y: number; // position des pieds
  s?: number; // échelle
  skin: string;
  hair?: string;
  style?: HairStyle;
  shirt: string;
  pants?: string;
  pose?: Pose;
  accent?: string; // foulard / bandeau
  anim?: 'oa-bob' | 'oa-bob2' | 'oa-jump' | '';
  flip?: boolean;
  children?: ReactNode; // objet tenu (dessiné dans le repère du personnage)
}

function Hair({ style, hair }: { style: HairStyle; hair: string }) {
  switch (style) {
    case 'afro':
      return <circle cx="0" cy="-156" r="27" fill={hair} />;
    case 'long':
      return (
        <g fill={hair}>
          <path d="M-22,-150 C-26,-122 -22,-118 -14,-120 L-14,-150Z" />
          <path d="M22,-150 C26,-122 22,-118 14,-120 L14,-150Z" />
        </g>
      );
    case 'bun':
      return <circle cx="0" cy="-181" r="9" fill={hair} />;
    default:
      return null;
  }
}

function HairTop({ style, hair, accent }: { style: HairStyle; hair: string; accent: string }) {
  if (style === 'bald') return null;
  if (style === 'wrap') {
    return (
      <g>
        <path d="M-22,-152 C-24,-182 24,-182 22,-152 C14,-161 -14,-161 -22,-152Z" fill={accent} />
        <path d="M-22,-156 C-8,-150 10,-150 22,-158" stroke={darken(accent, 0.18)} strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="16" cy="-170" r="7" fill={accent} />
      </g>
    );
  }
  if (style === 'afro') {
    return <path d="M-19,-153 C-16,-166 16,-166 19,-153 C10,-158 -10,-158 -19,-153Z" fill={hair} />;
  }
  return <path d="M-21,-150 C-24,-179 24,-179 21,-150 C14,-161 -14,-161 -21,-150Z" fill={hair} />;
}

export function Person({
  x, y, s = 1, skin, hair = HAIRS[0], style = 'short', shirt, pants = INK, pose = 'down',
  accent = '#F59E0B', anim = 'oa-bob', flip = false, children,
}: PersonProps) {
  const sh = darken(shirt, 0.12);
  const flipT = flip ? ' scale(-1,1)' : '';
  return (
    <g transform={`translate(${x},${y}) scale(${s})${flipT}`}>
      <ellipse cx="0" cy="2" rx="30" ry="5" fill="rgba(15,23,42,0.10)" />
      <g className={anim}>
        {/* cheveux arrière */}
        <Hair style={style} hair={hair} />
        {/* jambes */}
        <rect x="-16" y="-64" width="14" height="62" rx="7" fill={pants} />
        <rect x="2" y="-64" width="14" height="62" rx="7" fill={pants} />
        <ellipse cx="-10" cy="-1" rx="12" ry="5" fill={darken(pants, 0.3)} />
        <ellipse cx="10" cy="-1" rx="12" ry="5" fill={darken(pants, 0.3)} />
        {/* bras gauche */}
        {pose === 'up' ? (
          <g>
            <path d="M-22,-118 L-38,-160" stroke={sh} strokeWidth="12" strokeLinecap="round" />
            <circle cx="-39" cy="-164" r="6.5" fill={skin} />
          </g>
        ) : pose === 'hold' ? (
          <g>
            <path d="M-22,-118 L-34,-90 L-14,-84" stroke={sh} strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <circle cx="-12" cy="-84" r="6.5" fill={skin} />
          </g>
        ) : (
          <g>
            <path d="M-22,-118 L-30,-76" stroke={sh} strokeWidth="12" strokeLinecap="round" />
            <circle cx="-31" cy="-72" r="6.5" fill={skin} />
          </g>
        )}
        {/* torse */}
        <path d="M-26,-112 C-26,-132 -14,-136 0,-136 C14,-136 26,-132 26,-112 L24,-58 C24,-52 -24,-52 -24,-58Z" fill={shirt} />
        <path d="M-9,-136 C-6,-128 6,-128 9,-136" fill={darken(shirt, 0.25)} />
        {/* cou + tête */}
        <rect x="-5.5" y="-142" width="11" height="14" rx="4" fill={darken(skin, 0.08)} />
        <circle cx="0" cy="-152" r="20.5" fill={skin} />
        <HairTop style={style} hair={hair} accent={accent} />
        {/* visage */}
        <g className="oa-blink">
          <circle cx="-7.5" cy="-152" r="2.2" fill={INK} />
          <circle cx="7.5" cy="-152" r="2.2" fill={INK} />
        </g>
        <path d="M-6,-143 Q0,-137 6,-143" stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none" />
        <circle cx="-13" cy="-146" r="3.4" fill="rgba(244,63,94,0.16)" />
        <circle cx="13" cy="-146" r="3.4" fill="rgba(244,63,94,0.16)" />
        {/* bras droit */}
        {pose === 'wave' ? (
          <g transform="translate(22,-118)">
            <g className="oa-wave">
              <path d="M0,0 L18,-42" stroke={sh} strokeWidth="12" strokeLinecap="round" />
              <circle cx="19" cy="-46" r="6.5" fill={skin} />
            </g>
          </g>
        ) : pose === 'up' ? (
          <g>
            <path d="M22,-118 L38,-160" stroke={sh} strokeWidth="12" strokeLinecap="round" />
            <circle cx="39" cy="-164" r="6.5" fill={skin} />
          </g>
        ) : pose === 'point' ? (
          <g>
            <path d="M22,-118 L52,-104" stroke={sh} strokeWidth="12" strokeLinecap="round" />
            <circle cx="55" cy="-103" r="6.5" fill={skin} />
          </g>
        ) : pose === 'hold' ? (
          <g>
            <path d="M22,-118 L34,-90 L14,-84" stroke={sh} strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <circle cx="12" cy="-84" r="6.5" fill={skin} />
          </g>
        ) : (
          <g>
            <path d="M22,-118 L30,-76" stroke={sh} strokeWidth="12" strokeLinecap="round" />
            <circle cx="31" cy="-72" r="6.5" fill={skin} />
          </g>
        )}
        {children}
      </g>
    </g>
  );
}

/* ───────────────────────── Petits éléments communs ───────────────────────── */

function Blob({ cx, cy, r, fill }: { cx: number; cy: number; r: number; fill: string }) {
  return <circle cx={cx} cy={cy} r={r} fill={fill} />;
}

function Sparkle({ x, y, size = 8, fill, cls = 'oa-twinkle' }: { x: number; y: number; size?: number; fill: string; cls?: string }) {
  return (
    <g transform={`translate(${x},${y})`}>
      <path
        className={cls}
        d={`M0,${-size} C${size * 0.2},${-size * 0.2} ${size * 0.2},${-size * 0.2} ${size},0 C${size * 0.2},${size * 0.2} ${size * 0.2},${size * 0.2} 0,${size} C${-size * 0.2},${size * 0.2} ${-size * 0.2},${size * 0.2} ${-size},0 C${-size * 0.2},${-size * 0.2} ${-size * 0.2},${-size * 0.2} 0,${-size}Z`}
        fill={fill}
      />
    </g>
  );
}

function Cloud({ x, y, s = 1, cls = 'oa-drift' }: { x: number; y: number; s?: number; cls?: string }) {
  return (
    <g transform={`translate(${x},${y}) scale(${s})`}>
      <g className={cls}>
        <path d="M0,18 C-12,18 -14,2 -2,0 C0,-14 22,-14 26,-2 C40,-4 44,16 30,18Z" fill="#fff" opacity="0.95" />
      </g>
    </g>
  );
}

function Heart({ x, y, s = 1, fill, cls = 'oa-float' }: { x: number; y: number; s?: number; fill: string; cls?: string }) {
  return (
    <g transform={`translate(${x},${y}) scale(${s})`}>
      <path className={cls} d="M0,8 C-14,-2 -10,-14 0,-8 C10,-14 14,-2 0,8Z" fill={fill} />
    </g>
  );
}

function Coin({ x, y, s = 1, fill, cls = 'oa-float' }: { x: number; y: number; s?: number; fill: string; cls?: string }) {
  return (
    <g transform={`translate(${x},${y}) scale(${s})`}>
      <g className={cls}>
        <circle r="13" fill={fill} />
        <circle r="9" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2" />
        <path d="M-3,-5 L3,-5 M0,-5 L0,5 M-3,5 L3,5" stroke="rgba(255,255,255,0.9)" strokeWidth="2" strokeLinecap="round" />
      </g>
    </g>
  );
}

function Ground({ y = 318, w = 420, fill }: { y?: number; w?: number; fill: string }) {
  return <ellipse cx={w / 2} cy={y + 4} rx={w * 0.42} ry="11" fill={fill} />;
}

/* ───────────────────────── Scènes ───────────────────────── */

function SceneWelcome({ c }: { c: ArtColors }) {
  const sea1 = lighten(c.primary, 0.78);
  const sea2 = lighten(c.primary, 0.55);
  const land = lighten(c.secondary, 0.25);
  const land2 = lighten(c.secondary, 0.45);
  return (
    <svg className="oa-svg" viewBox="0 0 420 340" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="oaGlobe" cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor={sea1} />
          <stop offset="1" stopColor={sea2} />
        </radialGradient>
        <clipPath id="oaGlobeClip"><circle cx="210" cy="128" r="72" /></clipPath>
      </defs>
      <Blob cx={210} cy={160} r={150} fill={alpha(c.primary, 0.08)} />
      <Blob cx={210} cy={160} r={112} fill={alpha(c.primary, 0.07)} />
      <Cloud x={30} y={60} s={0.9} />
      <Cloud x={320} y={38} s={0.7} cls="oa-drift" />
      <Sparkle x={70} y={150} fill={c.secondary} />
      <Sparkle x={356} y={140} fill={c.primary} cls="oa-twinkle2" size={7} />
      <Sparkle x={332} y={228} fill={c.secondary} size={6} />

      {/* anneau d'orbite + satellite */}
      <g transform="rotate(-16 210 128)">
        <ellipse cx="210" cy="128" rx="128" ry="34" fill="none" stroke={alpha(c.primary, 0.35)} strokeWidth="2" className="oa-dash" />
        <circle r="6" fill={c.secondary}>
          <animateMotion dur="9s" repeatCount="indefinite" path="M338,128 A128,34 0 1 1 82,128 A128,34 0 1 1 338,128" />
        </circle>
      </g>

      {/* globe qui tourne */}
      <circle cx="210" cy="128" r="72" fill="url(#oaGlobe)" />
      <g clipPath="url(#oaGlobeClip)">
        <g>
          <g>
            <animateTransform attributeName="transform" type="translate" from="0 0" to="-144 0" dur="22s" repeatCount="indefinite" />
            {[0, 144].map((dx) => (
              <g key={dx} transform={`translate(${dx},0)`}>
                <path d="M150,100 C160,84 182,80 192,92 C200,104 190,118 176,120 C164,128 150,116 150,100Z" fill={land} />
                <path d="M200,146 C214,138 232,146 236,162 C240,178 226,194 214,190 C202,184 192,160 200,146Z" fill={land2} />
                <path d="M236,98 C248,90 268,94 276,106 C280,118 266,128 252,124 C240,120 230,108 236,98Z" fill={land} />
                <path d="M270,140 C282,136 292,146 288,158 C282,166 268,160 270,140Z" fill={land2} />
                <path d="M158,150 C166,146 176,152 174,162 C168,170 156,162 158,150Z" fill={land2} />
              </g>
            ))}
          </g>
        </g>
        <ellipse cx="210" cy="128" rx="30" ry="72" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="1.5" />
        <ellipse cx="210" cy="128" rx="60" ry="72" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />
        <ellipse cx="210" cy="128" rx="72" ry="26" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />
        <ellipse cx="190" cy="98" rx="36" ry="22" fill="rgba(255,255,255,0.22)" />
      </g>
      <circle cx="210" cy="128" r="72" fill="none" stroke={alpha(c.primary, 0.25)} strokeWidth="2" />

      {/* épingles de position */}
      {[[172, 112, c.secondary], [244, 148, c.primary], [218, 82, '#F59E0B']].map(([px, py, col], i) => (
        <g key={i} transform={`translate(${px},${py})`}>
          <circle r="7" fill={col as string} className={i % 2 ? 'oa-pulse2' : 'oa-pulse'} opacity="0.5" />
          <path d="M0,0 C-8,-10 -8,-22 0,-22 C8,-22 8,-10 0,0Z" fill={col as string} transform="translate(0,-2)" />
          <circle cx="0" cy="-14" r="3" fill="#fff" />
        </g>
      ))}

      {/* liens entre les personnes et le globe */}
      <path d="M118,226 C120,190 150,170 172,110" fill="none" stroke={alpha(c.primary, 0.4)} strokeWidth="2" className="oa-dash" />
      <path d="M302,226 C300,190 270,176 244,146" fill="none" stroke={alpha(c.secondary, 0.5)} strokeWidth="2" className="oa-dash" />
      <path d="M210,214 C210,170 214,130 218,80" fill="none" stroke="rgba(245,158,11,0.55)" strokeWidth="2" className="oa-dash" />

      <Ground fill={alpha(c.primary, 0.10)} />
      <Person x={104} y={318} s={0.68} skin={SKINS[0]} hair={HAIRS[0]} style="afro" shirt={c.primary} pose="up" anim="oa-bob" />
      <Person x={210} y={322} s={0.78} skin={SKINS[3]} hair={HAIRS[1]} style="bun" shirt="#F59E0B" pants="#334155" pose="wave" anim="oa-bob2" />
      <Person x={316} y={318} s={0.68} skin={SKINS[1]} hair={HAIRS[0]} style="wrap" accent={c.secondary} shirt={c.secondary} pose="up" anim="oa-bob" />
      <Heart x={150} y={200} fill="#F43F5E" s={0.9} />
      <Heart x={282} y={206} fill="#F43F5E" s={0.7} cls="oa-float3" />
    </svg>
  );
}

function SceneProjects({ c }: { c: ArtColors }) {
  const wall = lighten(c.primary, 0.82);
  const roof = c.primary;
  return (
    <svg className="oa-svg" viewBox="0 0 420 340" aria-hidden="true" focusable="false">
      <Blob cx={210} cy={165} r={150} fill={alpha(c.secondary, 0.09)} />
      {/* soleil */}
      <g transform="translate(350,58)">
        <g className="oa-ray">
          {Array.from({ length: 10 }).map((_, i) => (
            <rect key={i} x="-2" y="-40" width="4" height="12" rx="2" fill="#FBBF24" transform={`rotate(${i * 36})`} />
          ))}
        </g>
        <circle r="20" fill="#FCD34D" className="oa-pop" />
      </g>
      <Cloud x={40} y={50} s={0.9} />
      <Cloud x={190} y={30} s={0.6} cls="oa-drift" />

      {/* colline */}
      <path d="M0,300 C80,262 160,262 230,284 C300,306 360,276 420,282 L420,330 L0,330Z" fill={lighten(c.secondary, 0.7)} />
      <Ground fill={alpha(c.secondary, 0.16)} />

      {/* école */}
      <g transform="translate(30,170)">
        <rect x="0" y="40" width="110" height="88" rx="6" fill={wall} />
        <path d="M-8,44 L55,0 L118,44Z" fill={roof} />
        <rect x="42" y="82" width="26" height="46" rx="5" fill={darken(roof, 0.1)} />
        <circle cx="64" cy="106" r="1.8" fill="#fff" />
        {[14, 76].map((wx) => (
          <rect key={wx} x={wx} y="62" width="20" height="20" rx="4" fill="#fff" stroke={alpha(c.primary, 0.3)} strokeWidth="2" />
        ))}
        <circle cx="55" cy="26" r="6" fill="#fff" />
        <path d="M55,26 L55,21 M55,26 L59,28" stroke={roof} strokeWidth="1.6" strokeLinecap="round" />
        <rect x="104" y="-16" width="2.5" height="46" fill="#94A3B8" />
        <path className="oa-swing" d="M106,-16 L130,-9 L106,-2Z" fill={c.secondary} style={{ transformOrigin: '0% 50%' }} />
      </g>

      {/* arbre qui pousse */}
      <g transform="translate(210,300)">
        <g className="oa-grow">
          <rect x="-5" y="-70" width="10" height="70" rx="5" fill="#92400E" />
          <g className="oa-leaf">
            <circle cx="0" cy="-92" r="34" fill="#16A34A" />
            <circle cx="-24" cy="-72" r="22" fill="#22C55E" />
            <circle cx="24" cy="-74" r="22" fill="#22C55E" />
            <circle cx="-8" cy="-104" r="10" fill="rgba(255,255,255,0.2)" />
          </g>
        </g>
        <path d="M-40,2 C-20,-8 20,-8 40,2Z" fill="#B45309" opacity="0.55" />
      </g>

      {/* carte d'avancement flottante */}
      <g className="oa-float">
        <rect x="150" y="84" width="112" height="46" rx="14" fill="#fff" stroke={alpha(c.primary, 0.14)} />
        <circle cx="172" cy="107" r="12" fill={alpha(c.secondary, 0.18)} />
        <path d="M166,107 l4,4 l8,-9" fill="none" stroke={c.secondary} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="oa-draw" />
        <rect x="192" y="98" width="56" height="6" rx="3" fill="#E2E8F0" />
        <rect x="192" y="98" width="56" height="6" rx="3" fill={c.secondary} className="oa-fill" />
        <rect x="192" y="112" width="34" height="5" rx="2.5" fill="#E2E8F0" />
      </g>

      {/* personnages */}
      <Person x={282} y={322} s={0.8} skin={SKINS[1]} hair={HAIRS[0]} style="short" shirt={c.secondary} pose="point" anim="oa-bob" />
      <Person x={350} y={322} s={0.74} skin={SKINS[3]} hair={HAIRS[2]} style="long" shirt="#F59E0B" pants="#475569" pose="wave" anim="oa-bob2" />
      <Person x={160} y={326} s={0.7} skin={SKINS[0]} hair={HAIRS[0]} style="short" shirt={c.primary} pose="hold" anim="oa-bob2">
        {/* plan tenu en main */}
        <g transform="translate(-4,-92) rotate(-8)">
          <rect x="-16" y="-18" width="32" height="24" rx="3" fill="#fff" stroke="#CBD5E1" />
          <path d="M-10,-10 L10,-10 M-10,-4 L4,-4" stroke={c.primary} strokeWidth="2" strokeLinecap="round" />
        </g>
      </Person>
      {/* petites pousses */}
      {[[250, 318], [392, 312], [24, 322]].map(([sx, sy], i) => (
        <g key={i} transform={`translate(${sx},${sy})`}>
          <g className="oa-leaf" style={{ animationDelay: `${i * 0.5}s` }}>
            <path d="M0,0 L0,-12" stroke="#16A34A" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M0,-8 C-10,-10 -10,-20 -2,-18Z" fill="#22C55E" />
            <path d="M0,-10 C10,-12 10,-22 2,-20Z" fill="#16A34A" />
          </g>
        </g>
      ))}
    </svg>
  );
}

function SceneContributions({ c }: { c: ArtColors }) {
  return (
    <svg className="oa-svg" viewBox="0 0 420 340" aria-hidden="true" focusable="false">
      <Blob cx={210} cy={165} r={150} fill={alpha(c.primary, 0.08)} />
      <Blob cx={210} cy={165} r={104} fill={alpha(c.secondary, 0.08)} />
      <Sparkle x={74} y={70} fill="#F59E0B" />
      <Sparkle x={352} y={92} fill={c.primary} cls="oa-twinkle2" />

      {/* téléphone */}
      <g className="oa-float2">
        <rect x="150" y="38" width="120" height="226" rx="24" fill="#1E293B" />
        <rect x="157" y="46" width="106" height="210" rx="18" fill="#fff" />
        <rect x="190" y="50" width="40" height="6" rx="3" fill="#CBD5E1" />
        <circle cx="210" cy="112" r="30" fill={alpha(c.secondary, 0.16)} />
        <circle cx="210" cy="112" r="30" fill="none" stroke={c.secondary} strokeWidth="5" strokeLinecap="round" strokeDasharray="190" strokeDashoffset="48" className="oa-spin" style={{ animationDuration: '9s' }} />
        <path d="M197,112 l9,10 l17,-20" fill="none" stroke={c.secondary} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" className="oa-draw" />
        <rect x="174" y="158" width="72" height="8" rx="4" fill="#E2E8F0" />
        <rect x="186" y="174" width="48" height="6" rx="3" fill="#EEF2F7" />
        <rect x="172" y="196" width="76" height="34" rx="12" fill={c.primary} />
        <rect x="190" y="209" width="40" height="8" rx="4" fill="rgba(255,255,255,0.85)" />
      </g>

      {/* pièces qui montent vers le téléphone */}
      <Coin x={118} y={206} fill="#F59E0B" s={1.1} />
      <Coin x={96} y={150} fill="#FBBF24" s={0.8} cls="oa-float3" />
      <Coin x={316} y={186} fill="#F59E0B" s={0.9} cls="oa-float2" />
      <g transform="translate(282,120)">
        <g className="oa-rise"><circle r="9" fill="#FBBF24" /><path d="M-3,0 h6 M0,-3 v6" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></g>
      </g>
      <g transform="translate(138,120)">
        <g className="oa-rise2"><circle r="8" fill="#F59E0B" /><path d="M-3,0 h6 M0,-3 v6" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></g>
      </g>

      {/* badge sécurité */}
      <g className="oa-float" transform="translate(302,72)">
        <path d="M0,-22 L20,-14 L20,6 C20,18 10,26 0,30 C-10,26 -20,18 -20,6 L-20,-14Z" fill="#fff" stroke={alpha(c.secondary, 0.35)} strokeWidth="2" />
        <path d="M-8,4 l6,6 l11,-14" fill="none" stroke={c.secondary} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      <Ground fill={alpha(c.primary, 0.10)} />
      <Person x={84} y={322} s={0.82} skin={SKINS[2]} hair={HAIRS[1]} style="long" shirt={c.primary} pose="point" anim="oa-bob" flip />
      <Person x={338} y={322} s={0.82} skin={SKINS[4]} hair={HAIRS[0]} style="short" shirt="#F59E0B" pants="#334155" pose="wave" anim="oa-bob2" />
    </svg>
  );
}

function SceneEvents({ c }: { c: ArtColors }) {
  const flags = [c.primary, c.secondary, '#F59E0B', '#F43F5E', c.primary, c.secondary, '#F59E0B'];
  return (
    <svg className="oa-svg" viewBox="0 0 420 340" aria-hidden="true" focusable="false">
      <Blob cx={210} cy={170} r={150} fill={alpha('#F59E0B', 0.10)} />
      <Blob cx={210} cy={170} r={104} fill={alpha(c.primary, 0.07)} />

      {/* guirlande */}
      <path d="M0,34 C100,86 320,86 420,34" fill="none" stroke="#94A3B8" strokeWidth="2" />
      {flags.map((col, i) => {
        const t = (i + 0.7) / (flags.length + 0.4);
        const fx = t * 420;
        const fy = 34 + 4 * 0.5 * 0 + Math.sin(Math.PI * t) * 38;
        return (
          <g key={i} transform={`translate(${fx},${fy})`}>
            <path className="oa-swing" d="M-11,0 L11,0 L0,26Z" fill={col} style={{ animationDelay: `${i * 0.25}s` }} />
          </g>
        );
      })}

      {/* grand calendrier */}
      <g className="oa-float2">
        <rect x="122" y="76" width="176" height="164" rx="22" fill="#fff" stroke={alpha(c.primary, 0.14)} strokeWidth="2" />
        <path d="M122,98 a22,22 0 0 1 22,-22 h132 a22,22 0 0 1 22,22 v18 h-176Z" fill={c.primary} />
        <rect x="158" y="64" width="9" height="24" rx="4.5" fill={darken(c.primary, 0.25)} />
        <rect x="253" y="64" width="9" height="24" rx="4.5" fill={darken(c.primary, 0.25)} />
        {Array.from({ length: 15 }).map((_, i) => {
          const col = i % 5;
          const row = Math.floor(i / 5);
          const isHot = i === 7;
          return (
            <g key={i}>
              {isHot ? (
                <g className="oa-pop">
                  <rect x={142 + col * 32} y={128 + row * 32} width="24" height="24" rx="8" fill={c.secondary} />
                  <path d={`M${149 + col * 32},${140 + row * 32} l5,5 l9,-10`} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                </g>
              ) : (
                <rect x={146 + col * 32} y={132 + row * 32} width="16" height="16" rx="6" fill={i % 4 === 0 ? alpha(c.primary, 0.18) : '#EEF2F7'} />
              )}
            </g>
          );
        })}
      </g>

      {/* confettis */}
      {[
        [60, 70, '#F43F5E', 'oa-fall'], [110, 40, c.secondary, 'oa-fall2'], [170, 60, '#F59E0B', 'oa-fall3'],
        [250, 52, c.primary, 'oa-fall'], [310, 44, '#F43F5E', 'oa-fall2'], [360, 70, c.secondary, 'oa-fall3'],
        [90, 100, c.primary, 'oa-fall3'], [340, 110, '#F59E0B', 'oa-fall'],
      ].map(([cx, cy, col, cls], i) => (
        <rect key={i} className={cls as string} x={cx as number} y={cy as number} width="8" height="12" rx="2" fill={col as string} />
      ))}

      <Ground fill={alpha('#F59E0B', 0.14)} />
      <Person x={50} y={322} s={0.8} skin={SKINS[0]} hair={HAIRS[0]} style="afro" shirt="#F43F5E" pose="up" anim="oa-jump" />
      <Person x={370} y={322} s={0.8} skin={SKINS[3]} hair={HAIRS[2]} style="bun" shirt={c.secondary} pants="#334155" pose="up" anim="oa-jump" flip />
      <Person x={112} y={326} s={0.6} skin={SKINS[1]} hair={HAIRS[0]} style="wrap" accent="#F59E0B" shirt={c.primary} pose="wave" anim="oa-bob2" />
      <Person x={308} y={326} s={0.6} skin={SKINS[2]} hair={HAIRS[1]} style="short" shirt="#F59E0B" pose="wave" anim="oa-bob" />
      <Sparkle x={36} y={170} fill="#F59E0B" />
      <Sparkle x={390} y={184} fill="#F43F5E" size={7} cls="oa-twinkle2" />
    </svg>
  );
}

function SceneNews({ c }: { c: ArtColors }) {
  const card = (x: number, y: number, w: number, cls: string, col: string, delay = 0) => (
    <g transform={`translate(${x},${y})`}>
      <g className={cls} style={{ animationDelay: `${delay}s` }}>
        <rect width={w} height="62" rx="14" fill="#fff" stroke={alpha(col, 0.2)} strokeWidth="1.5" />
        <rect x="10" y="10" width="40" height="42" rx="10" fill={alpha(col, 0.18)} />
        <circle cx="30" cy="26" r="7" fill={col} opacity="0.7" />
        <path d="M14,48 L26,36 L34,44 L42,34 L46,48Z" fill={col} opacity="0.5" />
        <rect x="58" y="14" width={w - 72} height="7" rx="3.5" fill="#CBD5E1" />
        <rect x="58" y="28" width={w - 88} height="6" rx="3" fill="#E2E8F0" />
        <rect x="58" y="40" width={w - 100} height="6" rx="3" fill="#E2E8F0" />
      </g>
    </g>
  );
  return (
    <svg className="oa-svg" viewBox="0 0 420 340" aria-hidden="true" focusable="false">
      <Blob cx={210} cy={165} r={150} fill={alpha(c.secondary, 0.08)} />
      <Blob cx={230} cy={150} r={100} fill={alpha(c.primary, 0.07)} />
      <Sparkle x={60} y={100} fill={c.primary} />
      <Sparkle x={376} y={250} fill="#F59E0B" cls="oa-twinkle2" size={7} />

      {card(214, 38, 168, 'oa-float', c.primary)}
      {card(244, 116, 160, 'oa-float2', c.secondary, 0.4)}
      {card(204, 194, 150, 'oa-float3', '#F59E0B', 0.8)}

      {/* cloche */}
      <g transform="translate(88,92)">
        <g className="oa-ring">
          <path d="M0,-30 C-22,-30 -26,-8 -26,10 L-32,24 L32,24 L26,10 C26,-8 22,-30 0,-30Z" fill="#F59E0B" />
          <circle cx="0" cy="-34" r="4" fill="#F59E0B" />
          <path d="M-8,28 a8,8 0 0 0 16,0Z" fill="#D97706" />
          <path d="M-14,-12 C-14,-20 -8,-24 -2,-24" stroke="rgba(255,255,255,0.7)" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
        <circle cx="24" cy="-24" r="8" fill="#F43F5E" className="oa-pop" />
        <path d="M-42,-6 q-8,10 0,20 M-52,-14 q-14,18 0,36" fill="none" stroke={alpha('#F59E0B', 0.55)} strokeWidth="3" strokeLinecap="round" className="oa-twinkle" />
      </g>

      <Ground fill={alpha(c.secondary, 0.14)} />
      <Person x={118} y={322} s={0.88} skin={SKINS[1]} hair={HAIRS[0]} style="short" shirt={c.primary} pose="hold" anim="oa-bob">
        {/* téléphone en main */}
        <g transform="translate(-2,-96) rotate(-12)">
          <rect x="-9" y="-16" width="18" height="30" rx="4" fill="#1E293B" />
          <rect x="-7" y="-13" width="14" height="22" rx="2.5" fill={lighten(c.secondary, 0.4)} />
        </g>
      </Person>
      <Person x={384} y={324} s={0.66} skin={SKINS[3]} hair={HAIRS[1]} style="long" shirt={c.secondary} pose="wave" anim="oa-bob2" />
    </svg>
  );
}

function SceneElections({ c }: { c: ArtColors }) {
  return (
    <svg className="oa-svg" viewBox="0 0 420 340" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="oaSlotClip"><rect x="146" y="20" width="128" height="124" /></clipPath>
      </defs>
      <Blob cx={210} cy={165} r={150} fill={alpha(c.primary, 0.08)} />
      <Sparkle x={66} y={92} fill="#F59E0B" />
      <Sparkle x={366} y={70} fill={c.secondary} cls="oa-twinkle2" />

      {/* urne */}
      <g>
        <g clipPath="url(#oaSlotClip)">
          <g className="oa-slide" transform="translate(0,0)">
            <rect x="188" y="40" width="44" height="58" rx="5" fill="#fff" stroke={alpha(c.primary, 0.3)} strokeWidth="2" />
            <rect x="196" y="50" width="28" height="5" rx="2.5" fill="#CBD5E1" />
            <circle cx="210" cy="72" r="9" fill={c.secondary} />
            <path d="M205,72 l4,4 l7,-8" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </g>
        <rect x="146" y="132" width="128" height="104" rx="16" fill={c.primary} />
        <rect x="146" y="132" width="128" height="22" rx="10" fill={darken(c.primary, 0.14)} />
        <rect x="178" y="138" width="64" height="9" rx="4.5" fill="#0F172A" opacity="0.8" />
        <circle cx="210" cy="190" r="22" fill="rgba(255,255,255,0.18)" />
        <path d="M210,176 l4.6,9.4 l10.4,1.5 l-7.5,7.3 l1.8,10.3 l-9.3,-4.9 l-9.3,4.9 l1.8,-10.3 l-7.5,-7.3 l10.4,-1.5Z" fill="#FCD34D" className="oa-pop" />
        <rect x="156" y="236" width="108" height="10" rx="5" fill={darken(c.primary, 0.25)} />
      </g>

      {/* mini résultats en direct */}
      <g className="oa-float" transform="translate(304,56)">
        <rect width="92" height="78" rx="14" fill="#fff" stroke={alpha(c.primary, 0.16)} strokeWidth="1.5" />
        <rect className="oa-bar" x="14" y="24" width="14" height="40" rx="4" fill={c.primary} />
        <rect className="oa-bar2" x="39" y="14" width="14" height="50" rx="4" fill={c.secondary} />
        <rect className="oa-bar3" x="64" y="32" width="14" height="32" rx="4" fill="#F59E0B" />
      </g>
      <g className="oa-float3" transform="translate(26,60)">
        <circle r="22" fill="#fff" stroke={alpha(c.secondary, 0.3)} strokeWidth="2" />
        <path d="M-9,1 l7,8 l13,-16" fill="none" stroke={c.secondary} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" className="oa-draw" />
      </g>

      <Ground fill={alpha(c.primary, 0.10)} />
      <Person x={72} y={322} s={0.84} skin={SKINS[2]} hair={HAIRS[0]} style="wrap" accent={c.secondary} shirt="#F59E0B" pose="point" anim="oa-bob" flip={false}>
        {/* bulletin tenu */}
        <g transform="translate(-6,-92) rotate(-14)">
          <rect x="-12" y="-20" width="24" height="30" rx="3" fill="#fff" stroke="#CBD5E1" />
          <rect x="-7" y="-14" width="14" height="4" rx="2" fill="#CBD5E1" />
          <circle cx="0" cy="0" r="5" fill={c.secondary} />
        </g>
      </Person>
      <Person x={360} y={322} s={0.84} skin={SKINS[0]} hair={HAIRS[0]} style="short" shirt={c.secondary} pants="#334155" pose="wave" anim="oa-bob2" />
      <Person x={304} y={326} s={0.6} skin={SKINS[3]} hair={HAIRS[1]} style="bun" shirt={c.primary} pose="up" anim="oa-jump" />
    </svg>
  );
}

/* Scène « héros » de la page d'accueil (format plus large) */
export function HeroArt({ colors }: { colors: ArtColors }) {
  const c = colors;
  return (
    <svg className="oa-svg" viewBox="0 0 560 360" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="oaHeroArch" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={alpha(c.primary, 0.14)} />
          <stop offset="1" stopColor={alpha(c.secondary, 0.08)} />
        </linearGradient>
      </defs>
      <path d="M40,326 L40,160 C40,70 130,20 280,20 C430,20 520,70 520,160 L520,326 Q280,352 40,326Z" fill="url(#oaHeroArch)" />
      <path d="M78,324 L78,170 C78,98 150,58 280,58 C410,58 482,98 482,170 L482,324 Q280,344 78,324Z" fill="rgba(255,255,255,0.55)" />
      <Cloud x={70} y={52} s={0.9} />
      <Cloud x={420} y={36} s={0.7} />
      <g transform="translate(280,100)">
        <g className="oa-ray">
          {Array.from({ length: 12 }).map((_, i) => (
            <rect key={i} x="-2" y="-46" width="4" height="12" rx="2" fill="#FBBF24" transform={`rotate(${i * 30})`} />
          ))}
        </g>
        <circle r="24" fill="#FCD34D" className="oa-pop" />
      </g>

      {/* cartes flottantes : projets */}
      <g className="oa-float" transform="translate(66,128)">
        <rect width="92" height="56" rx="16" fill="#fff" stroke={alpha(c.primary, 0.14)} />
        <circle cx="26" cy="28" r="14" fill={alpha('#16A34A', 0.16)} />
        <path d="M26,36 L26,24 M26,28 C18,26 18,18 25,18 C27,22 27,25 26,28 M26,28 C34,26 34,18 27,18" stroke="#16A34A" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <rect x="48" y="20" width="32" height="6" rx="3" fill="#CBD5E1" />
        <rect x="48" y="32" width="22" height="5" rx="2.5" fill="#E2E8F0" />
      </g>
      <g className="oa-float2" transform="translate(404,118)">
        <rect width="92" height="56" rx="16" fill="#fff" stroke={alpha(c.secondary, 0.16)} />
        <circle cx="26" cy="28" r="14" fill={alpha('#0EA5E9', 0.16)} />
        <path d="M26,17 C20,26 18,29 18,32 a8,8 0 0 0 16,0 C34,29 32,26 26,17Z" fill="#0EA5E9" />
        <rect x="48" y="20" width="32" height="6" rx="3" fill="#CBD5E1" />
        <rect x="48" y="32" width="26" height="5" rx="2.5" fill="#E2E8F0" />
      </g>

      <Sparkle x={52} y={96} fill={c.secondary} />
      <Sparkle x={514} y={230} fill={c.primary} cls="oa-twinkle2" size={7} />
      <Heart x={170} y={236} fill="#F43F5E" s={0.8} />
      <Heart x={388} y={240} fill="#F43F5E" s={0.7} cls="oa-float3" />

      <ellipse cx="280" cy="338" rx="228" ry="12" fill={alpha(c.primary, 0.12)} />
      <Person x={92} y={336} s={0.86} skin={SKINS[0]} hair={HAIRS[0]} style="afro" shirt={c.primary} pose="up" anim="oa-bob" />
      <Person x={184} y={340} s={0.9} skin={SKINS[3]} hair={HAIRS[1]} style="bun" shirt="#F59E0B" pants="#334155" pose="wave" anim="oa-bob2" />
      <Person x={280} y={342} s={0.96} skin={SKINS[1]} hair={HAIRS[0]} style="short" shirt={c.secondary} pose="up" anim="oa-jump" />
      <Person x={374} y={340} s={0.9} skin={SKINS[4]} hair={HAIRS[0]} style="wrap" accent={c.primary} shirt="#F43F5E" pose="wave" anim="oa-bob" />
      <Person x={464} y={336} s={0.86} skin={SKINS[2]} hair={HAIRS[2]} style="long" shirt={lighten(c.primary, 0.1)} pose="up" anim="oa-bob2" />
    </svg>
  );
}

export function OnboardingArt({ scene, colors }: { scene: OnboardingScene; colors: ArtColors }) {
  switch (scene) {
    case 'welcome':
      return <SceneWelcome c={colors} />;
    case 'projects':
      return <SceneProjects c={colors} />;
    case 'contributions':
      return <SceneContributions c={colors} />;
    case 'events':
      return <SceneEvents c={colors} />;
    case 'news':
      return <SceneNews c={colors} />;
    case 'elections':
      return <SceneElections c={colors} />;
    default:
      return null;
  }
}
