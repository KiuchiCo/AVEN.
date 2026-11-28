'use client';

import { useAuth } from '@clerk/nextjs';
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { apiFetch } from './connection-error';
import { addCapture, captureQueueKey, dropCapture, newCaptureKey, outcome, parseCaptures, readCaptures, writeCaptures, type QueuedCapture } from './capture-offline';
import { useWorkspaceSession } from './workspace-shell';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
export const CAPTURES_CHANGED = 'aven-capture-sync';
const subscribe = (notify: () => void) => { window.addEventListener('storage', notify); window.addEventListener(CAPTURES_CHANGED, notify); return () => { window.removeEventListener('storage', notify); window.removeEventListener(CAPTURES_CHANGED, notify); }; };
const read = (key: string) => { try { return window.localStorage.getItem(key) ?? ''; } catch { return ''; } };

/** The captures waiting on this device, a way to add one, and a way to send them now. Sending reuses each capture's own key. */
export function useCaptureQueue() {
  const { getToken } = useAuth();
  const { user, workspace } = useWorkspaceSession();
  const key = captureQueueKey(user.id, workspace.id);
  const raw = useSyncExternalStore(subscribe, () => read(key), () => '');
  const queue = useMemo(() => parseCaptures(raw || null), [raw]);
  const sending = useRef(false);
  const save = useCallback((list: QueuedCapture[]) => { const ok = writeCaptures(window.localStorage, key, list); window.dispatchEvent(new Event(CAPTURES_CHANGED)); return ok; }, [key]);
  const keep = useCallback((content: string, projectId: string | null, captureKey = newCaptureKey()) => save(addCapture(readCaptures(window.localStorage, key), { key: captureKey, content, projectId, queuedAt: new Date().toISOString() })), [key, save]);
  const send = useCallback(async () => {
    if (sending.current || !apiBase) return;
    sending.current = true;
    try {
      for (const item of readCaptures(window.localStorage, key)) {
        const token = await getToken().catch(() => null);
        if (!token) break;
        const status = await apiFetch(`${apiBase}/workspaces/${workspace.id}/captures`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ content: item.content, projectId: item.projectId, channel: 'QUICK', idempotencyKey: item.key }) }).then((response) => response.status, () => null);
        const next = outcome(status);
        if (next === 'retry') break;
        // shortcut: a refused capture (for example the person lost access) is dropped silently; surface it if that turns out to matter.
        save(dropCapture(readCaptures(window.localStorage, key), item.key));
      }
    } finally { sending.current = false; }
  }, [getToken, key, save, workspace.id]);
  return { queue, keep, send };
}

/** Sends queued captures when the connection returns, and every 15 seconds while any are waiting. Renders nothing. */
export function CaptureSync() {
  const { queue, send } = useCaptureQueue();
  useEffect(() => { if (!queue.length) return; void send(); const timer = window.setInterval(() => { void send(); }, 15_000); return () => window.clearInterval(timer); }, [queue.length, send]);
  useEffect(() => { const retry = () => { void send(); }; window.addEventListener('online', retry); return () => window.removeEventListener('online', retry); }, [send]);
  return null;
}
