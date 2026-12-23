// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Icon, iconNames } from '../src/icons';
import { paths } from '../src/icons/paths';

describe('Icon', () => {
  it('has every design icon, including the Admin nav set', () => {
    for (const name of [
      'dashboard',
      'tag',
      'packet',
      'crate',
      'users',
      'receipt',
      'cash',
      'chart',
      'wallet',
      'ledger',
      'monitor',
      'user',
      'sliders',
      'search',
      'bell',
      'lock',
      'xCircle',
      'checkCircle',
      'info',
    ]) {
      expect(iconNames).toContain(name);
    }
  });

  it('adds the spec 16 photo icons', () => {
    expect(iconNames).toContain('image');
    expect(iconNames).toContain('rotate');
  });

  it('copies the design path markup verbatim', () => {
    expect(paths.search).toBe('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>');
  });

  it.each(iconNames)('%s renders a 1em stroked svg', (name) => {
    const { container } = render(<Icon name={name} />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg?.getAttribute('stroke-width')).toBe('1.75');
    expect(svg?.getAttribute('width')).toBe('1em');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.innerHTML.length).toBeGreaterThan(0);
  });

  it('is announced as an image when it has a title', () => {
    render(<Icon name="lock" title="Locked" />);
    expect(screen.getByRole('img', { name: 'Locked' })).toBeInTheDocument();
  });
});
