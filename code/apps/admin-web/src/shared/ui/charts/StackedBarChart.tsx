import { type CSSProperties, type ReactElement } from 'react';

import styles from './charts.module.css';

export interface StackedColumn {
  label: string;
  /** The label above the column, e.g. "₹2,19,869". */
  total: string;
  segments: readonly { name: string; value: number; color: string }[];
}

interface StackedBarChartProps {
  /** One-sentence summary read by screen readers (C.18.5). */
  summary: string;
  columns: readonly StackedColumn[];
  height: number;
  format: (value: number) => string;
  /** The first column of the hidden data table; Expenses' months by default. */
  rowHeader?: string;
}

const sum = (column: StackedColumn) => column.segments.reduce((total, s) => total + s.value, 0);

/**
 * Stacked bars (03 C.18.5): hand-built, columns sized against the tallest total, segments stacked
 * bottom-up; `role="img"` with a summary plus a visually hidden table of the same numbers.
 */
export function StackedBarChart({
  summary,
  columns,
  height,
  format,
  rowHeader = 'Month',
}: StackedBarChartProps): ReactElement {
  const max = Math.max(1, ...columns.map(sum));
  const names = columns[0]?.segments.map((s) => s.name) ?? [];
  return (
    <figure className={styles.figure}>
      <div
        role="img"
        aria-label={summary}
        className={styles.stacked}
        style={{ height: height + 40 }}
      >
        {columns.map((column, i) => {
          const total = sum(column);
          const barStyle: CSSProperties = {
            height: `${String(Math.round((total / max) * height))}px`,
            animationDelay: `${String(i * 30)}ms`,
          };
          return (
            <div key={column.label} className={styles.column} aria-hidden="true">
              <span className={styles.total}>{column.total}</span>
              <div className={styles.bar} style={barStyle} data-bar="">
                {column.segments.map((s) =>
                  s.value > 0 ? (
                    <span
                      key={s.name}
                      className={styles.segment}
                      title={`${s.name} ${format(s.value)}`}
                      style={{ flexGrow: s.value, background: s.color }}
                    />
                  ) : null,
                )}
              </div>
              <span className={styles.label}>{column.label}</span>
            </div>
          );
        })}
      </div>
      <table className="vp-visually-hidden">
        <thead>
          <tr>
            <th scope="col">{rowHeader}</th>
            {names.map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => (
            <tr key={column.label}>
              <th scope="row">{column.label}</th>
              {column.segments.map((s) => (
                <td key={s.name}>{format(s.value)}</td>
              ))}
              <td>{column.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
