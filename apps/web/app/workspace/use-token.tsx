'use client';

import { useAuth as useClerkAuth } from '@clerk/nextjs';
import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react';

/**
 * The session token the server already used to render this page (app/workspace/layout.tsx). On a full page load Clerk's
 * browser scripts take a moment to load before they can hand out a token, and every API call used to wait for them; until
 * they are ready, this token (while it has more than 10 s left) lets the first calls start at once. It is the same
 * short-lived session token Clerk keeps in its own cookie, it stays in memory only, and the API checks it like any other.
 */
export const InitialTokenContext = createContext<string | null>(null);

/** Wraps the workspace (shell included) from the server layout. */
export function InitialTokenProvider({ token, children }: Readonly<{ token: string | null; children: ReactNode }>) {
  return <InitialTokenContext.Provider value={token}>{children}</InitialTokenContext.Provider>;
}

/** When a token stops being valid (its `exp`), in ms; 0 if it cannot be read, which means "do not use it". */
export function tokenExpiry(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: unknown };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : 0;
  } catch { return 0; }
}

type GetToken = ReturnType<typeof useClerkAuth>['getToken'];

/** Clerk's useAuth, with a getToken that does not wait for Clerk's scripts when the page already holds a fresh token. */
export function useAuth() {
  const clerk = useClerkAuth();
  const initial = useContext(InitialTokenContext);
  const latest = useRef(clerk);
  useEffect(() => { latest.current = clerk; });
  const getToken = useCallback(async (...args: Parameters<GetToken>) => {
    const current = latest.current;
    if (!current.isLoaded && args.length === 0 && initial && tokenExpiry(initial) - Date.now() > 10_000) return initial;
    return current.getToken(...args);
  }, [initial]);
  return { ...clerk, getToken };
}
