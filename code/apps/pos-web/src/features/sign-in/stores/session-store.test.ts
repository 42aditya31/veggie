import { beforeEach, describe, expect, it } from 'vitest';

import { resetUiStore, useUiStore } from '@/features/shell';

import { resetSessionStore, useSessionStore } from './session-store';

const session = () => useSessionStore.getState();

beforeEach(() => {
  resetUiStore();
  resetSessionStore();
});

describe('session store (05 §B.5.1)', () => {
  it('starts unknown', () => {
    expect(session()).toMatchObject({ status: 'unknown', sessionId: null, terminalCode: null });
  });

  it('pairedAs keeps the terminal and means signed out', () => {
    session().pairedAs('POS-01');
    expect(session()).toMatchObject({
      status: 'signedOut',
      terminalCode: 'POS-01',
      sessionId: null,
    });
  });

  it('signedIn records the session id and terminal', () => {
    session().signedIn(9412, 'POS-01');
    expect(session()).toMatchObject({
      status: 'signedIn',
      sessionId: 9412,
      terminalCode: 'POS-01',
    });
  });

  it('signedOut goes to sign-in without a notice', () => {
    session().signedIn(9412, 'POS-01');
    useUiStore.getState().toBilling();
    session().signedOut();
    expect(session()).toMatchObject({
      status: 'signedOut',
      sessionId: null,
      terminalCode: 'POS-01',
    });
    expect(useUiStore.getState().screen).toEqual({ kind: 'signIn', notice: null });
  });

  it('ended goes to sign-in with the pill text (05 §C.13)', () => {
    session().signedIn(9412, 'POS-01');
    session().ended('Counter locked from the back office');
    expect(session().status).toBe('signedOut');
    expect(useUiStore.getState().screen).toEqual({
      kind: 'signIn',
      notice: 'Counter locked from the back office',
    });
  });

  it('unpaired forgets the terminal and goes to pairing', () => {
    session().signedIn(9412, 'POS-01');
    session().unpaired('You were signed out from the back office');
    expect(session()).toMatchObject({ status: 'unpaired', sessionId: null, terminalCode: null });
    expect(useUiStore.getState().screen).toEqual({
      kind: 'pairing',
      notice: 'You were signed out from the back office',
    });
  });
});
