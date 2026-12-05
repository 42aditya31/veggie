import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toastBus } from './toast-bus';
import { ToastProvider } from './ToastProvider';

beforeEach(() => {
  vi.useFakeTimers();
  render(<ToastProvider />);
});
afterEach(() => {
  vi.useRealTimers();
});

const show = (t: Parameters<typeof toastBus.show>[0]) => {
  act(() => {
    toastBus.show(t);
  });
};
const advance = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

describe('Toast (03 C.18.1)', () => {
  it('shows one toast in a polite live region', () => {
    show({ text: 'Saved' });
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.getByText('Saved').closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
  });

  it('replaces the old toast with the new one', () => {
    show({ text: 'First' });
    show({ text: 'Second' });
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    expect(screen.getByText('Second')).toBeInTheDocument();
  });

  it('hides after 2.5 s', () => {
    show({ text: 'Saved' });
    advance(2400);
    expect(screen.getByText('Saved')).toBeInTheDocument();
    advance(200);
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
  });

  it('keeps an error 6 s as an alert with its Ref line', () => {
    show({ tone: 'error', text: 'Something went wrong. Try again.', detail: 'Ref 0b9f6c1e' });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Something went wrong. Try again.Ref 0b9f6c1e',
    );
    advance(5900);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    advance(200);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('pauses while hovered', () => {
    show({ text: 'Saved' });
    fireEvent.mouseEnter(screen.getByText('Saved'));
    advance(5000);
    expect(screen.getByText('Saved')).toBeInTheDocument();
    fireEvent.mouseLeave(screen.getByText('Saved'));
    advance(2600);
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
  });
});
