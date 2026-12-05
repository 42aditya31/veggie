// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Logo } from '../src/logo';

const animated = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement | SVGElement>('[style]')].filter(
    (el): el is HTMLElement => el.style.animation !== '' && el.style.animation !== 'none',
  );

describe('Logo (ui-refrence/Logo.dc.html)', () => {
  it('is one image named Veggie Point', () => {
    render(<Logo />);
    const img = screen.getByRole('img', { name: 'Veggie Point' });
    expect(img.textContent).toContain('Poınt');
    expect(img.textContent).toContain('Fresh Everyday…');
  });

  it('drops the tagline when asked', () => {
    render(<Logo tagline={false} />);
    expect(screen.getByRole('img').textContent).not.toContain('Fresh Everyday…');
  });

  it('draws only the V mark as a monogram', () => {
    render(<Logo mark="monogram" />);
    const text = screen.getByRole('img').textContent;
    expect(text).toContain('V');
    expect(text).not.toContain('Poınt');
    expect(text).not.toContain('Fresh Everyday…');
  });

  it('sizes from the size prop (default 64)', () => {
    const { rerender } = render(<Logo />);
    expect(screen.getByRole('img').style.fontSize).toBe('64px');
    rerender(<Logo size={36} />);
    expect(screen.getByRole('img').style.fontSize).toBe('36px');
  });

  it('is static unless play is set', () => {
    render(<Logo />);
    expect(animated(screen.getByRole('img'))).toHaveLength(0);
  });

  it('animates the intro with play', () => {
    render(<Logo play />);
    expect(animated(screen.getByRole('img')).length).toBeGreaterThan(0);
  });

  it('uses the reversed colours on dark backgrounds', () => {
    render(<Logo variant="reversed" />);
    expect(screen.getByRole('img').innerHTML).toContain('var(--logo-reversed-v)');
  });

  it('accepts a custom label', () => {
    render(<Logo label="Veggie Point — Dashboard" />);
    expect(screen.getByRole('img', { name: 'Veggie Point — Dashboard' })).toBeInTheDocument();
  });
});
