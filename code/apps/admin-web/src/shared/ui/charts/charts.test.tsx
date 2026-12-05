import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StackedBarChart } from './StackedBarChart';

const columns = [
  {
    label: 'Oct 2026',
    total: '₹2,000',
    segments: [
      { name: 'Stock purchases', value: 1_500, color: '#2E7A55' },
      { name: 'Staff', value: 500, color: '#0F3D30' },
    ],
  },
  {
    label: 'Nov 2026 · to date',
    total: '₹1,000',
    segments: [
      { name: 'Stock purchases', value: 1_000, color: '#2E7A55' },
      { name: 'Staff', value: 0, color: '#0F3D30' },
    ],
  },
];

describe('StackedBarChart (03 C.18.5)', () => {
  it('is an image with a summary and a hidden table of the same numbers', () => {
    render(
      <StackedBarChart
        summary="Spending in the last 3 months, highest Oct 2026 ₹2,000"
        columns={columns}
        height={230}
        format={(v) => `₹${String(v)}`}
      />,
    );
    expect(
      screen.getByRole('img', { name: 'Spending in the last 3 months, highest Oct 2026 ₹2,000' }),
    ).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByRole('row', { name: /Oct 2026/ })).toHaveTextContent('₹1500');
    expect(
      screen.getByText('Nov 2026 · to date', { selector: '[aria-hidden] *, [aria-hidden]' }),
    ).toBeInTheDocument();
  });

  it('sizes each column against the tallest total', () => {
    const { container } = render(
      <StackedBarChart summary="s" columns={columns} height={200} format={String} />,
    );
    const bars = container.querySelectorAll<HTMLElement>('[data-bar]');
    expect(bars[0]?.style.height).toBe('200px');
    expect(bars[1]?.style.height).toBe('100px');
  });
});
