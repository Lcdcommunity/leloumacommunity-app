// web/components/phone/PhoneInput.tsx
//
// v1.0 — 🆕 Champ « téléphone » commun à tous les formulaires : indicatif choisi d'après le pays (liste « pays » de
//   l'association), numéro enregistré au format international. Vider le champ efface le numéro.
//
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useFormLists } from '../../hooks/useFormLists';
import { composePhone, isInternational, normalizePhone, splitPhone } from '../../lib/phone';

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** Pays de résidence choisi dans le formulaire : donne l'indicatif. */
  country?: string | null;
  disabled?: boolean;
  required?: boolean;
  /** Classe des champs du formulaire hôte. */
  className?: string;
  selectClassName?: string;
  fieldStyle?: React.CSSProperties;
  placeholder?: string;
}

export function PhoneInput({ value, onChange, country, disabled, required, className, selectClassName, fieldStyle, placeholder }: Props) {
  const { lists } = useFormLists();
  const [typed, setTyped] = useState<{ dial: string | null; national: string; emitted: string } | null>(null);

  const items = useMemo(() => lists?.country.items ?? [], [lists]);
  const choices = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const item of items) if (item.dial) map.set(item.dial, [...(map.get(item.dial) ?? []), item.value]);
    return [...map.entries()].sort((a, b) => a[1][0].localeCompare(b[1][0], 'fr'));
  }, [items]);
  const countryDial = items.find((item) => item.value === country)?.dial ?? '';

  // Numéro ancien sans indicatif : complété dès que le pays est connu (seulement pendant la modification).
  useEffect(() => {
    if (disabled || !countryDial || !value || isInternational(value)) return;
    const next = normalizePhone(value, countryDial);
    if (next) onChange(next);
    // `onChange` est recréé à chaque rendu : on ne réagit qu'au numéro et à l'indicatif.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, countryDial, value]);

  // Verrouillé, ou liste des pays indisponible : un seul champ (le serveur ajoute l'indicatif).
  if (disabled || choices.length === 0) {
    return (
      <input
        className={className}
        style={fieldStyle}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        maxLength={20}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        required={required}
        placeholder={placeholder ?? '+33…'}
      />
    );
  }

  const mine = typed && typed.emitted === value ? typed : null;
  const parsed = splitPhone(value, choices.map(([dial]) => dial));
  const national = mine ? mine.national : parsed.national;
  const dial = mine?.dial ?? parsed.dial ?? countryDial;

  const emit = (chosen: string | null, nextNational: string) => {
    const emitted = composePhone(nextNational, chosen ?? countryDial);
    setTyped({ dial: chosen, national: nextNational, emitted });
    onChange(emitted);
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 8.4rem) minmax(0, 1fr)', gap: 8, width: '100%' }}>
      <select
        aria-label="Indicatif du pays"
        className={selectClassName ?? className}
        style={{ ...fieldStyle, width: '100%', minWidth: 0, paddingLeft: '0.6rem', paddingRight: '1.8rem', textOverflow: 'ellipsis' }}
        value={dial}
        onChange={(e) => emit(e.target.value, national)}
      >
        <option value="">Auto</option>
        {choices.map(([code, countries]) => (
          <option key={code} value={code}>{`${code} ${countries.join(' / ')}`}</option>
        ))}
      </select>
      <input
        className={className}
        style={{ ...fieldStyle, width: '100%', minWidth: 0 }}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        aria-label="Numéro de téléphone"
        maxLength={20}
        value={national}
        onChange={(e) => emit(mine?.dial ?? parsed.dial, e.target.value)}
        onBlur={() => setTyped(null)}
        required={required}
        placeholder="Numéro"
      />
    </div>
  );
}
