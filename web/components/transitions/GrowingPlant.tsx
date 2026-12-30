// web/components/transitions/GrowingPlant.tsx
//
// v1.0 — 🆕 Écran de transition : une plante qui pousse (graine, mise en terre, rejeton, pousse, branches et
//   feuilles) à la connexion ; à la déconnexion, une graine tombe et un nouveau rejeton sort de terre.
//   Remplace les rideaux. Le nom et le logo viennent de l'association ; « animations réduites » : image finale.
//
'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import Image from 'next/image';

export type PlantVariant = 'welcome' | 'goodbye';

interface Props {
  variant: PlantVariant;
  /** Nom de l'association (aucun nom en dur). */
  name: string;
  logoUrl?: string | null;
  /** Durée de la pousse en millisecondes. */
  duration?: number;
}

const STEM = 'M150 398 C150 388 150 382 150 372 C145 330 156 300 150 262 C144 228 155 205 150 178';

/** [tracé, épaisseur, retard] — sept racines puis leurs radicelles. */
const ROOTS: Array<[string, number, number]> = [
  ['M150 401 C150 422 144 444 150 470', 4, 0],
  ['M148 401 C132 410 130 434 112 462', 3, 0.03],
  ['M152 401 C168 410 172 438 192 464', 3, 0.04],
  ['M146 399 C122 398 108 418 76 432', 3, 0.07],
  ['M154 399 C180 398 194 418 226 436', 3, 0.08],
  ['M144 397 C110 388 88 398 38 412', 2.5, 0.11],
  ['M156 397 C190 386 222 398 266 410', 2.5, 0.12],
  ['M147 440 Q136 446 134 458', 1.5, 0.18],
  ['M121 447 Q108 446 102 454', 1.5, 0.19],
  ['M180 447 Q196 446 204 452', 1.5, 0.2],
  ['M98 421 Q90 432 90 444', 1.5, 0.2],
  ['M204 424 Q212 440 208 450', 1.5, 0.21],
  ['M74 400 Q64 410 62 420', 1.5, 0.22],
  ['M228 399 Q240 408 242 420', 1.5, 0.22],
];

/** [tracé, début de la pousse] — six petites branches. */
const BRANCHES: Array<[string, number]> = [
  ['M149 330 Q112 330 64 304', 0.55],
  ['M150 314 Q192 312 238 286', 0.59],
  ['M150 284 Q114 274 56 244', 0.64],
  ['M150 264 Q188 252 244 222', 0.68],
  ['M150 234 Q126 216 86 192', 0.73],
  ['M151 222 Q174 204 214 182', 0.77],
];
/** [position sur la branche, angle, taille] des feuilles de chaque branche. */
const BRANCH_LEAVES: Array<[number, number, number]> = [
  [0.42, -42, 0.44], [0.62, 46, 0.48], [0.82, -48, 0.46], [1, 0, 0.55],
];
/** [angle, taille] du bouquet au sommet. */
const CROWN: Array<[number, number]> = [
  [-90, 0.62], [-132, 0.55], [-48, 0.55], [-168, 0.45], [-12, 0.45], [-112, 0.42], [-68, 0.42],
];
const GREENS = ['#38A169', '#2F9E5F', '#68BB59', '#4CAF6A'];

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ramp = (t: number, a: number, b: number) => {
  const u = clamp((t - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const at = (x: number, y: number, rotation: number, scale: number, flip = false) =>
  `translate(${x} ${y}) rotate(${rotation})${flip ? ' scale(1,-1)' : ''} scale(${scale})`;

function reveal(path: SVGPathElement, amount: number) {
  path.style.strokeDashoffset = String(100 * (1 - amount));
  path.style.opacity = amount > 0.02 ? '1' : '0';
}

function stageName(variant: PlantVariant, t: number): string {
  if (variant === 'goodbye') {
    return t < 0.12 ? 'La plante a grandi' : t < 0.56 ? 'Une graine tombe' : t < 0.74 ? 'Elle est semée' : 'Un nouveau rejeton';
  }
  return t < 0.15 ? 'La graine' : t < 0.29 ? 'Mise en terre' : t < 0.45 ? 'Le rejeton' : t < 0.64 ? 'La pousse' : t < 0.8 ? 'Elle grandit' : 'Pleine de feuilles';
}

/** Dessine l'image correspondant à l'avancement `t` (0 → 1). */
function draw(root: HTMLElement, variant: PlantVariant, t: number) {
  const bye = variant === 'goodbye';
  const one = <T extends Element>(q: string) => root.querySelector<T>(q)!;
  const all = <T extends Element>(q: string) => Array.from(root.querySelectorAll<T>(q));

  const stem = one<SVGPathElement>('[data-stem]');
  const length = stem.getTotalLength();
  const grown = bye ? 1 : 0.12 * ramp(t, 0.3, 0.42) + 0.16 * ramp(t, 0.42, 0.5) + 0.34 * ramp(t, 0.5, 0.66) + 0.38 * ramp(t, 0.64, 0.86);
  reveal(stem, grown);
  stem.setAttribute('stroke-width', String(4 + 6 * grown));

  all<SVGPathElement>('[data-root]').forEach((path, i) => {
    const delay = ROOTS[i][2];
    reveal(path, bye ? 1 : ramp(t, 0.25 + delay, 0.43 + delay));
  });

  const sway = Math.sin(t * 15) * 2.5;
  const leaves = all<SVGGElement>('[data-leaf]');
  all<SVGPathElement>('[data-branch]').forEach((path, b) => {
    const v = bye ? 1 : ramp(t, BRANCHES[b][1], BRANCHES[b][1] + 0.18);
    reveal(path, v);
    const size = path.getTotalLength();
    BRANCH_LEAVES.forEach(([position, angle, scale], i) => {
      const d = size * position;
      const p = path.getPointAtLength(d);
      const q = path.getPointAtLength(d - 4);
      const direction = (Math.atan2(p.y - q.y, p.x - q.x) * 180) / Math.PI;
      const open = bye ? 1 : clamp((v - position * 0.8) / 0.2);
      leaves[b * BRANCH_LEAVES.length + i].setAttribute(
        'transform',
        at(p.x, p.y, direction + angle + sway, scale * open, Math.cos((direction * Math.PI) / 180) < 0),
      );
    });
  });

  const top = stem.getPointAtLength(length * grown);
  const crown = bye ? 1 : ramp(t, 0.82, 0.99);
  CROWN.forEach(([angle, scale], i) => {
    leaves[BRANCHES.length * BRANCH_LEAVES.length + i].setAttribute('transform', at(top.x, top.y, angle + sway, scale * crown, angle < -90));
  });
  one('[data-cotyledons]').setAttribute('transform', at(top.x, top.y, 0, bye ? 0 : ramp(t, 0.34, 0.44) * (1 - ramp(t, 0.56, 0.66))));

  let x = 150;
  let y: number;
  let angle: number;
  let opacity: number;
  let sprout = 0;
  if (bye) {
    const fall = ramp(t, 0.12, 0.55);
    x = 176 + 78 * fall + Math.sin(fall * 9) * 12 * (1 - fall);
    y = 180 + 188 * fall + 22 * ramp(t, 0.56, 0.72);
    angle = fall * 520;
    opacity = t < 0.1 ? 0 : 1 - ramp(t, 0.78, 0.9);
    sprout = ramp(t, 0.74, 0.96);
  } else {
    const fall = ramp(t, 0, 0.14);
    y = 200 + 170 * fall + 28 * ramp(t, 0.16, 0.26);
    angle = fall * 360;
    opacity = 1 - ramp(t, 0.46, 0.6);
  }
  const seed = one<SVGGElement>('[data-seed]');
  seed.setAttribute('transform', `translate(${x} ${y}) rotate(${angle})`);
  seed.style.opacity = String(opacity);
  one('[data-sprout]').setAttribute('transform', at(254, 374, 0, sprout));

  const sun = one<SVGCircleElement>('[data-sun]');
  sun.setAttribute('cy', String(bye ? 166 + 80 * t : 240 - 74 * ramp(t, 0.2, 0.9)));
  sun.style.opacity = String(bye ? 1 - 0.5 * t : ramp(t, 0.2, 0.6));

  one<HTMLElement>('[data-stage]').textContent = stageName(variant, t);
}

const useSafeLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function GrowingPlant({ variant, name, logoUrl, duration = 4200 }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useSafeLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      draw(root, variant, 1);
      return;
    }
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      if (start === null) start = now;
      const t = Math.min(1, (now - start) / duration);
      draw(root, variant, t);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    draw(root, variant, 0);
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [variant, duration]);

  const welcome = variant === 'welcome';
  return (
    <div className="gp" ref={ref}>
      <style>{CSS}</style>
      <div className="gp-head" role="status">
        {logoUrl && (
          <span className="gp-logo">
            <Image src={logoUrl} alt="" fill style={{ objectFit: 'contain', padding: 6 }} unoptimized />
          </span>
        )}
        <p className="gp-title">{welcome ? 'Bienvenue' : 'Au revoir'}</p>
        <p className="gp-sub">{welcome ? `sur ${name}` : `à très bientôt sur ${name}`}</p>
      </div>

      <div className="gp-scene" aria-hidden="true">
        <svg viewBox="0 130 300 400" preserveAspectRatio="xMidYMax meet">
          <circle data-sun cx="262" cy="166" r="18" fill="#F2C94C" style={{ opacity: 0 }} />
          {/* La terre déborde du cadre pour couvrir toute la largeur de l'écran. */}
          <path d="M-2000 375 L4 375 Q150 366 296 375 L2300 375 L2300 1600 L-2000 1600 Z" fill="#8B5A35" />
          <path d="M-2000 375 L4 375 Q150 366 296 375 L2300 375" fill="none" stroke="#5F3A1F" strokeWidth="5" />
          <g fill="#A8754B">
            <circle cx="30" cy="446" r="3" /><circle cx="72" cy="462" r="2" /><circle cx="232" cy="458" r="3" /><circle cx="276" cy="432" r="2" />
          </g>
          <g fill="none" stroke="#F0DFBE" strokeLinecap="round">
            {ROOTS.map(([d, width]) => (
              <path key={d} data-root d={d} strokeWidth={width} pathLength={100} strokeDasharray={100} style={{ opacity: 0 }} />
            ))}
          </g>
          <path data-stem d={STEM} fill="none" stroke="#2F7D4F" strokeLinecap="round" pathLength={100} strokeDasharray={100} style={{ opacity: 0 }} />
          <g fill="none" stroke="#2F7D4F" strokeLinecap="round" strokeWidth="4">
            {BRANCHES.map(([d]) => (
              <path key={d} data-branch d={d} pathLength={100} strokeDasharray={100} style={{ opacity: 0 }} />
            ))}
          </g>
          {Array.from({ length: BRANCHES.length * BRANCH_LEAVES.length + CROWN.length }, (_, i) => (
            <g key={i} data-leaf transform="scale(0)">
              <path d="M0 0 C14 -24 48 -28 66 -8 C48 14 14 14 0 0Z" fill={GREENS[i % GREENS.length]} />
              <path d="M2 -1 Q30 -8 58 -8" fill="none" stroke="#D7F2D0" strokeWidth="1.5" />
            </g>
          ))}
          <g data-cotyledons transform="scale(0)">
            <ellipse cx="-9" cy="-3" rx="11" ry="6" fill="#86C96B" transform="rotate(25 -9 -3)" />
            <ellipse cx="9" cy="-3" rx="11" ry="6" fill="#6DBB55" transform="rotate(-25 9 -3)" />
          </g>
          <g data-seed style={{ opacity: 0 }}>
            <ellipse rx="10" ry="7" fill="#D9A441" stroke="#6B4318" strokeWidth="2" />
            <path d="M-5 -1 Q0 -4 6 -2" fill="none" stroke="#FFF1C9" strokeWidth="1.5" />
          </g>
          <g data-sprout transform="scale(0)">
            <path d="M0 0 C-1 -8 1 -14 0 -20" fill="none" stroke="#2F7D4F" strokeWidth="3" strokeLinecap="round" />
            <ellipse cx="-6" cy="-21" rx="8" ry="4.5" fill="#86C96B" transform="rotate(25 -6 -21)" />
            <ellipse cx="6" cy="-21" rx="8" ry="4.5" fill="#6DBB55" transform="rotate(-25 6 -21)" />
          </g>
        </svg>
      </div>

      <p className="gp-stage" data-stage aria-hidden="true" />
    </div>
  );
}

const CSS = `
.gp{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;overflow:hidden;background:var(--bg-f8fafc,#F4FAF6);animation:gp-in .35s ease both}
.gp-head{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:.2rem;text-align:center;padding:calc(env(safe-area-inset-top,0px) + clamp(16px,6vh,64px)) 16px 0}
.gp-logo{position:relative;width:clamp(52px,11vh,96px);height:clamp(52px,11vh,96px);border-radius:50%;background:#fff;border:3px solid #D4AF37;box-shadow:0 10px 26px rgba(6,78,59,.18);margin-bottom:.4rem}
.gp-title{margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-weight:700;font-size:clamp(2rem,9vw,3.2rem);line-height:1.1;color:var(--fg-064e3b,#064E3B)}
.gp-sub{margin:0;font-family:'DM Sans',sans-serif;font-weight:600;font-size:clamp(.85rem,3.6vw,1.1rem);color:var(--fg-047857,#047857);overflow-wrap:anywhere}
.gp-scene{flex:1 1 0;min-height:0;width:100%;max-width:680px;margin:0 auto}
.gp-scene svg{display:block;width:100%;height:100%;overflow:visible}
.gp-stage{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 14px);margin:0;white-space:nowrap;padding:.4rem 1rem;border-radius:999px;background:rgba(255,255,255,.94);color:#064E3B;font-family:'DM Sans',sans-serif;font-weight:700;font-size:.9rem}
@keyframes gp-in{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.gp{animation:none}}
`;
