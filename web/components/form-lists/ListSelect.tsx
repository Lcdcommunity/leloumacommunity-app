// web/components/form-lists/ListSelect.tsx
//
// v1.0 — 🆕 NOUVEAU : champ « liste de l'association » utilisé par tous les formulaires (remplace les listes écrites
//   en dur). La valeur transmise est toujours le TEXTE final à enregistrer.
//   • Une valeur déjà enregistrée mais absente de la liste reste affichée (jamais perdue) ;
//   • « Autre » ouvre une saisie libre (si le super admin l'autorise) ;
//   • Liste vide ou indisponible → simple champ texte ;
//   • Villages : filtrés selon la commune choisie.
//
'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFormLists, type FormListsStatus } from '../../hooks/useFormLists';
import type { FormList, FormListCode } from '../../lib/form-lists-api';

const OTHER = '__other__';

interface FieldProps {
  value: string;
  onChange: (value: string) => void;
  selectClassName?: string;
  inputClassName?: string;
  selectStyle?: React.CSSProperties;
  inputStyle?: React.CSSProperties;
  /** Texte de l'option vide. */
  placeholder?: string;
  /** Texte d'aide de la saisie libre. */
  freePlaceholder?: string;
  /** Villages : commune actuellement choisie. */
  parentValue?: string;
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
}

function optionsFor(list: FormList | null, parentValue?: string): string[] {
  if (!list) return [];
  const items =
    list.code === 'originVillage' && parentValue
      ? list.items.filter((item) => !item.parent || item.parent === parentValue)
      : list.items;
  return Array.from(new Set(items.map((item) => item.value)));
}

export function ListSelectView({
  list,
  status,
  value,
  onChange,
  selectClassName,
  inputClassName,
  selectStyle,
  inputStyle,
  placeholder = 'Sélectionnez...',
  freePlaceholder,
  parentValue,
  required,
  disabled,
  autoFocus,
}: FieldProps & { list: FormList | null; status: FormListsStatus }) {
  const [otherMode, setOtherMode] = useState(false);
  const values = optionsFor(list, parentValue);

  // Changement de commune : un village rattaché à une autre commune n'a plus de sens, on le vide.
  const previousParent = useRef(parentValue);
  useEffect(() => {
    if (previousParent.current === parentValue) return;
    previousParent.current = parentValue;
    if (!list || list.code !== 'originVillage' || !value || !parentValue) return;
    const matches = list.items.filter((item) => item.value === value);
    if (matches.length > 0 && !matches.some((item) => !item.parent || item.parent === parentValue)) onChange('');
  }, [parentValue, list, value, onChange]);

  if (status === 'error' || (status === 'ready' && values.length === 0)) {
    return (
      <input
        className={inputClassName}
        style={inputStyle}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={freePlaceholder}
        required={required}
        disabled={disabled}
        autoFocus={autoFocus}
        maxLength={120}
      />
    );
  }

  const showOther = otherMode && (list?.allowOther ?? false);
  const unknown = !showOther && value !== '' && !values.includes(value);

  return (
    <>
      <select
        className={selectClassName}
        style={selectStyle}
        value={showOther ? OTHER : value}
        required={required}
        disabled={disabled}
        autoFocus={autoFocus}
        onChange={(e) => {
          const next = e.target.value;
          setOtherMode(next === OTHER);
          onChange(next === OTHER ? '' : next);
        }}
      >
        <option value="">{status === 'loading' ? 'Chargement…' : placeholder}</option>
        {unknown && <option value={value}>{value}</option>}
        {values.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
        {list?.allowOther && <option value={OTHER}>Autre</option>}
      </select>
      {showOther && (
        <input
          className={inputClassName}
          style={{ marginTop: '0.4rem', ...inputStyle }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={freePlaceholder}
          required
          disabled={disabled}
          autoFocus
          maxLength={120}
        />
      )}
    </>
  );
}

export function ListSelect({ code, ...props }: FieldProps & { code: FormListCode }) {
  const { lists, status } = useFormLists();
  return <ListSelectView {...props} list={lists?.[code] ?? null} status={status} />;
}
