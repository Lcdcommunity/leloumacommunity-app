// web/components/system-admin/AssociationLogo.tsx
//
// v1.0 — 🆕 NOUVEAU : pastille « logo de l'association » pour la console Grand Chef.
//   Affiche le logo enregistré (logoFile.url) ; sans logo, ou si l'image ne se charge pas,
//   retombe sur les initiales — rendu identique à l'ancien. Reprend les classes CSS de la
//   pastille d'origine (className) : seule la zone de l'image change.
//
'use client';

import React, { useState } from 'react';

export function initialsOf(name: string): string {
  return name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

export function AssociationLogo({
  name,
  logoUrl,
  className,
}: {
  name: string;
  logoUrl?: string | null;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = !!logoUrl && !failed;

  return (
    <div
      className={className}
      style={showImage ? { background: 'var(--bg-ffffff, #fff)', overflow: 'hidden', padding: 0 } : undefined}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl as string}
          alt={name}
          loading="lazy"
          onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
        />
      ) : (
        initialsOf(name)
      )}
    </div>
  );
}
