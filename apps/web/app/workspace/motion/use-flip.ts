'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { flipLimit, flipMoves, type Point } from './core';
import { motionMs, useMotionLevel } from './use-motion';

/**
 * Glides list or grid items to their new places after a reorder. Give each item `data-flip-key`, and pass the container's ref
 * with a string that changes when the order does (usually `items.map((i) => i.id).join()`). Skipped at minimal and above 50 items.
 * Offsets are layout positions, so scrolling and running animations do not disturb the measurement.
 * A change of `frame` (the column count, say) is a reflow, not a reorder: new places are recorded and nothing glides.
 */
export function useFlip(container: RefObject<HTMLElement | null>, order: string, frame?: string | number) {
  const level = useMotionLevel();
  const last = useRef<{ order: string; frame?: string | number; places: Map<string, Point> } | null>(null);
  // Every commit, not only reorders: positions also move when content above or the window changes.
  useLayoutEffect(() => {
    const root = container.current; if (!root) { last.current = null; return; }
    const nodes = root.querySelectorAll<HTMLElement>('[data-flip-key]');
    if (nodes.length > flipLimit) { last.current = null; return; }
    const items = new Map<string, HTMLElement>(); const places = new Map<string, Point>();
    for (const node of nodes) {
      const key = node.dataset.flipKey!; const inside = node.offsetParent === root;
      items.set(key, node);
      places.set(key, { x: node.offsetLeft - (inside ? 0 : root.offsetLeft), y: node.offsetTop - (inside ? 0 : root.offsetTop) });
    }
    const before = last.current;
    last.current = { order, frame, places };
    if (level === 'minimal' || !before || before.order === order || before.frame !== frame) return;
    const duration = motionMs('--mo-dur-layout', 260, root);
    const easing = getComputedStyle(root).getPropertyValue('--mo-spring-soft').trim();
    // The browser restarts a CSS entrance on any node React moved, even one that ends up where it was. Only new items may enter.
    for (const [key, node] of items) if (before.places.has(key)) for (const animation of node.getAnimations?.() ?? []) if ('animationName' in animation) animation.finish();
    for (const [key, { x, y }] of flipMoves(before.places, places)) {
      const node = items.get(key)!;
      const frames = [{ translate: `${x}px ${y}px` }, { translate: '0px 0px' }];
      if (typeof node.animate !== 'function') return;
      try { node.animate(frames, { duration, easing: easing || 'ease-out' }); } catch { node.animate(frames, { duration, easing: 'ease-out' }); } // no linear() support
    }
  });
}
