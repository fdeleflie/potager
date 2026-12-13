import React, { useEffect, useRef, useState } from 'react';

export interface NumericInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'min' | 'max'> {
  value: number | '' | null | undefined;
  onValueChange: (val: number | undefined) => void;
  /** Allow leaving the input empty (commits `undefined` when cleared). */
  allowEmpty?: boolean;
  /** Optional fallback value committed on blur when left empty and `allowEmpty` is false. */
  fallbackOnBlur?: number;
  /** Parse and round as an integer. */
  integer?: boolean;
  min?: number;
  max?: number;
}

const formatDisplayValue = (v: number | '' | null | undefined): string => {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'number' && !Number.isFinite(v)) return '';
  return String(v);
};

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onValueChange,
  allowEmpty = false,
  fallbackOnBlur,
  integer = false,
  min,
  max,
  onFocus,
  onBlur,
  className,
  ...rest
}) => {
  const isFocusedRef = useRef(false);
  const [draft, setDraft] = useState<string>(() => formatDisplayValue(value));

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(formatDisplayValue(value));
    }
  }, [value]);

  const allowsNegative = min === undefined || min < 0;
  const computedInputMode: React.HTMLAttributes<HTMLInputElement>['inputMode'] = allowsNegative
    ? undefined
    : integer
      ? 'numeric'
      : 'decimal';

  return (
    <input
      {...rest}
      type="text"
      inputMode={rest.inputMode ?? computedInputMode}
      value={draft}
      className={className}
      onFocus={(e) => {
        isFocusedRef.current = true;
        setDraft(formatDisplayValue(value));
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);

        const normalized = raw.trim().replace(',', '.');
        if (normalized === '') {
          if (allowEmpty) {
            onValueChange(undefined);
          }
          return;
        }

        if (
          normalized === '-' ||
          normalized === '.' ||
          normalized === '-.' ||
          normalized.endsWith('.')
        ) {
          return;
        }

        if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
          return;
        }

        let parsed = Number(normalized);
        if (!Number.isFinite(parsed)) return;
        if (integer) parsed = Math.round(parsed);

        // Wait until blur before clamping out-of-range partial typing (e.g. typing "8" on the way to "800" when min=40)
        if (min !== undefined && parsed < min) return;
        if (max !== undefined && parsed > max) return;

        onValueChange(parsed);
      }}
      onBlur={(e) => {
        isFocusedRef.current = false;
        const normalized = draft.trim().replace(',', '.');

        if (
          normalized === '' ||
          normalized === '-' ||
          normalized === '.' ||
          normalized === '-.'
        ) {
          if (allowEmpty) {
            onValueChange(undefined);
            setDraft('');
          } else if (fallbackOnBlur !== undefined) {
            onValueChange(fallbackOnBlur);
            setDraft(String(fallbackOnBlur));
          } else {
            setDraft(formatDisplayValue(value));
          }
          onBlur?.(e);
          return;
        }

        let parsed = Number(normalized);
        if (!Number.isFinite(parsed)) {
          setDraft(formatDisplayValue(value));
          onBlur?.(e);
          return;
        }

        if (integer) parsed = Math.round(parsed);
        if (min !== undefined && parsed < min) parsed = min;
        if (max !== undefined && parsed > max) parsed = max;

        onValueChange(parsed);
        setDraft(String(parsed));
        onBlur?.(e);
      }}
    />
  );
};
