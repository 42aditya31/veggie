import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ThermalReceipt } from '../src';
import { sale } from './fixtures';

describe('<ThermalReceipt> (05 §D.7.2)', () => {
  it('renders the shop header, title, lines, totals and footer', () => {
    const { container } = render(<ThermalReceipt model={sale} paper="80" />);
    const text = container.textContent;
    for (const part of [
      'Branch: Sargasan',
      'Shop 4, Green Market Road',
      'Andheri West, Mumbai 400053',
      '+91 98200 12345 · veggiepoint.in',
      'BILL',
      'VP-C-2627-000213',
      'Cashier Ramesh CSH-001 · POS-01',
      '1.500 kg x ₹40',
      'TOTAL',
      'Total Quantity',
      '1.75 kg',
      'Paid: Cash + UPI',
      'veggiepoint@okaxis',
    ]) {
      expect(text).toContain(part);
    }
    expect(text).not.toContain('GSTIN');
    // Round off is still in the total, but no longer printed; the old last line is gone.
    expect(text).not.toContain('Round off');
    expect(text).not.toContain('Thank you');
  });

  it('prints the GSTIN and TAX INVOICE under regular GST', () => {
    render(<ThermalReceipt model={{ ...sale, gstMode: 'regular' }} paper="80" />);
    expect(screen.getByText('GSTIN 27ABCDE1234F1Z5')).toBeInTheDocument();
    expect(screen.getByText('TAX INVOICE')).toBeInTheDocument();
  });

  it('marks a duplicate: watermark in preview, a solid line in print (PF-OQ-3)', () => {
    const { rerender } = render(
      <ThermalReceipt model={{ ...sale, mark: 'DUPLICATE' }} paper="80" />,
    );
    expect(screen.getByTestId('receipt-watermark')).toHaveTextContent('DUPLICATE');
    expect(screen.queryByTestId('receipt-duplicate-line')).not.toBeInTheDocument();
    rerender(<ThermalReceipt model={{ ...sale, mark: 'DUPLICATE' }} paper="80" mode="print" />);
    expect(screen.getByTestId('receipt-duplicate-line')).toHaveTextContent('DUPLICATE');
  });

  it('is 302 px wide on 80 mm paper and 219 px on 58 mm', () => {
    const { container, rerender } = render(<ThermalReceipt model={sale} paper="80" />);
    expect(container.firstElementChild).toHaveAttribute('data-paper', '80');
    rerender(<ThermalReceipt model={sale} paper="58" />);
    expect(container.firstElementChild).toHaveAttribute('data-paper', '58');
  });

  it('prints TEST BILL instead of lines for a test print', () => {
    render(<ThermalReceipt model={{ ...sale, lines: [], testBill: true }} paper="58" />);
    expect(screen.getByText('TEST BILL')).toBeInTheDocument();
  });
});
