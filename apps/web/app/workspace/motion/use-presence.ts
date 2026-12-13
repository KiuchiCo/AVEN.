'use client';

import { useEffect, useState } from 'react';
import { useMotionLevel } from './use-motion';

/**
 * Keeps something mounted while it animates out. Render it while `present`, and spread `props` on its outermost element (the
 * backdrop, not only the panel): while closing it is inert and lets clicks through. A timer removes it, never an animation event.
 * The caller keeps whatever it shows (the selected item, say) until `present` is false.
 */
export function usePresence(open: boolean) {
  const exit = useMotionLevel() === 'minimal' ? 0 : 180; // a little over --mo-dur-exit
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);
  useEffect(() => {
    if (open) return;
    const timer = window.setTimeout(() => setPresent(false), exit);
    return () => window.clearTimeout(timer);
  }, [open, exit]);
  return { present: open || present, props: { 'data-state': open ? 'open' : 'closing', inert: !open } as const };
}
