// web/components/phone/PhoneStatus.tsx
//
// v1.0 — 🆕 Sous le numéro d'une page profil : avertissement s'il est sur un autre compte, et vérification WhatsApp.
//
'use client';

import { useEffect, useState } from 'react';
import { phonesApi } from '../../lib/phones-api';
import { MyPhoneVerification } from '../accounts/WhatsAppButtons';

export function PhoneStatus({ phone }: { phone?: string | null }) {
  const [shared, setShared] = useState<{ phone: string; value: boolean } | null>(null);

  useEffect(() => {
    if (!phone) return;
    let alive = true;
    phonesApi.me()
      .then((r) => { if (alive) setShared({ phone, value: r.shared }); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [phone]);

  if (!phone) return null;
  return (
    <>
      {shared?.phone === phone && shared.value && (
        <span role="alert" style={{ display: 'block', marginTop: '0.45rem', fontSize: '0.74rem', lineHeight: 1.4, fontWeight: 700, color: 'var(--fg-b45309, #B45309)' }}>
          ⚠️ Ce numéro est aussi sur un autre compte. Changez-le ou effacez-le sur l&apos;un des deux.
        </span>
      )}
      <MyPhoneVerification phone={phone} />
    </>
  );
}
