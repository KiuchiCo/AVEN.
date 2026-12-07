'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiBase, type Config, type Payload, type Profile, type Registry } from '../experience/shared';
import { apiFetch } from './connection-error';
import { useAuth } from './use-token';
import { apiMessage } from './api-error';

export type ExperienceData = { profile: Profile | null; version: number; isAdmin: boolean; registry: Registry; config: Config; content: Record<string, Payload> };
type Value = {
  data: ExperienceData | null; failed: boolean;
  call: <T>(path: string, method?: string, body?: unknown) => Promise<T>;
  save: (changes: Partial<Profile>) => Promise<void>; reset: () => Promise<void>; dismiss: (id: string) => Promise<void>;
};
const Context = createContext<(Value & { english: boolean }) | null>(null);

/** The person's Adaptive Experience, loaded once for the workspace. The account is the only source of truth; if it cannot be read, AVEN looks as it always has. */
export function ExperienceProvider({ language, children }: Readonly<{ language?: string | null; children: ReactNode }>) {
  const { getToken } = useAuth();
  const [data, setData] = useState<ExperienceData | null>(null);
  const [failed, setFailed] = useState(false);

  const call = useCallback(async <T,>(path: string, method = 'GET', body?: unknown): Promise<T> => {
    const token = await getToken();
    if (!token || !apiBase) throw new Error('Not connected.');
    const response = await apiFetch(`${apiBase}${path}`, { method, cache: 'no-store', headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const result = await response.json().catch(() => null) as T & { message?: string };
    if (!response.ok) throw new Error(apiMessage(result, `HTTP ${response.status}`));
    return result;
  }, [getToken]);

  const load = useCallback(async () => { setData(await call<ExperienceData>('/experience/profile')); setFailed(false); }, [call]);
  useEffect(() => {
    let live = true;
    const read = () => { call<ExperienceData>('/experience/profile').then((found) => { if (live && found?.config) { setData(found); setFailed(false); } }, () => { if (live) setFailed(true); }); };
    read();
    // Changes made on another device show when this tab is looked at again.
    const visible = () => { if (document.visibilityState === 'visible') read(); };
    document.addEventListener('visibilitychange', visible);
    return () => { live = false; document.removeEventListener('visibilitychange', visible); };
  }, [call]);

  const save = useCallback(async (changes: Partial<Profile>) => { setData(await call<ExperienceData>('/experience/profile', 'PUT', changes)); }, [call]);
  const reset = useCallback(async () => { await call('/experience/profile', 'DELETE'); await load(); }, [call, load]);
  const dismissed = data?.profile?.dismissed;
  const dismiss = useCallback(async (id: string) => { await save({ dismissed: [...(dismissed ?? []), id].slice(-60) }); }, [save, dismissed]);

  // shortcut: approved copy is English only, so other languages keep their translated standard text.
  const english = !language || language === 'en';
  const value = useMemo(() => ({ data, failed, call, save, reset, dismiss, english }), [data, failed, call, save, reset, dismiss, english]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useExperience = () => useContext(Context);
/** The approved wording for a place in the app, or undefined for the standard text. */
export function useExperienceContent(slot: string): Payload | undefined {
  const value = useContext(Context);
  return value?.english ? value.data?.content[slot] : undefined;
}
/** The dock order to use and whether the person made it: theirs, else the suggested one, else none (the standard dock). */
export function useDockOrder(): [readonly string[] | null, boolean] {
  const data = useContext(Context)?.data;
  if (data?.profile?.navOrder.length) return [data.profile.navOrder, true];
  return [data?.config.personalised ? data.config.navOrder : null, false];
}
