'use client';

import { useCallback, useEffect, useState } from 'react';
import { useWorkspaceApi } from '../use-api';
import { useWorkspaceSession } from '../workspace-shell';

/**
 * Widget data on top of the workspace API: widgets that read the same address share one request, an answer is reused for half a minute,
 * and a change or refresh reloads only the widgets that read what changed.
 */
const fresh = 30_000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();
const listeners = new Set<(forgotten: (key: string) => boolean) => void>();

function forgetWhere(match: (key: string, at: number) => boolean) {
  const gone = new Set<string>();
  for (const [key, entry] of cache) if (match(key, entry.at)) { cache.delete(key); gone.add(key); }
  if (gone.size) for (const listener of listeners) listener((key) => gone.has(key));
}
/** Reload everything that reads an address starting with `path` (after a task is ticked off, for example). */
export const forget = (path: string) => forgetWhere((key) => key.slice(key.indexOf('|') + 1).startsWith(path));
export const forgetOlderThan = (age: number) => forgetWhere((_key, at) => Date.now() - at > age);

export function useData<T>(path: string | null) {
  const { call } = useWorkspaceApi();
  const { user, workspace } = useWorkspaceSession();
  const key = path ? `${user.id}:${workspace.id}|${path}` : null;
  const [state, setState] = useState<{ key: string | null; data: T | null; error: string; at: number | null }>({ key: null, data: null, error: '', at: null });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const listener = (forgotten: (key: string) => boolean) => { if (key && forgotten(key)) setTick((value) => value + 1); };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, [key]);

  useEffect(() => {
    if (!key || !path) return;
    let live = true;
    let entry = cache.get(key);
    if (!entry || Date.now() - entry.at > fresh) {
      const made = { at: Date.now(), value: call<unknown>(path) };
      cache.set(key, made);
      made.value.catch(() => { if (cache.get(key) === made) cache.delete(key); });
      entry = made;
    }
    const { at, value } = entry;
    value.then((data) => { if (live) setState({ key, data: data as T, error: '', at }); }, (reason: unknown) => { if (live) setState({ key, data: null, error: reason instanceof Error ? reason.message : String(reason), at: null }); });
    return () => { live = false; };
  }, [call, key, path, tick]);

  const current = state.key === key ? state : { data: null, error: '', at: null };
  return { data: current.data, error: current.error, at: current.at, refresh: useCallback(() => { if (key) forgetWhere((other) => other === key); }, [key]) };
}
