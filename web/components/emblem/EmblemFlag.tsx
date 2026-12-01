// web/components/emblem/EmblemFlag.tsx
//
// v1.0 — 🆕 NOUVEAU : dessine l'emblème d'une association (drapeau en SVG, ou image envoyée). Rien si « aucun ».
//   La taille vient de la classe CSS passée par l'écran. SVG en ligne : il est bien capturé dans la carte PDF.
//
import type { CSSProperties } from 'react';
import type { Emblem, FlagDesign } from '../../lib/emblem-api';

const WIDTH = 60;
const HEIGHT = 40;

function starPoints(cx: number, cy: number, radius: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? radius : radius * 0.382;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`;
  }).join(' ');
}

function pentagramPoints(cx: number, cy: number, radius: number): string {
  return [0, 2, 4, 1, 3]
    .map((i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      return `${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`;
    })
    .join(' ');
}

function Symbol({ symbol }: { symbol: NonNullable<FlagDesign['symbol']> }) {
  const cx = symbol.x * WIDTH;
  const cy = symbol.y * HEIGHT;
  const radius = (symbol.size * HEIGHT) / 2;
  if (symbol.shape === 'DISC') return <circle cx={cx} cy={cy} r={radius} fill={symbol.color} />;
  if (symbol.shape === 'PENTAGRAM') {
    return (
      <polygon points={pentagramPoints(cx, cy, radius)} fill="none" stroke={symbol.color} strokeWidth={radius * 0.14} />
    );
  }
  return <polygon points={starPoints(cx, cy, radius)} fill={symbol.color} />;
}

function rectangles(design: FlagDesign) {
  const hoist = design.hoist ? WIDTH * design.hoist.ratio : 0;
  const vertical = design.direction === 'VERTICAL';
  const total = design.stripes.reduce((sum, stripe) => sum + stripe.weight, 0) || 1;
  const span = vertical ? WIDTH - hoist : HEIGHT;
  return design.stripes.map((stripe, index) => {
    const before = design.stripes.slice(0, index).reduce((sum, s) => sum + s.weight, 0);
    const start = (before / total) * span;
    // Léger recouvrement : évite un liseré blanc entre deux bandes selon le zoom.
    const size = (stripe.weight / total) * span + (index < design.stripes.length - 1 ? 0.3 : 0);
    return vertical
      ? <rect key={index} x={hoist + start} y={0} width={size} height={HEIGHT} fill={stripe.color} />
      : <rect key={index} x={hoist} y={start} width={WIDTH - hoist} height={size} fill={stripe.color} />;
  });
}

/** Dégradé à bandes nettes reprenant les couleurs de l'emblème (liserés décoratifs). Null pour une image. */
export function emblemGradient(emblem: Emblem | null, to: 'right' | 'bottom'): string | null {
  const design = emblem?.design;
  if (!design) return null;
  const total = design.stripes.reduce((sum, stripe) => sum + stripe.weight, 0) || 1;
  const stripes = design.hoist
    ? [{ color: design.hoist.color, weight: (total * design.hoist.ratio) / (1 - design.hoist.ratio) }, ...design.stripes]
    : design.stripes;
  const sum = stripes.reduce((acc, stripe) => acc + stripe.weight, 0) || 1;
  const stops = stripes.map((stripe, index) => {
    const before = stripes.slice(0, index).reduce((acc, s) => acc + s.weight, 0);
    const from = ((before / sum) * 100).toFixed(2);
    const end = (((before + stripe.weight) / sum) * 100).toFixed(2);
    return `${stripe.color} ${from}% ${end}%`;
  });
  return `linear-gradient(to ${to}, ${stops.join(', ')})`;
}

export function EmblemFlag({ emblem, className, style }: { emblem: Emblem | null; className?: string; style?: CSSProperties }) {
  if (!emblem || emblem.mode === 'NONE') return null;
  const alt = emblem.label ? `Emblème : ${emblem.label}` : 'Emblème de l’association';

  if (emblem.mode === 'IMAGE') {
    if (!emblem.imageUrl) return null;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={emblem.imageUrl} alt={alt} crossOrigin="anonymous" className={className} style={{ objectFit: 'contain', ...style }} />
    );
  }

  if (!emblem.design) return null;
  return (
    <svg
      className={className}
      style={style}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={alt}
    >
      {emblem.design.hoist && (
        <rect x={0} y={0} width={WIDTH * emblem.design.hoist.ratio + 0.3} height={HEIGHT} fill={emblem.design.hoist.color} />
      )}
      {rectangles(emblem.design)}
      {emblem.design.symbol && <Symbol symbol={emblem.design.symbol} />}
    </svg>
  );
}
