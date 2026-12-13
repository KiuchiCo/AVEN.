'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { motionMs } from '../motion/use-motion';

/**
 * Slides a calendar grid in from the side the new period lies on; a change of view only fades. `date` is a sortable yyyy-mm(-dd) key.
 * Animates the existing node, so nothing is remounted and focus stays. It only reads the keys: no date maths happens here.
 */
export function usePeriodMotion(grid: RefObject<HTMLElement | null>, view: string, date: string) {
  const last = useRef({ view, date });
  useLayoutEffect(() => {
    const before = last.current; last.current = { view, date };
    const node = grid.current;
    if ((before.view === view && before.date === date) || !node || typeof node.animate !== 'function') return;
    const side = before.view !== view ? 0 : date > before.date ? 1 : -1;
    const shift = side * (parseFloat(getComputedStyle(node).getPropertyValue('--mo-shift-l')) || 0);
    node.animate([{ opacity: 0, translate: `${shift}px 0` }, { opacity: 1, translate: '0px 0' }], { duration: motionMs('--mo-dur-tab', 220, node), easing: 'ease-out' });
  }, [grid, view, date]);
}
