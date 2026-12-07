import { decryptWithAnyKey, encryptToken } from './token-crypto.js';

export type StoredTokens = { accessTokenEnc: string; refreshTokenEnc: string };
export type RotationResult =
  | { status: 'current' }
  | { status: 'rewrite'; accessTokenEnc: string; refreshTokenEnc: string }
  | { status: 'unreadable' };

/**
 * What a key rotation does to one connection's stored tokens. `current` means both are already written with the current key; `rewrite` carries both re-encrypted
 * with the current key (the previous key was needed to read at least one); `unreadable` means neither configured key opens them, so the person must reconnect.
 * No token text is returned or logged: only ciphertext that is about to be stored.
 */
export function planRotation(current: Buffer, previous: Buffer | undefined, stored: StoredTokens): RotationResult {
  const keys = previous ? [current, previous] : [current];
  try {
    const access = decryptWithAnyKey(keys, stored.accessTokenEnc); const refresh = decryptWithAnyKey(keys, stored.refreshTokenEnc);
    if (!access.legacy && !refresh.legacy) return { status: 'current' };
    return { status: 'rewrite', accessTokenEnc: encryptToken(current, access.plain), refreshTokenEnc: encryptToken(current, refresh.plain) };
  } catch { return { status: 'unreadable' }; }
}
