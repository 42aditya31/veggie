import { type CSSProperties, type KeyboardEvent, type ReactElement, useRef } from 'react';

import styles from './SegmentedControl.module.css';

export interface SegmentOption<V extends string> {
  value: V;
  label: string;
  /** The id of the panel this tab shows. */
  controls: string;
}

interface SegmentedControlProps<V extends string> {
  label: string;
  /** Fixed width from the design (Stock 420, Expenses 480, Staff 330). */
  width: number;
  value: V;
  options: readonly SegmentOption<V>[];
  onChange: (value: V) => void;
}

/**
 * Section switch (03 B.14): a `tablist` with a sliding white thumb; roving tabindex, arrow keys.
 */
export function SegmentedControl<V extends string>({
  label,
  width,
  value,
  options,
  onChange,
}: SegmentedControlProps<V>): ReactElement {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const move = (event: KeyboardEvent, from: number) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = (from + step + options.length) % options.length;
    const option = options[next];
    if (option === undefined) return;
    onChange(option.value);
    refs.current[next]?.focus();
  };

  const track: CSSProperties & Record<'--n' | '--i', string> = {
    width,
    '--n': String(options.length),
    '--i': String(selected),
  };

  return (
    <div role="tablist" aria-label={label} className={styles.track} style={track}>
      <span className={styles.thumb} aria-hidden="true" />
      {options.map((option, index) => (
        <button
          key={option.value}
          ref={(el) => {
            refs.current[index] = el;
          }}
          type="button"
          role="tab"
          aria-selected={index === selected}
          aria-controls={option.controls}
          tabIndex={index === selected ? 0 : -1}
          className={styles.tab}
          onClick={() => {
            onChange(option.value);
          }}
          onKeyDown={(event) => {
            move(event, index);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
