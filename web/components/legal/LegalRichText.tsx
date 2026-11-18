// web/components/legal/LegalRichText.tsx
//
// v1.0 — 🆕 NOUVEAU : rendu SÛR du mini-balisage inline des textes légaux (aucun HTML injecté, jamais de
//   dangerouslySetInnerHTML) : **gras** et [libellé](/chemin-interne | https://…). Tout autre lien est
//   affiché en texte simple.
//
import React from 'react';
import Link from 'next/link';

const TOKEN = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g;

function isSafeUrl(url: string): boolean {
  return /^\/(?!\/)/.test(url) || /^https:\/\//i.test(url);
}

export function LegalRichText({ text, strongClass = 'legal-strong', linkClass = 'legal-link' }: {
  text: string;
  strongClass?: string;
  linkClass?: string;
}) {
  const parts = String(text ?? '').split(TOKEN);
  return (
    <>
      {parts.map((part, i) => {
        if (!part) return null;
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return <span key={i} className={strongClass}>{part.slice(2, -2)}</span>;
        }
        const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
        if (link) {
          const [, label, url] = link;
          if (!isSafeUrl(url)) return <React.Fragment key={i}>{label}</React.Fragment>;
          if (url.startsWith('/')) return <Link key={i} href={url} className={linkClass}>{label}</Link>;
          return <a key={i} href={url} className={linkClass} target="_blank" rel="noopener noreferrer">{label}</a>;
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </>
  );
}
