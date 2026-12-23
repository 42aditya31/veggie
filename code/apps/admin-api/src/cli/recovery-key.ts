import { generateSetupKey } from '@/shared/setup-key';

/**
 * `cli recovery-key` (spec 17 §2.2): makes a new owner setup key. The key is printed once and
 * never stored; the server keeps only its hash, in OWNER_RECOVERY_KEY_HASH. Needs no database,
 * so it runs before the environment is loaded. A new hash replaces the old one, so the old key
 * stops working.
 */
export function recoveryKeyCommand(say: (line: string) => void): number {
  const { key, hash } = generateSetupKey();
  say('New owner setup key. It is shown only now: write it on paper and keep it off this server.');
  say('');
  say(`  ${key}`);
  say('');
  say('Put this line in the admin-api environment file (replace any old one), then restart:');
  say('');
  say(`  OWNER_RECOVERY_KEY_HASH=${hash}`);
  say('');
  say('The owner uses the key once, on the sign-in page ("Forgot PIN?"). Any older key stops');
  say('working as soon as admin-api restarts with this line.');
  return 0;
}
