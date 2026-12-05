import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetUiStore, useUiStore } from '../stores/ui-store';
import { ToastHost } from './ToastHost';

beforeEach(() => {
  resetUiStore();
});

describe('ToastHost (05 §C.11)', () => {
  it('announces the current toast politely', () => {
    render(<ToastHost />);
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    act(() => {
      useUiStore.getState().toast('Ramesh signed in on Counter 1');
    });
    expect(region).toHaveTextContent('Ramesh signed in on Counter 1');
  });
});
