import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const clerk = { isLoaded: false, getToken: vi.fn(async () => 'from-clerk') };
vi.mock('@clerk/nextjs', () => ({ useAuth: () => clerk }));
const { InitialTokenContext, tokenExpiry, useAuth } = await import('../app/workspace/use-token');

const jwt = (secondsLeft: number) => `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + secondsLeft })).replace(/=+$/, '')}.s`;
function withToken(token: string | null) { return function TokenWrapper({ children }: { children: ReactNode }) { return <InitialTokenContext.Provider value={token}>{children}</InitialTokenContext.Provider>; }; }

describe('getToken on a full page load', () => {
  it('uses the token the server rendered with while Clerk is still loading', async () => {
    clerk.isLoaded = false; clerk.getToken.mockClear();
    const token = jwt(50);
    const { result } = renderHook(() => useAuth(), { wrapper: withToken(token) });
    expect(await result.current.getToken()).toBe(token);
    expect(clerk.getToken).not.toHaveBeenCalled();
  });
  it('asks Clerk once it has loaded, when the token is nearly expired, when there is none, or for a token template', async () => {
    clerk.isLoaded = true;
    expect(await renderHook(() => useAuth(), { wrapper: withToken(jwt(50)) }).result.current.getToken()).toBe('from-clerk');
    clerk.isLoaded = false;
    expect(await renderHook(() => useAuth(), { wrapper: withToken(jwt(5)) }).result.current.getToken()).toBe('from-clerk');
    expect(await renderHook(() => useAuth(), { wrapper: withToken(null) }).result.current.getToken()).toBe('from-clerk');
    expect(await renderHook(() => useAuth(), { wrapper: withToken(jwt(50)) }).result.current.getToken({ template: 'x' })).toBe('from-clerk');
  });
  it('treats a token it cannot read as unusable', () => { expect(tokenExpiry('not-a-jwt')).toBe(0); });
});
