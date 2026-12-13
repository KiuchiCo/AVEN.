'use client';

import { useEffect, useState } from 'react';
import { useMotionLevel } from './use-motion';

/**
 * A short bronze burst for something worth marking (a project finished, a goal reached). Put it inside a `position: relative`
 * box. It plays when `when` turns true, never because it was already true on arrival; it takes no clicks and says nothing to
 * screen readers, so say the news in words as well. Full level only.
 */
export function Celebration({ when }: { when: boolean }) {
  const full = useMotionLevel() === 'full';
  const [before, setBefore] = useState(when);
  const [burst, setBurst] = useState(false);
  if (before !== when) { setBefore(when); setBurst(when); }
  useEffect(() => {
    if (!burst) return;
    const timer = window.setTimeout(() => setBurst(false), 900);
    return () => window.clearTimeout(timer);
  }, [burst]);
  if (!burst || !full) return null;
  return <span className="mo-celebrate" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /><i /></span>;
}
