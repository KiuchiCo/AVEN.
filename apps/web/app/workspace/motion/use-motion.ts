'use client';

import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from '../use-token';
import { apiFetch } from '../connection-error';
import { apiMessage } from '../api-error';
import { isMotionLevel, parseMs, resolveMotionLevel, type MotionLevel } from './core';

type MotionState = { saved: MotionLevel; setLevel: (next: MotionLevel) => Promise<void> };
const MotionContext = createContext<MotionState | null>(null);
export const MotionProvider = MotionContext.Provider;

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');

/** The saved level and how to change it (PATCH /session/me): applied at once, put back if the save fails. */
export function useMotionState(initial: string | null | undefined): MotionState {
  const [saved, setSaved] = useState<MotionLevel>(isMotionLevel(initial) ? initial : 'full');
  const { getToken } = useAuth();
  const setLevel = useCallback(async (next: MotionLevel) => {
    const before = saved; if (next === before) return;
    setSaved(next);
    try {
      const token = await getToken();
      const response = await apiFetch(`${apiBase}/session/me`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ motionLevel: next === 'full' ? null : next }) });
      if (!response.ok) throw new Error(apiMessage((await response.json().catch(() => ({}))) as { message?: string }, 'save failed'));
    } catch (error) { setSaved(before); throw error; }
  }, [getToken, saved]);
  return useMemo(() => ({ saved, setLevel }), [saved, setLevel]);
}

/** The saved choice and its setter, for the settings card. */
export function useMotionPreference(): MotionState {
  const state = useContext(MotionContext);
  if (!state) throw new Error('useMotionPreference must be used inside WorkspaceShell.');
  return state;
}

const query = '(prefers-reduced-motion: reduce)';
function watchReduced(notify: () => void) {
  const media = window.matchMedia?.(query);
  media?.addEventListener('change', notify);
  return () => media?.removeEventListener('change', notify);
}
export const useReducedMotion = () => useSyncExternalStore(watchReduced, () => Boolean(window.matchMedia?.(query).matches), () => false);

/** The level in force. Outside the workspace shell (the portal, a test) it is full unless the system asks for less. */
export function useMotionLevel(): MotionLevel {
  return resolveMotionLevel(useContext(MotionContext)?.saved, useReducedMotion());
}

/** A duration token from motion.css, in milliseconds, as it resolves for the current level. */
export function motionMs(name: `--mo-${string}`, fallback: number, element: Element = document.documentElement): number {
  return parseMs(getComputedStyle(element).getPropertyValue(name), fallback);
}

// The long entrance plays for the first page of a browser session only.
let intro: boolean | undefined;
function readIntro() {
  if (intro === undefined) {
    try { intro = !sessionStorage.getItem('aven-intro'); sessionStorage.setItem('aven-intro', '1'); } catch { intro = false; }
  }
  return intro;
}
function endIntro(notify: () => void) {
  const timer = window.setTimeout(() => { intro = false; notify(); }, 1500);
  return () => window.clearTimeout(timer);
}
export const useIntro = () => useSyncExternalStore(endIntro, readIntro, () => false);
