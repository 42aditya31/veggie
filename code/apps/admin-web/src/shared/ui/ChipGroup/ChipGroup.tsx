import { type KeyboardEvent, type ReactElement, useRef } from 'react';

import styles from './ChipGroup.module.css';

export interface ChipOption<V> {
  value: V;
  label: string;
  /** Shown after the label at reduced emphasis ("All 24"). */
  count?: number;
}

interface ChipGroupProps<V> {
  label: string;
  options: readonly ChipOption<V>[];
  value: V;
  onChange: (value: V) => void;
  /** Read-only roles see the choice but cannot change it. */
  disabled?: boolean;
}

/** Single-select chips (03 B.14): a radiogroup with roving tabindex and arrow keys. */
export function ChipGroup<V>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: ChipGroupProps<V>): ReactElement {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const move = (event: KeyboardEvent, from: number) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = (from + step + options.length) % options.length;
    const option = options[next];
    if (option === undefined) return;
    onChange(option.value);
    refs.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-label={label} className={styles.group}>
      {options.map((option, index) => (
        <button
          key={option.label}
          ref={(el) => {
            refs.current[index] = el;
          }}
          type="button"
          role="radio"
          aria-checked={index === selected}
          tabIndex={index === selected ? 0 : -1}
          disabled={disabled}
          className={styles.chip}
          onClick={() => {
            onChange(option.value);
          }}
          onKeyDown={(event) => {
            move(event, index);
          }}
        >
          {option.label}
          {option.count === undefined ? null : (
            <>
              {' '}
              <span className={styles.count}>{option.count}</span>
            </>
          )}
        </button>
      ))}
    </div>
  );
}
