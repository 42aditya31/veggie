import { PairingScreen } from '@/features/pairing';
import { BootScreen, useUiStore } from '@/features/shell';
import { SignInScreen } from '@/features/sign-in';

import { BillingScreen } from './BillingScreen';

/** The `screen` layer (05 §B.4.1): pairing and sign-in cover the canvas at z 40. */
export function ScreenHost() {
  const kind = useUiStore((s) => s.screen.kind);
  switch (kind) {
    case 'booting':
      return <BootScreen />;
    case 'pairing':
      return <PairingScreen />;
    case 'signIn':
      return <SignInScreen />;
    case 'billing':
      return <BillingScreen />;
  }
}
