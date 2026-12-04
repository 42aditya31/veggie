/** Query keys of the auth feature (03 B.8.2). The global error policy skips `me`. */
export const authKeys = {
  me: ['auth', 'me'] as const,
};
